<div align="center">

# MarkItUp

**Convert PDFs, Office documents, images, and 20+ file formats to pristine Markdown with local AI-powered OCR.**

[![Python 3.10+](https://img.shields.io/badge/Python-3.10%2B-blue?style=flat-square&logo=python)](https://www.python.org/downloads/)
[![Flask 3.0+](https://img.shields.io/badge/Flask-3.0%2B-green?style=flat-square&logo=flask)](https://flask.palletsprojects.com/)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow?style=flat-square)](LICENSE)

[Features](#-features) · [Quick Start](#-quick-start) · [API](#-api-reference) · [Roadmap](#-future-roadmap)

</div>

---

## 🚀 Features

✨ **Unified Conversion Engine**
- Single API for 20+ file formats (PDF → MD, DOCX → MD, JPG → MD, etc.)
- Smart format detection with fallback handling

🤖 **Local Image OCR — No API Key Required**
- RapidOCR (ONNX Runtime) runs fully offline on your machine
- No quota limits, no external calls, no billing
- Supports: JPG, PNG, GIF, BMP, WEBP

⚡ **Modern Web Interface**
- Real-time markdown preview (2000-char preview window)
- Drag-and-drop file upload with visual feedback
- Dark/light theme with localStorage persistence
- Responsive design (mobile, tablet, desktop)
- Scroll-reveal animations with IntersectionObserver

🔒 **Privacy & Security**
- All processing is fully local — no files leave your machine
- In-memory conversion (no temp files written to disk)
- Secure filename validation (Werkzeug)
- 25MB upload limit (configurable)
- Rate limiting: 10 requests/minute per IP on conversion endpoints

---

## 📋 Supported Formats

| Category | Formats |
|----------|---------|
| **Documents** | PDF, DOCX, EPUB, TXT |
| **Presentations** | PPTX |
| **Spreadsheets** | XLSX, XLS, CSV |
| **Data & Markup** | JSON, XML, HTML, HTM |
| **Images** | JPG, JPEG, PNG, GIF, BMP, WEBP *(+ OCR)* |
| **Archives** | ZIP, MSG (Outlook) |

> **Note:** `.doc` (legacy Word) and audio formats (`mp3`, `wav`, `m4a`, `flac`) are not supported.

---

## 🛠️ Tech Stack

**Backend:**
- **Framework**: Flask 3.0+ (lightweight, production-ready)
- **Document Processing**: [Microsoft MarkItDown](https://github.com/microsoft/markitdown) (AI-aware format parsing)
- **Image OCR**: [RapidOCR](https://github.com/RapidAI/RapidOCR) via ONNX Runtime (fully offline)
- **File Handling**: Werkzeug (secure uploads + MIME detection)
- **Rate Limiting**: Flask-Limiter (10 req/min per IP)
- **Proxy Support**: Werkzeug ProxyFix (Render/reverse-proxy compatible)

**Frontend:**
- **Markup**: HTML5 semantic structure with ARIA labels
- **Styling**: Modern CSS3 (custom properties, flexbox/grid, dark theme)
- **Interactivity**: Vanilla JavaScript (no framework overhead)
- **APIs**: Fetch, FormData, Clipboard, IntersectionObserver, LocalStorage

**Infrastructure:**
- **Python**: 3.10+ (type hints, pattern matching)
- **Upload Limit**: 25MB (configurable in `app.py`)
- **Processing**: In-memory (no temp files)
- **Error Handling**: Structured `ApiError` with HTTP status codes

---

## 📦 Quick Start

### Prerequisites
```bash
Python 3.10+
pip or uv
```

### Installation

1. **Setup environment:**
   ```bash
   git clone https://github.com/indiser/MarkItUp.git
   cd MarkItUp
   python -m venv venv
   source venv/bin/activate  # Windows: venv\Scripts\activate
   ```

2. **Install dependencies:**
   ```bash
   pip install -r requirements.txt
   # Optional: full MarkItDown support
   pip install 'markitdown[all]'
   ```

3. **Run:**
   ```bash
   python app.py
   # → http://127.0.0.1:5000
   ```

> No `.env` or API key needed — OCR runs fully offline via RapidOCR.

---

## 📡 API Reference

### `GET /`
Render web interface with embedded format list.

---

### `GET /health`
Health check endpoint.

**Response:**
```json
{ "ok": true }
```

---

### `GET /api/formats`
List all supported file formats and upload limit.

**Response:**
```json
{
  "formats": ["pdf", "docx", "xlsx", "jpg", "png", ...],
  "max_mb": 25
}
```

---

### `POST /api/preview`
Generate markdown preview (first 2000 characters). Rate limited to **10 req/min**.

**Request:**
```
multipart/form-data
─ file: <File>
```

**Response (Success):**
```json
{
  "preview": "# Document Title\n\nFirst 2000 chars of markdown..."
}
```

**Response (Error):**
```json
{
  "error": "File type not supported"
}
```

**HTTP Codes:**
- 200: Success
- 400: Missing/invalid file
- 413: File too large
- 422: Conversion failed
- 429: Rate limit exceeded
- 502: OCR engine error

---

### `POST /api/convert`
Full conversion with downloadable markdown file. Rate limited to **10 req/min**.

**Request:**
```
multipart/form-data
─ file: <File>
```

**Response (Success):**
- **Status**: 200
- **Content-Type**: `text/markdown`
- **Body**: Markdown file (`.md` extension)
- **Headers**: `Content-Disposition: attachment`

**Response (Error):**
```json
{
  "error": "Conversion error: [reason]"
}
```

**Processing Pipeline:**
```
Upload
  ↓
Validate (extension, size)
  ↓
Read into memory
  ↓
Is Image?
  ├─ YES: RapidOCR (local ONNX)
  └─ NO: MarkItDown conversion
  ↓
Stream .md download
```

---

## 🏗️ Project Structure

```
MarkItUp/
├── app.py                    # Flask app
│                             # ├─ Config & initialization
│                             # ├─ RapidOCR image processing
│                             # ├─ Rate limiting (Flask-Limiter)
│                             # └─ 4 endpoints: /, /health, /api/preview, /api/convert
│
├── requirements.txt          # Dependencies
│
├── templates/
│   └── index.html           # SPA (500+ lines)
│                             # ├─ Semantic HTML5 structure
│                             # ├─ Embedded CSS for theming
│                             # ├─ Navbar with logo + theme toggle
│                             # ├─ Dropzone + file upload
│                             # ├─ File metadata card
│                             # ├─ Live markdown preview panel
│                             # └─ Fullscreen expand modal
│
└── static/
    ├── style.css            # Responsive design (400 lines)
    │                         # ├─ Dark/light theme via :root
    │                         # ├─ Mobile-first breakpoints
    │                         # ├─ Flexbox/Grid layouts
    │                         # ├─ Animation keyframes
    │                         # └─ Accessibility (focus states, contrast)
    │
    └── script.js            # Vanilla JS logic (400+ lines)
                              # ├─ File upload handlers
                              # ├─ Fetch API calls (/api/*)
                              # ├─ Drag-and-drop events
                              # ├─ Progress visualization
                              # ├─ Theme persistence (localStorage)
                              # ├─ Clipboard API
                              # └─ Scroll reveal animations
```

---

## 🔐 Configuration

### Runtime Tuning (app.py)

```python
# Adjust upload limit
MAX_UPLOAD_MB = 25  # change this value
```

No environment variables or `.env` file required.

---

## 🚨 Troubleshooting

| Problem | Solution |
|---------|----------|
| **Port 5000 in use** | Change: `app.run(port=5001)` in app.py |
| **MarkItDown converters missing** | `pip install 'markitdown[all]'` |
| **File upload fails** | Check: size < 25MB, format supported |
| **OCR returns empty text** | Ensure image is clear and not corrupted |
| **429 Too Many Requests** | Wait 1 minute — rate limit is 10 req/min per IP |
| **ZIP extraction error** | Ensure ZIP is valid and unpacked size < 100MB |

---

## 🧪 Development

### Debug Mode
```bash
FLASK_ENV=development FLASK_DEBUG=1 python app.py
# Auto-reloads on code changes
```

### Test Endpoints
```bash
# Health check
curl http://localhost:5000/health

# Preview
curl -X POST -F "file=@doc.pdf" http://localhost:5000/api/preview | jq

# Convert (save output)
curl -X POST -F "file=@doc.pdf" \
  -o converted.md \
  http://localhost:5000/api/convert

# Formats list
curl http://localhost:5000/api/formats | jq .
```

### Code Quality
```bash
pip install black flake8 pytest
black app.py static/ templates/
flake8 app.py --max-line-length=100
```

---

## 🎯 Future Roadmap

### Backend Enhancements

#### Phase 1: Async Processing (Q1 2026)
- [ ] Celery + Redis for background jobs
- [ ] WebSocket endpoint for real-time progress
- [ ] Batch upload with job queue
- [ ] Scheduled conversions (convert at specific time)

#### Phase 2: Multi-LLM & Resilience (Q2 2026)
- [ ] Optional Gemini / Claude / GPT-4o OCR for higher accuracy
- [ ] Provider abstraction layer (easy vendor switching)
- [ ] Automatic provider failover on quota/error

#### Phase 3: Advanced Document Processing (Q3 2026)
- [ ] Microsoft Document Intelligence API for:
  - Table layout preservation
  - Form field extraction
  - Handwriting recognition
- [ ] PDF layout detection (preserve columns, headers)
- [ ] Post-processing: clean markdown linting
- [ ] Audio transcription support (Whisper)

#### Phase 4: Database & Analytics (Q3-Q4 2026)
- [ ] PostgreSQL for conversion history
- [ ] User authentication (JWT + OAuth2)
- [ ] Usage analytics dashboard
- [ ] API rate limiting with quotas
- [ ] Conversion metrics (speed, success rate)

#### Phase 5: Optimization (Q4 2026)
- [ ] Redis caching for frequently converted docs
- [ ] ETags/conditional requests (reduce bandwidth)
- [ ] Incremental processing (stream large PDFs)
- [ ] CDN integration for static assets

---

### Frontend Enhancements

#### Phase 1: Rich Editor (Q1 2026)
- [ ] CodeMirror integration for live markdown editing
- [ ] Side-by-side source/preview toggle
- [ ] Markdown formatting toolbar (bold, italic, lists, code)
- [ ] Syntax highlighting for code blocks (highlight.js)

#### Phase 2: Advanced Preview (Q2 2026)
- [ ] Mermaid diagram rendering
- [ ] LaTeX math equation display (KaTeX)
- [ ] Auto-generated table of contents with anchors
- [ ] Custom CSS injection for preview styling
- [ ] Diff viewer for version history

#### Phase 3: History & Collaboration (Q2-Q3 2026)
- [ ] Persistent conversion history (IndexedDB)
- [ ] Favorite conversions bookmarking
- [ ] Shareable URLs for converted markdown (short-lived)
- [ ] Collaborative editing with WebSocket sync
- [ ] Comments/annotations on content

#### Phase 4: PWA & Offline (Q3 2026)
- [ ] Service Worker for offline caching
- [ ] Add to home screen (manifest.json)
- [ ] Background sync for queued uploads
- [ ] Installable desktop app (Electron wrapper)

#### Phase 5: Accessibility & I18n (Q4 2026)
- [ ] WCAG 2.1 AA compliance audit
- [ ] Full screen reader support (ARIA)
- [ ] Keyboard navigation (Tab, Enter, Escape)
- [ ] 10+ language support (i18n)
- [ ] RTL language support (Arabic, Hebrew)

#### Phase 6: Performance (Q4 2026)
- [ ] Virtual scrolling for large previews
- [ ] Code splitting / lazy routes
- [ ] Image lazy loading in preview
- [ ] Web Worker for markdown parsing (off main thread)
- [ ] Compression (gzip, brotli)

---

## 🤝 Contributing

We welcome contributions! Please:

1. Fork the repository
2. Create a feature branch: `git checkout -b feature/amazing-feature`
3. Follow code style: `black app.py` + `flake8`
4. Commit with clear messages: `git commit -m 'Add amazing feature'`
5. Push: `git push origin feature/amazing-feature`
6. Open a Pull Request

---

## 📝 License

- **MarkItUp**: MIT License
- **Dependencies**:
  - [Microsoft MarkItDown](https://github.com/microsoft/markitdown) — MIT
  - [RapidOCR](https://github.com/RapidAI/RapidOCR) — Apache 2.0
  - [Flask](https://flask.palletsprojects.com/) — BSD-3-Clause
  - [Flask-Limiter](https://flask-limiter.readthedocs.io/) — MIT

---

## 📧 Support
- 🐛 [Report Issues](../../issues)
- 💬 [Discussions](../../discussions)

---

<div align="center">

**Made with ❤️ by MarkItUp Contributors**

*Powered by Microsoft MarkItDown + RapidOCR (ONNX Runtime)*

[⬆ Back to Top](#markitup--document-to-markdown-converter)

</div>
