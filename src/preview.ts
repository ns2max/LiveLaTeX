import * as vscode from 'vscode';
import * as fs from 'fs';
import * as crypto from 'crypto';

type Status = 'idle' | 'compiling' | 'success' | 'error';

export class PdfPreviewPanel {
  static currentPanel: PdfPreviewPanel | undefined;

  private readonly panel: vscode.WebviewPanel;
  private readonly extensionUri: vscode.Uri;
  private disposables: vscode.Disposable[] = [];
  private texFile: string;

  private constructor(panel: vscode.WebviewPanel, extensionUri: vscode.Uri, texFile: string) {
    this.panel = panel;
    this.extensionUri = extensionUri;
    this.texFile = texFile;

    this.panel.webview.html = this.buildHtml();
    this.panel.onDidDispose(() => this.dispose(), null, this.disposables);
  }

  static createOrShow(extensionUri: vscode.Uri, texFile: string): PdfPreviewPanel {
    if (PdfPreviewPanel.currentPanel) {
      PdfPreviewPanel.currentPanel.texFile = texFile;
      PdfPreviewPanel.currentPanel.panel.reveal(vscode.ViewColumn.Two, true);
      return PdfPreviewPanel.currentPanel;
    }

    const panel = vscode.window.createWebviewPanel(
      'liveLaTeXPreview',
      'LiveLaTeX',
      { viewColumn: vscode.ViewColumn.Two, preserveFocus: true },
      {
        enableScripts: true,
        retainContextWhenHidden: true,
        localResourceRoots: [vscode.Uri.joinPath(extensionUri, 'media')],
      }
    );

    PdfPreviewPanel.currentPanel = new PdfPreviewPanel(panel, extensionUri, texFile);
    return PdfPreviewPanel.currentPanel;
  }

  setStatus(status: Status, detail?: string) {
    this.panel.webview.postMessage({ type: 'status', status, detail: detail ?? '' });
    if (status === 'compiling') {
      this.panel.title = '⟳ LiveLaTeX';
    } else if (status === 'success') {
      this.panel.title = 'LiveLaTeX';
    } else if (status === 'error') {
      this.panel.title = '⚠ LiveLaTeX';
    }
  }

  updatePdf(pdfPath: string) {
    const bytes = fs.readFileSync(pdfPath);
    const b64 = bytes.toString('base64');
    this.panel.webview.postMessage({ type: 'pdf', data: b64 });
  }

  showError(log: string) {
    this.panel.webview.postMessage({ type: 'error', log });
  }

  dispose() {
    PdfPreviewPanel.currentPanel = undefined;
    this.panel.dispose();
    this.disposables.forEach(d => d.dispose());
    this.disposables = [];
  }

  private buildHtml(): string {
    const nonce = crypto.randomBytes(16).toString('hex');

    const pdfJsWorker = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/4.2.67/pdf.worker.min.mjs';
    const pdfJsLib = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/4.2.67/pdf.min.mjs';

    return /* html */`<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta http-equiv="Content-Security-Policy"
    content="default-src 'none';
             script-src 'nonce-${nonce}' https://cdnjs.cloudflare.com;
             style-src 'nonce-${nonce}';
             connect-src https://cdnjs.cloudflare.com;
             img-src data: blob:;
             worker-src blob:;">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>LiveLaTeX</title>
  <style nonce="${nonce}">
    *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }

    :root {
      --toolbar-bg: #4a4d50;
      --toolbar-bg-dark: #35383a;
      --toolbar-h: 40px;
      --bg: #f5f5f0;
      --shadow: 0 1px 4px rgba(0,0,0,0.15);
    }

    html, body {
      height: 100%;
      background: var(--bg);
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
      color: #333;
    }

    #toolbar {
      position: fixed;
      top: 0; left: 0; right: 0;
      height: var(--toolbar-h);
      background: var(--toolbar-bg);
      display: flex;
      align-items: center;
      padding: 0 14px;
      gap: 10px;
      z-index: 100;
      box-shadow: var(--shadow);
    }

    #toolbar .logo {
      font-size: 13px;
      font-weight: 600;
      color: rgba(255,255,255,0.75);
      letter-spacing: 0.4px;
    }

    #status-dot {
      width: 7px; height: 7px;
      border-radius: 50%;
      background: rgba(255,255,255,0.3);
      transition: background 0.2s, opacity 0.2s;
      flex-shrink: 0;
    }
    #status-dot.compiling { background: #f0c040; animation: pulse 0.8s infinite alternate; }
    #status-dot.success   { background: #7ecf7e; }
    #status-dot.error     { background: #e07070; }

    @keyframes pulse { from { opacity: 0.5; } to { opacity: 1; } }

    #status-text {
      font-size: 11px;
      color: rgba(255,255,255,0.55);
      flex: 1;
    }

    .nav-btn {
      background: rgba(255,255,255,0.1);
      border: 1px solid rgba(255,255,255,0.18);
      color: rgba(255,255,255,0.75);
      border-radius: 4px;
      padding: 3px 9px;
      font-size: 12px;
      cursor: pointer;
      transition: background 0.15s;
      line-height: 1.6;
    }
    .nav-btn:hover { background: rgba(255,255,255,0.2); }
    .nav-btn:disabled { opacity: 0.3; cursor: default; }

    #page-info {
      font-size: 11px;
      color: rgba(255,255,255,0.5);
      min-width: 60px;
      text-align: center;
    }

    #zoom-select {
      background: rgba(255,255,255,0.1);
      border: 1px solid rgba(255,255,255,0.18);
      color: rgba(255,255,255,0.75);
      border-radius: 4px;
      padding: 3px 6px;
      font-size: 11px;
      cursor: pointer;
    }
    #zoom-select option { background: var(--toolbar-bg-dark); color: #ddd; }

    #scroll-container {
      position: fixed;
      top: var(--toolbar-h);
      bottom: 0; left: 0; right: 0;
      overflow-y: auto;
      overflow-x: auto;
      background: var(--bg);
    }

    #pages-wrapper {
      display: flex;
      flex-direction: column;
      align-items: center;
      padding: 24px 16px;
      gap: 16px;
      min-height: 100%;
    }

    .page-canvas-wrapper {
      background: #fff;
      box-shadow: 0 2px 8px rgba(0,0,0,0.18);
      border-radius: 2px;
      line-height: 0;
    }

    canvas { display: block; }

    #placeholder {
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      height: 100%;
      gap: 12px;
      color: #888;
      user-select: none;
    }

    #placeholder .icon { font-size: 48px; opacity: 0.3; }
    #placeholder p { font-size: 13px; opacity: 0.6; }

    #error-panel {
      display: none;
      background: #fff5f5;
      border-left: 3px solid #e05252;
      margin: 16px;
      padding: 14px;
      border-radius: 2px;
      font-size: 12px;
      font-family: 'Menlo', 'Consolas', monospace;
      white-space: pre-wrap;
      word-break: break-all;
      color: #c0392b;
      max-height: 300px;
      overflow-y: auto;
    }
  </style>
</head>
<body>
  <div id="toolbar">
    <span class="logo">LiveLaTeX</span>
    <div id="status-dot"></div>
    <span id="status-text">Waiting for save…</span>
    <button class="nav-btn" id="btn-prev" disabled>‹</button>
    <span id="page-info">— / —</span>
    <button class="nav-btn" id="btn-next" disabled>›</button>
    <select id="zoom-select">
      <option value="fit">Fit Width</option>
      <option value="0.5">50%</option>
      <option value="0.75">75%</option>
      <option value="1" selected>100%</option>
      <option value="1.25">125%</option>
      <option value="1.5">150%</option>
      <option value="2">200%</option>
    </select>
  </div>

  <div id="scroll-container">
    <div id="pages-wrapper">
      <div id="placeholder">
        <div class="icon">📄</div>
        <p>Save your .tex file to compile</p>
      </div>
      <div id="error-panel"></div>
    </div>
  </div>

  <script type="module" nonce="${nonce}">
    import * as pdfjsLib from '${pdfJsLib}';
    pdfjsLib.GlobalWorkerOptions.workerSrc = '${pdfJsWorker}';

    const vscode = acquireVsCodeApi();

    const statusDot   = document.getElementById('status-dot');
    const statusText  = document.getElementById('status-text');
    const pagesWrap   = document.getElementById('pages-wrapper');
    const placeholder = document.getElementById('placeholder');
    const errorPanel  = document.getElementById('error-panel');
    const btnPrev     = document.getElementById('btn-prev');
    const btnNext     = document.getElementById('btn-next');
    const pageInfo    = document.getElementById('page-info');
    const zoomSel     = document.getElementById('zoom-select');
    const scrollCont  = document.getElementById('scroll-container');

    let pdfDoc = null;
    let currentPage = 1;
    let totalPages = 0;
    let zoom = 1.0;

    function setStatus(status, detail) {
      statusDot.className = status;
      const labels = { idle: 'Idle', compiling: 'Compiling…', success: 'Ready', error: 'Error' };
      statusText.textContent = detail || labels[status] || status;
    }

    function getContainerWidth() {
      return scrollCont.clientWidth - 48;
    }

    async function renderAllPages(doc) {
      pdfDoc = doc;
      totalPages = doc.numPages;
      currentPage = 1;

      pagesWrap.querySelectorAll('.page-canvas-wrapper').forEach(w => w.remove());
      placeholder.style.display = 'none';
      errorPanel.style.display = 'none';
      updateNavButtons();

      for (let i = 1; i <= totalPages; i++) {
        const wrapper = document.createElement('div');
        wrapper.className = 'page-canvas-wrapper';
        wrapper.dataset.page = i;
        const canvas = document.createElement('canvas');
        wrapper.appendChild(canvas);
        pagesWrap.appendChild(wrapper);
        await renderPage(doc, i, canvas);
      }
    }

    async function renderPage(doc, pageNum, canvas) {
      const page = await doc.getPage(pageNum);
      const containerW = getContainerWidth();
      let scale;

      if (zoom === 'fit') {
        const unscaledVp = page.getViewport({ scale: 1 });
        scale = containerW / unscaledVp.width;
      } else {
        scale = parseFloat(zoom);
      }

      const viewport = page.getViewport({ scale });
      const dpr = window.devicePixelRatio || 1;

      canvas.width  = Math.floor(viewport.width  * dpr);
      canvas.height = Math.floor(viewport.height * dpr);
      canvas.style.width  = viewport.width  + 'px';
      canvas.style.height = viewport.height + 'px';

      const ctx = canvas.getContext('2d');
      ctx.scale(dpr, dpr);
      await page.render({ canvasContext: ctx, viewport }).promise;
    }

    async function reRenderAll() {
      if (!pdfDoc) return;
      for (const wrapper of pagesWrap.querySelectorAll('.page-canvas-wrapper')) {
        const pageNum = parseInt(wrapper.dataset.page);
        const canvas = wrapper.querySelector('canvas');
        if (canvas) await renderPage(pdfDoc, pageNum, canvas);
      }
    }

    function updateNavButtons() {
      pageInfo.textContent = totalPages ? \`\${currentPage} / \${totalPages}\` : '— / —';
      btnPrev.disabled = currentPage <= 1;
      btnNext.disabled = currentPage >= totalPages;
    }

    function scrollToPage(pageNum) {
      const wrapper = pagesWrap.querySelector(\`[data-page="\${pageNum}"]\`);
      if (wrapper) wrapper.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }

    const observer = new IntersectionObserver((entries) => {
      let best = null, bestRatio = 0;
      for (const entry of entries) {
        if (entry.intersectionRatio > bestRatio) { bestRatio = entry.intersectionRatio; best = entry; }
      }
      if (best) {
        const p = parseInt(best.target.dataset.page);
        if (p && p !== currentPage) { currentPage = p; updateNavButtons(); }
      }
    }, { root: scrollCont, threshold: Array.from({length: 11}, (_, i) => i * 0.1) });

    new MutationObserver(() => {
      pagesWrap.querySelectorAll('.page-canvas-wrapper').forEach(w => observer.observe(w));
    }).observe(pagesWrap, { childList: true });

    btnPrev.addEventListener('click', () => {
      if (currentPage > 1) { currentPage--; scrollToPage(currentPage); updateNavButtons(); }
    });
    btnNext.addEventListener('click', () => {
      if (currentPage < totalPages) { currentPage++; scrollToPage(currentPage); updateNavButtons(); }
    });

    zoomSel.addEventListener('change', () => {
      zoom = zoomSel.value === 'fit' ? 'fit' : parseFloat(zoomSel.value);
      reRenderAll();
    });

    window.addEventListener('resize', () => { if (zoom === 'fit') reRenderAll(); });

    window.addEventListener('message', async (event) => {
      const msg = event.data;

      if (msg.type === 'status') {
        setStatus(msg.status, msg.detail);
        if (msg.status === 'error') errorPanel.style.display = 'none';
      }

      if (msg.type === 'pdf') {
        errorPanel.style.display = 'none';
        const binary = atob(msg.data);
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
        try {
          const doc = await pdfjsLib.getDocument({ data: bytes }).promise;
          await renderAllPages(doc);
          setStatus('success', \`\${doc.numPages} page\${doc.numPages !== 1 ? 's' : ''}\`);
        } catch (e) {
          setStatus('error', 'PDF render failed');
        }
      }

      if (msg.type === 'error') {
        errorPanel.style.display = 'block';
        errorPanel.textContent = msg.log || 'Compilation failed';
        placeholder.style.display = 'none';
      }
    });
  </script>
</body>
</html>`;
  }
}
