/**
 * MarkItUp — Frontend Application Logic
 *
 * Preserves all original API integrations:
 *   GET  /api/formats  → load supported formats
 *   POST /api/preview  → FormData { file } → JSON { preview: string }
 *   POST /api/convert  → FormData { file } → blob download (.md file)
 *
 * New features:
 *   - Modern dropzone with drag-and-drop
 *   - File type icons and metadata display
 *   - Animated progress visualization during API calls
 *   - Syntax-highlighted markdown preview
 *   - Copy-to-clipboard button
 *   - Fullscreen expand modal
 *   - Scroll-reveal animations via IntersectionObserver
 *   - Keyboard navigation (Enter/Space on dropzone)
 */

(function () {
  'use strict';

  /* ═══════════════════════════════════════════════
     1. STATE
  ═══════════════════════════════════════════════ */
  let selectedFile = null;
  let previewMarkdown = '';
  let maxBytes = 4 * 1024 * 1024;   // overwritten by /api/formats (max_mb)
  let allowedExts = null;           // overwritten by /api/formats

  /* ═══════════════════════════════════════════════
     2. DOM REFERENCES
  ═══════════════════════════════════════════════ */
  const $  = (id) => document.getElementById(id);

  // Upload zone
  const uploadArea     = $('uploadArea');
  const fileInput      = $('fileInput');
  const uploadForm     = $('uploadForm');
  const dropzoneDefault  = $('dropzoneDefault');
  const dropzoneDragover = $('dropzoneDragover');

  // Status banner
  const statusMessage  = $('statusMessage');
  const statusText     = $('statusText');
  const statusClose    = $('statusClose');

  // Dashboard
  const dashboard      = $('dashboard');

  // File card
  const fileCard       = $('fileCard');
  const fileIconWrap   = $('fileIconWrap');
  const fileName       = $('fileName');
  const fileType       = $('fileType');
  const fileSizeEl     = $('fileSize');
  const fileExt        = $('fileExt');
  const fileStatus     = $('fileStatus');
  const progressWrap   = $('progressWrap');
  const progressFill   = $('progressFill');
  const progressLabel  = $('progressLabel');
  const clearBtn       = $('clearBtn');

  // Action panel
  const previewBtn     = $('previewBtn');
  const convertBtn     = $('convertBtn');

  // Preview panel
  const previewSection    = $('previewSection');
  const previewSkeleton   = $('previewSkeleton');
  const previewContent    = $('previewContent');
  const previewCode       = $('previewCode');
  const previewCharCount  = $('previewCharCount');
  const copyPreviewBtn    = $('copyPreviewBtn');
  const copyBtnLabel      = $('copyBtnLabel');
  const expandPreviewBtn  = $('expandPreviewBtn');
  const closePreviewBtn   = $('closePreviewBtn');

  // Expand modal
  const expandModal    = $('expandModal');
  const modalClose     = $('modalClose');
  const modalCode      = $('modalCode');

  // Theme toggle
  const themeToggle    = $('themeToggle');

  /* ═══════════════════════════════════════════════
     3. INITIALISATION
  ═══════════════════════════════════════════════ */
  document.addEventListener('DOMContentLoaded', () => {
    loadFormats();
    setupEventListeners();
    initScrollReveal();
    initTheme();
  });

  /* ═══════════════════════════════════════════════
     4. EVENT LISTENERS
  ═══════════════════════════════════════════════ */
  function setupEventListeners() {
    // ─ Dropzone: click ─
    uploadArea.addEventListener('click', () => fileInput.click());

    // ─ Theme toggle ─
    themeToggle.addEventListener('click', toggleTheme);

    // ─ Dropzone: keyboard (Enter / Space) ─
    uploadArea.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        fileInput.click();
      }
    });

    // ─ Dropzone: drag-and-drop ─
    uploadArea.addEventListener('dragenter', (e) => {
      e.preventDefault();
      setDragOver(true);
    });

    uploadArea.addEventListener('dragover', (e) => {
      e.preventDefault();
      setDragOver(true);
    });

    uploadArea.addEventListener('dragleave', (e) => {
      // Only clear if we leave the dropzone entirely (not a child element)
      if (!uploadArea.contains(e.relatedTarget)) {
        setDragOver(false);
      }
    });

    uploadArea.addEventListener('drop', (e) => {
      e.preventDefault();
      setDragOver(false);

      const files = e.dataTransfer.files;
      if (files && files.length > 0) {
        // Feed dropped files into the hidden input
        try {
          const dt = new DataTransfer();
          dt.items.add(files[0]);
          fileInput.files = dt.files;
        } catch (_) {
          // Fallback: just use the dropped file directly
        }
        handleFileSelect(files[0]);
      }
    });

    // ─ File input change ─
    fileInput.addEventListener('change', () => {
      if (fileInput.files && fileInput.files[0]) {
        handleFileSelect(fileInput.files[0]);
      }
    });

    // ─ Form submit (convert) ─
    uploadForm.addEventListener('submit', handleConvert);

    // ─ Preview button ─
    previewBtn.addEventListener('click', handlePreview);

    // ─ Clear button ─
    clearBtn.addEventListener('click', clearSelection);

    // ─ Status close ─
    statusClose.addEventListener('click', hideStatus);

    // ─ Preview controls ─
    closePreviewBtn.addEventListener('click', closePreview);
    copyPreviewBtn.addEventListener('click', copyPreview);
    expandPreviewBtn.addEventListener('click', openExpandModal);

    // ─ Modal close ─
    modalClose.addEventListener('click', closeExpandModal);
    expandModal.addEventListener('click', (e) => {
      if (e.target === expandModal) closeExpandModal();
    });

    // ─ Escape key ─
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        if (expandModal.style.display !== 'none') {
          closeExpandModal();
        }
      }
    });
  }

  /* ═══════════════════════════════════════════════
     5. FILE SELECTION HANDLING
  ═══════════════════════════════════════════════ */
  function validateFile(file) {
    const ext = getExtension(file.name);
    if (allowedExts && !allowedExts.includes(ext)) {
      return `".${ext || '?'}" files are not supported.`;
    }
    if (file.size > maxBytes) {
      return `File is ${formatFileSize(file.size)}. Max is ${formatFileSize(maxBytes)}.`;
    }
    if (file.size === 0) {
      return 'File is empty.';
    }
    return null;
  }

  /** Turn any failed response (JSON, plain text, HTML gateway page) into a message */
  async function readError(response) {
    if (response.status === 413) {
      return `File too large (max ${formatFileSize(maxBytes)}).`;
    }
    if (response.status === 504) {
      return 'Server timed out. Try a smaller file.';
    }
    try {
      const data = await response.json();
      if (data && data.error) return data.error;
    } catch (_) { /* body was not JSON */ }
    return `Server error (${response.status}). Please try again.`;
  }

  function handleFileSelect(file) {
    if (!file) return;

    const problem = validateFile(file);
    if (problem) {
      fileInput.value = '';
      showStatus(problem, 'error');
      return;
    }

    selectedFile = file;

    // Show dashboard
    uploadArea.closest('.upload-zone-section').style.display = 'none';
    dashboard.style.display = 'block';
    closePreview();
    hideStatus();

    // Populate file card
    const ext = getExtension(selectedFile.name);
    fileName.textContent = selectedFile.name;
    fileName.title = selectedFile.name;
    fileType.textContent = getMimeLabel(ext);
    fileSizeEl.textContent = formatFileSize(selectedFile.size);
    fileExt.textContent = ext.toUpperCase();
    setFileStatus('ready', 'Ready');

    // File icon
    fileIconWrap.innerHTML = getFileIconHTML(ext);

    // Hide progress
    progressWrap.style.display = 'none';
    progressFill.style.width = '0%';
  }

  /* ═══════════════════════════════════════════════
     6. CONVERSION  (POST /api/convert)
  ═══════════════════════════════════════════════ */
  async function handleConvert(e) {
    e.preventDefault();

    if (!selectedFile) {
      showStatus('Please select a file first.', 'error');
      return;
    }

    // Lock UI
    convertBtn.disabled = true;
    previewBtn.disabled = true;
    setFileStatus('working', 'Converting…');
    showProgress('Converting to Markdown…');
    hideStatus();

    // Simulate smooth progress animation
    const progressInterval = animateProgress(0, 85, 1800);

    const formData = new FormData();
    formData.append('file', selectedFile);

    try {
      const response = await fetch('/api/convert', {
        method: 'POST',
        body: formData,
      });

      clearInterval(progressInterval);

      if (response.ok) {
        // Complete the progress bar
        setProgress(100, 'Done!');

        // Derive output filename
        const inputFilename = selectedFile.name;
        const outputFilename =
          inputFilename.substring(0, inputFilename.lastIndexOf('.')) + '.md';

        // Trigger download
        const blob = await response.blob();
        downloadFile(blob, outputFilename);

        setFileStatus('done', 'Downloaded');
        showStatus(`✓ "${outputFilename}" downloaded successfully!`, 'success');

        // Reset after a moment
        setTimeout(() => {
          clearSelection();
        }, 2500);
      } else {
        setProgress(0, '');
        const message = await readError(response);
        setFileStatus('error', 'Failed');
        showStatus(message, 'error');
      }
    } catch (err) {
      clearInterval(progressInterval);
      setProgress(0, '');
      setFileStatus('error', 'Error');
      showStatus('Network error: ' + err.message, 'error');
    } finally {
      convertBtn.disabled = false;
      previewBtn.disabled = false;
      setTimeout(() => {
        progressWrap.style.display = 'none';
      }, 1000);
    }
  }

  /* ═══════════════════════════════════════════════
     7. PREVIEW  (POST /api/preview)
  ═══════════════════════════════════════════════ */
  async function handlePreview() {
    if (!selectedFile) {
      showStatus('Please select a file first.', 'error');
      return;
    }

    // Show panel with skeleton
    previewSection.style.display = 'block';
    previewSkeleton.style.display = 'flex';
    previewContent.style.display = 'none';
    previewCharCount.textContent = '';

    // Lock buttons
    previewBtn.disabled = true;
    convertBtn.disabled = true;
    setFileStatus('working', 'Previewing…');
    showProgress('Generating preview…');
    hideStatus();

    const progressInterval = animateProgress(0, 90, 2000);
    const formData = new FormData();
    formData.append('file', selectedFile);

    try {
      const response = await fetch('/api/preview', {
        method: 'POST',
        body: formData,
      });

      clearInterval(progressInterval);

      if (response.ok) {
        setProgress(100, 'Done!');
        const data = await response.json();
        previewMarkdown = data.preview || '';

        // Render content
        renderPreview(previewMarkdown);
        setFileStatus('ready', 'Ready');
      } else {
        const message = await readError(response);
        setProgress(0, '');
        previewMarkdown = '';
        previewSkeleton.style.display = 'none';
        previewContent.style.display = 'block';
        previewCode.textContent = `Error: ${message}`;
        setFileStatus('error', 'Preview failed');
        showStatus(message, 'error');
      }
    } catch (err) {
      clearInterval(progressInterval);
      previewMarkdown = '';
      previewSkeleton.style.display = 'none';
      previewContent.style.display = 'block';
      previewCode.textContent = `Network error: ${err.message}`;
      setFileStatus('error', 'Error');
      showStatus('Network error: ' + err.message, 'error');
    } finally {
      previewBtn.disabled = false;
      convertBtn.disabled = false;
      setTimeout(() => {
        progressWrap.style.display = 'none';
      }, 800);
    }

    // Scroll to preview
    previewSection.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  /* Render markdown text into the preview pane with syntax-like coloring */
  function renderPreview(text) {
    previewSkeleton.style.display = 'none';
    previewContent.style.display = 'block';

    // Apply lightweight syntax highlighting to markdown
    const highlighted = applyMarkdownHighlight(escapeHtml(text));
    previewCode.innerHTML = highlighted;

    // Character count badge
    const chars = text.length;
    const lines = text.split('\n').length;
    previewCharCount.textContent = `${formatNumber(chars)} chars · ${formatNumber(lines)} lines`;
  }

  /* Lightweight markdown syntax coloring (runs on escaped HTML) */
  function applyMarkdownHighlight(html) {
    return html
      // Headings
      .replace(/^(# .+)$/gm,  '<span style="color:#0F172A;font-weight:700;font-size:1.1em;">$1</span>')
      .replace(/^(## .+)$/gm, '<span style="color:#1E293B;font-weight:700;">$1</span>')
      .replace(/^(### .+)$/gm,'<span style="color:#334155;font-weight:600;">$1</span>')
      // Bold
      .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
      // Inline code
      .replace(/`([^`]+)`/g, '<span style="color:#2563EB;background:#EFF6FF;padding:1px 4px;border-radius:3px;font-family:inherit;">$1</span>')
      // Links
      .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<span style="color:#2563EB;text-decoration:underline;">$1</span>')
      // Blockquote lines
      .replace(/^(&gt;.+)$/gm, '<span style="color:#64748B;border-left:3px solid #CBD5E1;padding-left:8px;">$1</span>')
      // List items
      .replace(/^([-*+] .+)$/gm, '<span style="color:#334155;">$1</span>')
      // Horizontal rule
      .replace(/^(---+)$/gm, '<span style="color:#CBD5E1;">$1</span>');
  }

  /* ═══════════════════════════════════════════════
     8. FORMATS  (GET /api/formats)
  ═══════════════════════════════════════════════ */
  async function loadFormats() {
    try {
      const response = await fetch('/api/formats');
      if (!response.ok) return;

      const data = await response.json();
      const formats = data.formats || [];

      // Server is the single source of truth for limits and formats
      if (formats.length) allowedExts = formats;
      if (data.max_mb) maxBytes = data.max_mb * 1024 * 1024;

      applyServerLimits(formats, data.max_mb);
      updateFormatBadges(formats);
    } catch (err) {
      console.warn('[MarkItUp] Could not load formats:', err.message);
      // Static HTML fallback is already in place — no action needed.
    }
  }

  function applyServerLimits(formats, maxMb) {
    // File picker only offers what server accepts
    if (formats.length) {
      fileInput.setAttribute('accept', formats.map((e) => '.' + e).join(','));
    }
    // Replace hardcoded size claim in hero
    const sizeEl = document.getElementById('maxSizeStat');
    if (sizeEl && maxMb) sizeEl.textContent = `${maxMb}MB`;
  }

  function updateFormatBadges(formats) {
    // Category map: extension → category key
    const categoryMap = {
      documents:     ['pdf', 'docx', 'doc', 'txt', 'epub', 'msg'],
      spreadsheets:  ['xlsx', 'xls', 'csv'],
      presentations: ['pptx'],
      data:          ['json', 'xml', 'html', 'htm'],
      images:        ['jpg', 'jpeg', 'png', 'gif', 'bmp', 'webp'],
      audio:         ['mp3', 'wav', 'm4a', 'flac'],
      archives:      ['zip'],
    };

    // For each category div, rebuild its badges from the live formats list
    Object.entries(categoryMap).forEach(([key, exts]) => {
      const categoryEl = document.querySelector(`.format-category__icon--${key}`)
                          ?.closest('.format-category');
      if (!categoryEl) return;

      const badgesEl = categoryEl.querySelector('.format-badges');
      if (!badgesEl) return;

      // Filter to only what the server actually supports
      const activeExts = exts.filter((e) => formats.includes(e));
      if (activeExts.length === 0) {
        categoryEl.style.display = 'none';   // server dropped this category
        return;
      }

      badgesEl.innerHTML = activeExts
        .map((e) => `<span class="format-badge">${e.toUpperCase()}</span>`)
        .join('');
    });
  }

  /* ═══════════════════════════════════════════════
     9. CLEAR / RESET
  ═══════════════════════════════════════════════ */
  function clearSelection() {
    selectedFile = null;
    previewMarkdown = '';
    fileInput.value = '';

    // Restore dropzone
    dashboard.style.display = 'none';
    uploadArea.closest('.upload-zone-section').style.display = 'block';

    // Reset state
    closePreview();
    hideStatus();
    progressWrap.style.display = 'none';
    progressFill.style.width = '0%';
    convertBtn.disabled = false;
    previewBtn.disabled = false;
  }

  /* ═══════════════════════════════════════════════
     10. PREVIEW PANEL CONTROLS
  ═══════════════════════════════════════════════ */
  function closePreview() {
    previewSection.style.display = 'none';
    previewMarkdown = '';
    previewCode.innerHTML = '';
    previewCharCount.textContent = '';
  }

  async function copyPreview() {
    if (!previewMarkdown) return;

    try {
      await navigator.clipboard.writeText(previewMarkdown);
      copyBtnLabel.textContent = 'Copied!';
      copyPreviewBtn.style.color = 'var(--color-success)';
      setTimeout(() => {
        copyBtnLabel.textContent = 'Copy';
        copyPreviewBtn.style.color = '';
      }, 2000);
    } catch (_) {
      // Fallback: select and copy
      const ta = document.createElement('textarea');
      ta.value = previewMarkdown;
      ta.style.cssText = 'position:fixed;opacity:0;pointer-events:none;';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      copyBtnLabel.textContent = 'Copied!';
      setTimeout(() => { copyBtnLabel.textContent = 'Copy'; }, 2000);
    }
  }

  function openExpandModal() {
    if (!previewMarkdown) return;
    modalCode.innerHTML = applyMarkdownHighlight(escapeHtml(previewMarkdown));
    expandModal.style.display = 'flex';
    document.body.style.overflow = 'hidden';

    // Focus trap: move focus into modal
    setTimeout(() => {
      const focusEl = expandModal.querySelector('button, [tabindex]');
      if (focusEl) focusEl.focus();
    }, 50);
  }

  function closeExpandModal() {
    expandModal.style.display = 'none';
    document.body.style.overflow = '';
    expandPreviewBtn.focus();
  }

  /* ═══════════════════════════════════════════════
     11. STATUS BANNER
  ═══════════════════════════════════════════════ */
  function showStatus(message, type = 'info') {
    const icons = {
      success: '✓',
      error:   '✕',
      info:    'ℹ',
      warning: '⚠',
    };

    const iconEl = statusMessage.querySelector('.status-banner__icon');
    if (iconEl) iconEl.textContent = icons[type] || 'ℹ';
    statusText.textContent = message;

    statusMessage.className = `status-banner ${type}`;
    statusMessage.style.display = 'flex';
  }

  function hideStatus() {
    statusMessage.style.display = 'none';
  }

  /* ═══════════════════════════════════════════════
     12. PROGRESS BAR
  ═══════════════════════════════════════════════ */
  function showProgress(label = 'Processing…') {
    progressWrap.style.display = 'flex';
    progressLabel.textContent = label;
    setProgress(0, label);
  }

  function setProgress(percent, label) {
    progressFill.style.width = `${percent}%`;
    progressFill.setAttribute('aria-valuenow', percent);
    if (label) progressLabel.textContent = label;
  }

  /**
   * Animate progress bar from `start` to `end` over `durationMs`.
   * Returns the interval ID so it can be cleared externally.
   */
  function animateProgress(start, end, durationMs) {
    const stepMs   = 50;
    const totalSteps = durationMs / stepMs;
    const increment  = (end - start) / totalSteps;
    let current = start;

    const id = setInterval(() => {
      current = Math.min(current + increment, end);
      setProgress(Math.round(current));
      if (current >= end) clearInterval(id);
    }, stepMs);

    return id;
  }

  /* ═══════════════════════════════════════════════
     13. FILE STATUS DOT
  ═══════════════════════════════════════════════ */
  function setFileStatus(state, label) {
    // state: 'ready' | 'working' | 'done' | 'error'
    fileStatus.innerHTML = `
      <span class="status-dot status-dot--${state}" aria-hidden="true"></span>
      ${escapeHtml(label)}
    `;
  }

  /* ═══════════════════════════════════════════════
     14. DRAG-OVER HELPER
  ═══════════════════════════════════════════════ */
  function setDragOver(active) {
    if (active) {
      uploadArea.classList.add('is-dragover');
      dropzoneDefault.setAttribute('aria-hidden', 'true');
      dropzoneDragover.removeAttribute('aria-hidden');
    } else {
      uploadArea.classList.remove('is-dragover');
      dropzoneDefault.removeAttribute('aria-hidden');
      dropzoneDragover.setAttribute('aria-hidden', 'true');
    }
  }

  /* ═══════════════════════════════════════════════
     15. FILE ICON GENERATOR
  ═══════════════════════════════════════════════ */
  function getFileIconHTML(ext) {
    const icons = {
      pdf:  fileIconSVG('pdf',  '#EF4444', pdfPath()),
      docx: fileIconSVG('docx', '#2563EB', docPath()),
      doc:  fileIconSVG('doc',  '#2563EB', docPath()),
      xlsx: fileIconSVG('xlsx', '#22C55E', spreadsheetPath()),
      xls:  fileIconSVG('xls',  '#22C55E', spreadsheetPath()),
      csv:  fileIconSVG('csv',  '#22C55E', spreadsheetPath()),
      pptx: fileIconSVG('pptx', '#F97316', presentationPath()),
      json: fileIconSVG('json', '#3B82F6', codePath()),
      xml:  fileIconSVG('xml',  '#3B82F6', codePath()),
      html: fileIconSVG('html', '#F97316', codePath()),
      htm:  fileIconSVG('htm',  '#F97316', codePath()),
      txt:  fileIconSVG('txt',  '#475569', textPath()),
      epub: fileIconSVG('epub', '#475569', textPath()),
      msg:  fileIconSVG('msg',  '#2563EB', emailPath()),
      jpg:  fileIconSVG('jpg',  '#8B5CF6', imagePath()),
      jpeg: fileIconSVG('jpeg', '#8B5CF6', imagePath()),
      png:  fileIconSVG('png',  '#8B5CF6', imagePath()),
      gif:  fileIconSVG('gif',  '#8B5CF6', imagePath()),
      bmp:  fileIconSVG('bmp',  '#8B5CF6', imagePath()),
      webp: fileIconSVG('webp', '#8B5CF6', imagePath()),
      mp3:  fileIconSVG('mp3',  '#EC4899', audioPath()),
      wav:  fileIconSVG('wav',  '#EC4899', audioPath()),
      m4a:  fileIconSVG('m4a',  '#EC4899', audioPath()),
      flac: fileIconSVG('flac', '#EC4899', audioPath()),
      zip:  fileIconSVG('zip',  '#EAB308', archivePath()),
    };

    return icons[ext.toLowerCase()] || fileIconSVG('file', '#94A3B8', genericPath());
  }

  function fileIconSVG(ext, color, pathContent) {
    const bg = hexToLightBg(color);
    return `
      <div class="file-card__icon-wrap" style="background:${bg};" aria-hidden="true">
        <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
          ${pathContent}
        </svg>
      </div>`;
  }

  // Compute a very light tint of a hex color
  function hexToLightBg(hex) {
    const r = parseInt(hex.slice(1, 3), 16);
    const g = parseInt(hex.slice(3, 5), 16);
    const b = parseInt(hex.slice(5, 7), 16);
    return `rgba(${r},${g},${b},0.1)`;
  }

  // SVG path fragments
  const pdfPath          = () => `<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="9" y1="15" x2="15" y2="15"/>`;
  const docPath          = () => `<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="8" y1="13" x2="16" y2="13"/><line x1="8" y1="17" x2="16" y2="17"/>`;
  const spreadsheetPath  = () => `<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M3 15h18M9 3v18"/>`;
  const presentationPath = () => `<rect x="2" y="3" width="20" height="14" rx="2"/><path d="M8 21h8M12 17v4"/>`;
  const codePath         = () => `<polyline points="16 18 22 12 16 6"/><polyline points="8 6 2 12 8 18"/>`;
  const textPath         = () => `<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="8" y1="13" x2="16" y2="13"/>`;
  const emailPath        = () => `<path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"/><polyline points="22,6 12,13 2,6"/>`;
  const imagePath        = () => `<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/>`;
  const audioPath        = () => `<path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/>`;
  const archivePath      = () => `<polyline points="21 8 21 21 3 21 3 8"/><rect x="1" y="3" width="22" height="5"/><line x1="10" y1="12" x2="14" y2="12"/>`;
  const genericPath      = () => `<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/>`;

  /* ═══════════════════════════════════════════════
     16. UTILITIES
  ═══════════════════════════════════════════════ */

  /** Download a Blob as a named file */
  function downloadFile(blob, filename) {
    const url = window.URL.createObjectURL(blob);
    const a   = document.createElement('a');
    a.href     = url;
    a.download = filename;
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    window.URL.revokeObjectURL(url);
    document.body.removeChild(a);
  }

  /** Format bytes into human-readable size string */
  function formatFileSize(bytes) {
    if (bytes === 0) return '0 B';
    const k     = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB'];
    const i     = Math.floor(Math.log(bytes) / Math.log(k));
    const val   = (bytes / Math.pow(k, i)).toFixed(i === 0 ? 0 : 1);
    return `${val} ${sizes[i]}`;
  }

  /** Get lowercase extension from filename */
  function getExtension(filename) {
    const parts = filename.split('.');
    return parts.length > 1 ? parts[parts.length - 1].toLowerCase() : '';
  }

  /** Return a friendly MIME label for the file type */
  function getMimeLabel(ext) {
    const labels = {
      pdf: 'PDF Document', docx: 'Word Document', doc: 'Word Document',
      xlsx: 'Excel Spreadsheet', xls: 'Excel Spreadsheet', csv: 'CSV Spreadsheet',
      pptx: 'PowerPoint Presentation', json: 'JSON Data', xml: 'XML Document',
      html: 'HTML Document', htm: 'HTML Document', txt: 'Plain Text',
      epub: 'eBook (EPUB)', msg: 'Outlook Message', zip: 'ZIP Archive',
      jpg: 'JPEG Image', jpeg: 'JPEG Image', png: 'PNG Image',
      gif: 'GIF Image', bmp: 'Bitmap Image', webp: 'WebP Image',
      mp3: 'MP3 Audio', wav: 'WAV Audio', m4a: 'M4A Audio', flac: 'FLAC Audio',
    };
    return labels[ext] || `${ext.toUpperCase()} File`;
  }

  /** Escape HTML entities to prevent XSS in innerHTML contexts */
  function escapeHtml(str) {
    return str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  /** Format a number with locale-aware thousands separator */
  function formatNumber(n) {
    return n.toLocaleString();
  }

  /* ═══════════════════════════════════════════════
     17. SCROLL REVEAL (IntersectionObserver)
  ═══════════════════════════════════════════════ */
  function initScrollReveal() {
    if (!('IntersectionObserver' in window)) {
      // Fallback: make everything visible immediately
      document.querySelectorAll('.reveal-up, .reveal-right').forEach((el) => {
        el.classList.add('is-visible');
      });
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-visible');
            observer.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.12, rootMargin: '0px 0px -40px 0px' }
    );

    document.querySelectorAll('.reveal-up, .reveal-right').forEach((el) => {
      observer.observe(el);
    });
  }
  /* ═════════════════════════════════════════════
     18. THEME MANAGEMENT
  ═════════════════════════════════════════════ */

  /**
   * Apply the persisted / OS-preferred theme and sync the toggle button.
   * Called once at DOMContentLoaded (the inline <script> in <head> already
   * set the attribute before paint to avoid FOUC).
   */
  function initTheme() {
    const current = document.documentElement.getAttribute('data-theme') || 'light';
    syncToggleButton(current);
  }

  /**
   * Flip between light / dark, persist the choice, and animate the button.
   */
  function toggleTheme() {
    const html    = document.documentElement;
    const current = html.getAttribute('data-theme') || 'light';
    const next    = current === 'dark' ? 'light' : 'dark';

    html.setAttribute('data-theme', next);
    localStorage.setItem('markitup-theme', next);
    syncToggleButton(next);

    // Brief scale pop on the button for tactile feedback
    if (themeToggle) {
      themeToggle.style.transform = 'scale(0.92)';
      setTimeout(() => { themeToggle.style.transform = ''; }, 150);
    }
  }

  /**
   * Update the toggle button label and aria-label to reflect `theme`.
   */
  function syncToggleButton(theme) {
    if (!themeToggle) return;
    const isDark = theme === 'dark';
    const label  = themeToggle.querySelector('.theme-toggle__label');

    if (label) label.textContent = isDark ? 'Light' : 'Dark';
    themeToggle.setAttribute(
      'aria-label',
      isDark ? 'Switch to light mode' : 'Switch to dark mode'
    );
  }

})();