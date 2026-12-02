from flask import Flask, render_template, request, send_file, jsonify
from werkzeug.utils import secure_filename
from werkzeug.exceptions import HTTPException
from pathlib import Path
import io
from markitdown import MarkItDown, StreamInfo
from PIL import Image
import numpy as np
from flask_limiter import Limiter
from flask_limiter.util import get_remote_address
from werkzeug.middleware.proxy_fix import ProxyFix
import zipfile

app = Flask(__name__)

MAX_UPLOAD_MB = 25
app.config['MAX_CONTENT_LENGTH'] = MAX_UPLOAD_MB * 1024 * 1024

app.wsgi_app = ProxyFix(app.wsgi_app, x_for=1)   # Render sits behind proxy
limiter = Limiter(get_remote_address, app=app, storage_uri="memory://")

IMAGE_EXTENSIONS = {'jpg', 'jpeg', 'png', 'gif', 'bmp', 'webp'}
# Removed: doc (markitdown cannot read old .doc), audio (needs extra deps + network)
ALLOWED_EXTENSIONS = {
    'pdf', 'docx', 'pptx', 'xlsx', 'xls', 'csv', 'json', 'xml',
    'html', 'htm', 'txt', 'epub', 'msg', 'zip',
} | IMAGE_EXTENSIONS

# Lazy load the RapidOCR
_ocr = None
def get_ocr():
    global _ocr
    if _ocr is None:
        from rapidocr_onnxruntime import RapidOCR
        _ocr = RapidOCR()
    return _ocr

def ocr_image_bytes(data):
    try:
        with Image.open(io.BytesIO(data)) as img:
            arr = np.array(img.convert('RGB'))
        result, _ = get_ocr()(arr)
        if not result:
            return ''
        return '\n'.join(line[1] for line in result)
    except Exception as e:
        print(f"OCR error: {e}")
        raise ApiError(f'OCR failed: {str(e)[:200]}', 502)


md = MarkItDown()

class ApiError(Exception):
    def __init__(self, message, status=400):
        super().__init__(message)
        self.message = message
        self.status = status


def get_ext(filename):
    return filename.rsplit('.', 1)[1].lower() if '.' in filename else ''


def allowed_file(filename):
    return get_ext(filename) in ALLOWED_EXTENSIONS


def is_image_file(filename):
    return get_ext(filename) in IMAGE_EXTENSIONS


def get_supported_formats():
    return sorted(ALLOWED_EXTENSIONS)

def file_to_markdown():
    file = request.files.get('file')
    if not file or not file.filename:
        raise ApiError('No file selected', 400)
    if not allowed_file(file.filename):
        raise ApiError('File type not supported', 400)

    filename = secure_filename(file.filename)      # 1. set filename FIRST
    if not filename or '.' not in filename:
        raise ApiError('Invalid filename', 400)

    stem = Path(filename).stem
    ext = '.' + get_ext(filename)
    data = file.read()

    if get_ext(filename) == 'zip':                 # 2. zip guard, after data
        try:
            with zipfile.ZipFile(io.BytesIO(data)) as z:
                if sum(i.file_size for i in z.infolist()) > 100 * 1024 * 1024:
                    raise ApiError('Archive too large when unpacked', 413)
        except zipfile.BadZipFile:
            raise ApiError('Invalid ZIP file', 400)

    if is_image_file(filename):                    # 3. then convert
        text = ocr_image_bytes(data)
    else:
        try:
            result = md.convert_stream(
                io.BytesIO(data),
                stream_info=StreamInfo(extension=ext, filename=filename),
            )
            text = result.text_content
        except Exception as e:
            print(f"MarkItDown error: {e}")
            raise ApiError(f'Could not convert file: {str(e)[:200]}', 422)

    if not text or not text.strip():
        text = f"# {stem}\n\n*No extractable content found.*\n"
    return stem, text


@app.errorhandler(ApiError)
def handle_api_error(e):
    return jsonify({'error': e.message}), e.status


@app.errorhandler(413)
def too_large(e):
    return jsonify({'error': f'File too large (max {MAX_UPLOAD_MB}MB)'}), 413


@app.errorhandler(Exception)
def handle_unexpected(e):
    if isinstance(e, HTTPException):
        return jsonify({'error': e.description}), e.code
    print(f"Unhandled error: {e}")
    return jsonify({'error': f'Server error: {str(e)[:200]}'}), 500


@app.route('/')
def index():
    return render_template('index.html', formats=get_supported_formats())


@app.route('/api/formats', methods=['GET'])
def formats():
    return jsonify({'formats': get_supported_formats(), 'max_mb': MAX_UPLOAD_MB})


@app.route('/api/convert', methods=['POST'])
@limiter.limit("10 per minute")
def convert():
    stem, text = file_to_markdown()
    return send_file(
        io.BytesIO(text.encode('utf-8')),
        mimetype='text/markdown',
        as_attachment=True,
        download_name=stem + '.md',
    )


@app.route('/api/preview', methods=['POST'])
@limiter.limit("10 per minute")
def preview():
    _, text = file_to_markdown()
    out = text[:2000]
    if len(text) > 2000:
        out += '\n\n... (content truncated for preview)'
    return jsonify({'preview': out})

@app.route('/health')
def health():
    return jsonify(ok=True)


if __name__ == '__main__':
    app.run(debug=True, host='127.0.0.1', port=5000)