(() => {
  'use strict';

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));
  const workspace = $('#workspace');
  const toolGrid = $('#toolGrid');
  const searchInput = $('#toolSearch');
  const emptySearch = $('#emptySearch');
  const toast = $('#toast');
  const signatureModal = $('#signatureModal');
  const signatureCanvas = $('#signatureCanvas');
  const signatureContext = signatureCanvas.getContext('2d');
  const state = { tool: null, files: [], category: 'all', signatureReady: false, drawing: false, hasInk: false, editor: null, dockDrag: null, smartShapes: loadSmartShapeSetting() };
  const dockLayout = loadDockLayout();

  const toolInfo = {
    merge: { title: 'دمج PDF', description: 'اجمع ملفين أو أكثر في ملف PDF واحد.', icon: '⇄', iconClass: 'icon-blue', accept: '.pdf,application/pdf', multiple: true, button: 'دمج الملفات', minimum: 2, hint: 'تأكد من ترتيب الملفات قبل الدمج؛ سيتم اتباع الترتيب الظاهر.' },
    split: { title: 'تقسيم PDF', description: 'اختار الصفحات اللي تريد الاحتفاظ بها في ملف جديد.', icon: '▤', iconClass: 'icon-orange', accept: '.pdf,application/pdf', button: 'استخراج الصفحات', hint: 'اكتب الأرقام أو النطاقات مثل 1, 3-5.' },
    compress: { title: 'ضغط PDF', description: 'قلّل حجم الملف بإنشاء نسخة أخف من صفحاته.', icon: '⌁', iconClass: 'icon-green', accept: '.pdf,application/pdf', button: 'ضغط الملف', hint: 'لضغط الصور المضمنة، تتحول الصفحات إلى صور وقد لا يبقى النص قابلًا للتحديد.' },
    rotate: { title: 'تدوير الصفحات', description: 'غيّر اتجاه جميع صفحات الملف بالزاوية التي تختارها.', icon: '↻', iconClass: 'icon-lilac', accept: '.pdf,application/pdf', button: 'تدوير الصفحات' },
    delete: { title: 'حذف صفحات', description: 'احذف الصفحات غير المطلوبة واحفظ نسخة جديدة.', icon: '▱', iconClass: 'icon-red', accept: '.pdf,application/pdf', button: 'حذف الصفحات', hint: 'اكتب أرقام الصفحات المراد حذفها، مثل 2, 4-6.' },
    reorder: { title: 'ترتيب الصفحات', description: 'حدد الترتيب الجديد للصفحات باستخدام أرقامها.', icon: '☷', iconClass: 'icon-teal', accept: '.pdf,application/pdf', button: 'حفظ الترتيب', hint: 'اكتب ترتيبًا مثل 3, 1, 2. الصفحات التي لم تذكرها ستُضاف في النهاية.' },
    sign: { title: 'توقيع PDF', description: 'ارسم توقيعك وأضفه إلى الصفحة التي تختارها.', icon: '✎', iconClass: 'icon-purple', accept: '.pdf,application/pdf', button: 'ارسم التوقيع', hint: 'سيُضاف التوقيع أسفل الصفحة المختارة. التوقيع صورة مرئية وليس شهادة رقمية.' },
    draw: { title: 'الرسم على PDF', description: 'افتح الملف وشاهد صفحاته، ثم ارسم أو ظلّل مباشرة عليها.', icon: '🖊', iconClass: 'icon-purple', accept: '.pdf,application/pdf', button: 'فتح المحرر', hint: 'القلم والهايلايتر والممحاة تعمل على الصفحة مباشرة. التراجع يمسح آخر حركة.' },
    watermark: { title: 'علامة مائية', description: 'أضف نصًا مائيًا في منتصف صفحات مستندك.', icon: '◈', iconClass: 'icon-pink', accept: '.pdf,application/pdf', button: 'إضافة العلامة', hint: 'يدعم النص العربي، واللون والشفافية قابلان للتخصيص.' },
    pageNumbers: { title: 'ترقيم الصفحات', description: 'أضف أرقامًا أسفل صفحات ملفك.', icon: '№', iconClass: 'icon-blue', accept: '.pdf,application/pdf', button: 'ترقيم الصفحات' },
    images: { title: 'صور إلى PDF', description: 'حوّل صور JPG وPNG إلى ملف PDF واحد.', icon: '▧', iconClass: 'icon-yellow', accept: '.jpg,.jpeg,.png,image/jpeg,image/png', multiple: true, button: 'إنشاء PDF', minimum: 1, hint: 'ستظهر كل صورة في صفحة منفصلة وبترتيب الملفات.' },
    pdfImages: { title: 'PDF إلى صور', description: 'حوّل صفحات PDF إلى صور PNG ونزّلها في ملف ZIP.', icon: '▨', iconClass: 'icon-cyan', accept: '.pdf,application/pdf', button: 'تحويل إلى صور', hint: 'تتم عملية التحويل داخل جهازك. الملف الناتج ZIP يحتوي على صورة لكل صفحة مختارة.' },
    text: { title: 'استخراج النص', description: 'استخرج طبقة النص الموجودة داخل ملف PDF إلى ملف TXT.', icon: 'T', iconClass: 'icon-gray', accept: '.pdf,application/pdf', button: 'استخراج النص', hint: 'يعمل مع ملفات PDF التي تحتوي على نص قابل للقراءة؛ الصفحات المصورة تحتاج إلى OCR.' }
  };

  if (window.pdfjsLib) {
    pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
  }

  function formatSize(bytes) {
    if (!bytes) return '0 بايت';
    const units = ['بايت', 'KB', 'MB', 'GB'];
    const i = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
    const value = bytes / Math.pow(1024, i);
    return `${value.toLocaleString('ar-EG', { maximumFractionDigits: i ? 1 : 0 })} ${units[i]}`;
  }

  function showToast(message) {
    toast.textContent = message;
    toast.classList.add('show');
    window.clearTimeout(showToast.timer);
    showToast.timer = window.setTimeout(() => toast.classList.remove('show'), 2800);
  }

  function extensionless(name) { return name.replace(/\.[^.]+$/, '').replace(/[\\/:*?"<>|]/g, '-'); }

  function optionsMarkup(id) {
    switch (id) {
      case 'split': return `<div class="option-row"><div class="option-field"><label for="pageRange">الصفحات المطلوبة</label><input id="pageRange" type="text" placeholder="مثال: 1, 3-5" dir="ltr" autocomplete="off"></div></div>`;
      case 'delete': return `<div class="option-row"><div class="option-field"><label for="pageRange">الصفحات المراد حذفها</label><input id="pageRange" type="text" placeholder="مثال: 2, 4-6" dir="ltr" autocomplete="off"></div></div>`;
      case 'reorder': return `<div class="option-row"><div class="option-field"><label for="pageRange">الترتيب الجديد</label><input id="pageRange" type="text" placeholder="مثال: 3, 1, 2" dir="ltr" autocomplete="off"></div></div>`;
      case 'rotate': return `<div class="option-row"><div class="option-field"><label for="rotation">زاوية التدوير</label><select id="rotation"><option value="90">90° مع عقارب الساعة</option><option value="180">180°</option><option value="270">90° عكس عقارب الساعة</option></select></div></div>`;
      case 'compress': return `<div class="option-row"><div class="option-field"><label for="quality">جودة الصورة</label><select id="quality"><option value="0.55">أصغر حجم</option><option value="0.72" selected>متوازنة</option><option value="0.86">جودة أعلى</option></select></div></div><div class="notice">ضغط الصفحات يحوّلها إلى صور؛ قد لا يبقى النص قابلًا للبحث أو التحديد.</div>`;
      case 'sign': return `<div class="option-row"><div class="option-field"><label for="signPage">رقم الصفحة</label><input id="signPage" type="number" value="1" min="1" dir="ltr"></div></div>`;
      case 'watermark': return `<div class="option-row"><div class="option-field"><label for="watermarkText">نص العلامة المائية</label><input id="watermarkText" type="text" value="نسخة للمراجعة" maxlength="60"></div><div class="option-field"><label for="watermarkColor">اللون</label><input id="watermarkColor" type="color" value="#4664d9"></div><div class="option-field"><label for="watermarkOpacity">الشفافية</label><select id="watermarkOpacity"><option value="0.12">خفيفة</option><option value="0.22" selected>متوسطة</option><option value="0.36">واضحة</option></select></div></div>`;
      case 'pageNumbers': return `<div class="option-row"><div class="option-field"><label for="startingNumber">ابدأ الترقيم من</label><input id="startingNumber" type="number" value="1" min="1" dir="ltr"></div></div>`;
      case 'pdfImages': return `<div class="option-row"><div class="option-field"><label for="pageRange">الصفحات (اتركه فارغًا للكل)</label><input id="pageRange" type="text" placeholder="مثال: 1, 3-5" dir="ltr" autocomplete="off"></div></div>`;
      default: return '';
    }
  }

  function openTool(id) {
    const info = toolInfo[id];
    if (!info) return;
    if (state.editor && state.editor.pageObserver) state.editor.pageObserver.disconnect();
    state.editor = null;
    state.tool = id;
    state.files = [];
    state.signatureReady = false;
    workspace.classList.remove('pdf-editor-workspace', 'editor-fullscreen');
    workspace.hidden = false;
    workspace.innerHTML = `
      <div class="workspace-head">
        <div class="workspace-title"><span class="tool-icon ${info.iconClass}">${info.icon}</span><div><h3>${info.title}</h3><p>${info.description}</p></div></div>
        <button class="workspace-close" type="button" aria-label="إغلاق الأداة">×</button>
      </div>
      <label class="drop-zone" id="dropZone" for="fileInput" tabindex="0">
        <span class="drop-icon">↑</span><strong>اسحب الملفات هنا أو اضغط للاختيار</strong><small>${id === 'images' ? 'JPG أو PNG' : 'ملفات PDF'} · ${info.multiple ? 'يمكن اختيار أكثر من ملف' : 'ملف واحد'} · معالجة محلية</small>
        <input id="fileInput" type="file" accept="${info.accept}" ${info.multiple ? 'multiple' : ''}>
      </label>
      <div class="file-list" id="fileList"></div>
      ${optionsMarkup(id)}
      <div class="workspace-actions"><span class="privacy-hint"><b>✓</b> ملفاتك لا تغادر جهازك</span><button type="button" class="button button-primary" id="runTool">${info.button}<span>←</span></button></div>
      <div class="workspace-status" id="workspaceStatus" role="status"></div>`;
    $('#fileInput').addEventListener('change', (event) => addFiles(event.target.files));
    $('#dropZone').addEventListener('keydown', (event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); $('#fileInput').click(); } });
    $('#dropZone').addEventListener('dragover', (event) => { event.preventDefault(); $('#dropZone'].classList.add('drag-over'); });
    $('#dropZone').addEventListener('dragleave', () => $('#dropZone').classList.remove('drag-over'));
    $('#dropZone').addEventListener('drop', (event) => { event.preventDefault(); $('#dropZone'].classList.remove('drag-over'); addFiles(event.dataTransfer.files); });
    $('.workspace-close').addEventListener('click', () => { workspace.hidden = true; state.files = []; });
    $('#runTool').addEventListener('click', onRun);
    workspace.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  function addFiles(fileList) {
    const info = toolInfo[state.tool];
    if (!info) return;
    const incoming = Array.from(fileList || []).filter((file) => state.tool === 'images' ? /^image\/(png|jpeg)$/.test(file.type) : file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf'));
    if (!incoming.length) { showToast(state.tool === 'images' ? 'اختار صور JPG أو PNG.' : 'اختار ملف PDF صالح.'); return; }
    state.files = info.multiple ? state.files.concat(incoming) : [incoming[0]];
    renderFiles();
  }

  function renderFiles() {
    const list = $('#fileList');
    if (!list) return;
    list.innerHTML = state.files.map((file, index) => `<div class="file-item"><span class="file-badge">${state.tool === 'images' ? 'IMG' : 'PDF'}</span><span class="file-info"><strong title="${escapeHtml(file.name)}">${escapeHtml(file.name)}</strong><small>${formatSize(file.size)}</small></span><button class="remove-file" type="button" data-file-index="${index}" aria-label="إزالة ${escapeHtml(file.name)}">×</button></div>`).join('');
    $$('.remove-file', list).forEach((button) => button.addEventListener('click', () => { state.files.splice(Number(button.dataset.fileIndex), 1); renderFiles(); }));
  }

  function escapeHtml(value) { return String(value).replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]); }

  function status(message, kind = '') {
    const element = $('#workspaceStatus');
    if (!element) return;
    element.className = `workspace-status visible ${kind}`;
    element.innerHTML = kind === 'working' ? `<span class="spinner"></span>${escapeHtml(message)}` : escapeHtml(message);
  }

  function requirePdfLib() {
    if (!window.PDFLib) throw new Error('تعذر تحميل أدوات معالجة PDF. تأكد من اتصال الإنترنت ثم حدّث الصفحة.');
    return PDFLib;
  }

  function requirePdfJs() {
    if (!window.pdfjsLib) throw new Error('تعذر تحميل أدوات قراءة PDF. تأكد من اتصال الإنترنت ثم حدّث الصفحة.');
    return pdfjsLib;
  }

  function parsePages(value, max, allowEmpty = false) {
    const raw = value.trim();
    if (!raw) {
      if (allowEmpty) return Array.from({ length: max }, (_, index) => index);
      throw new Error('اكتب أرقام الصفحات أولًا.');
    }
    const pages = [];
    for (const part of raw.split(',').map((item) => item.trim()).filter(Boolean)) {
      const match = part.match(/^(\d+)\s*(?:-\s*(\d+))?$/);
      if (!match) throw new Error('صيغة الصفحات غير صحيحة. استخدم مثلًا 1, 3-5.');
      const start = Number(match[1]);
      const end = match[2] ? Number(match[2]) : start;
      if (start < 1 || end < start || end > max) throw new Error(`أرقام الصفحات يجب أن تكون بين 1 و${max}.`);
      for (let page = start; page <= end; page += 1) {
        const index = page - 1;
        if (!pages.includes(index)) pages.push(index);
      }
    }
    return pages;
  }

  async function readPdf(file) {
    const lib = requirePdfLib();
    return lib.PDFDocument.load(new Uint8Array(await file.arrayBuffer()), { updateMetadata: false });
  }

  function saveDownload(blob, fileName) {
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = fileName;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 20000);
  }

  function downloadPdf(bytes, fileName) { saveDownload(new Blob([bytes], { type: 'application/pdf' }), fileName); }

  async function onRun() {
    const info = toolInfo[state.tool];
    if (!state.files.length) { status('اختار ملفًا للبدء.', 'error'); return; }
    if (state.files.length < (info.minimum || 1)) { status(`تحتاج إلى ${info.minimum} ملفات على الأقل.`, 'error'); return; }
    if (state.tool === 'draw') { await openPdfEditor(); return; }
    if (state.tool === 'sign') { openSignature(); return; }
    await performAction();
  }

  async function openPdfEditor() {
    const file = state.files[0];
    const button = $('#runTool');
    button.disabled = true;
    button.innerHTML = '<span class="spinner"></span> جاري فتح الملف';
    status('جاري تجهيز معاينة الملف…', 'working');
    try {
      const bytes = await file.arrayBuffer();
      const jsDocument = await requirePdfJs().getDocument({ data: new Uint8Array(bytes.slice(0)) }).promise;
      state.editor = { file, sourceBytes: bytes, jsDocument, pageNumber: 1, pageCount: jsDocument.numPages, strokes: new Map(), viewports: new Map(), mode: 'pen', color: '#263d5c', brushSize: 5, zoom: 1, smartShapes: state.smartShapes, drawing: false, activeStroke: null, viewMode: 'single', touchPointers: new Map(), panGesture: false, panTotalX: 0, panTotalY: 0, panCanScroll: false, gestureMode: 'none', initialTouchDistance: 0, initialGestureZoom: 1, previewZoom: 1, activePointerId: null };
      renderEditorWorkspace();
      await renderEditorPage();
    } catch (error) {
      console.error(error);
      const message = error && error.message ? error.message : 'تعذر فتح الملف. تأكد أنه PDF صالح وغير محمي بكلمة مرور.';
      if ($('#editorStatus')) editorStatus(message, 'error');
      else status(message, 'error');
      button.disabled = false;
      button.innerHTML = `${toolInfo.draw.button}<span>←</span>`;
    }
  }

  function renderEditorWorkspace() {
    const editor = state.editor;
    workspace.classList.add('pdf-editor-workspace');
    workspace.innerHTML = `
      <div class="editor-dock" role="toolbar" aria-label="أدوات PDF">
        <div class="dock-group dock-window"><button class="dock-grip" id="dragEditorDock" type="button" aria-label="اسحب شريط الأدوات" title="اسحب الشريط لتحريكه">⠿</button><button class="dock-close" id="exitDrawing" type="button" aria-label="إغلاق المحرر" title="إغلاق">×</button><button class="dock-button" id="fullscreenEditor" type="button" aria-label="ملء الشاشة" title="ملء الشاشة"><span>⛶</span></button></div>
        <i class="dock-divider"></i>
        <div class="dock-group dock-tools"><button type="button" class="dock-button draw-tool active" data-mode="pen" aria-pressed="true" title="قلم" aria-label="قلم">✎</button><button type="button" class="dock-button draw-tool" data-mode="highlighter" aria-pressed="false" title="هايلايتر" aria-label="هايلايتر">▰</button><button type="button" class="dock-button draw-tool" data-mode="eraser" aria-pressed="false" title="ممحاة" aria-label="ممحاة">⌫</button><button type="button" class="dock-button smart-shapes" id="smartShapes" aria-pressed="false" title="تصحيح الأشكال تلقائيًا" aria-label="تصحيح الأشكال تلقائيًا">◇</button></div>
        <div class="dock-group dock-options"><input id="drawColor" type="color" value="#263d5c" aria-label="لون القلم" title="اللون"><input id="brushSize" type="range" min="2" max="24" value="5" aria-label="سُمك القلم" title="سُمك القلم"></div>
        <i class="dock-divider"></i>
        <div class="dock-group dock-mark-actions"><button type="button" class="dock-button" id="undoStroke" title="تراجع" aria-label="تراجع">↶</button><button type="button" class="dock-button" id="clearPage" title="مسح علامات الصفحة" aria-label="مسح الصفحة">⌫</button></div>
        <i class="dock-divider"></i>
        <div class="dock-group zoom-controls"><button class="dock-button" id="zoomOut" type="button" aria-label="تصغير" title="تصغير">−</button><span id="zoomLabel" class="zoom-label">100%</span><button class="dock-button" id="zoomIn" type="button" aria-label="تكبير" title="تكبير">＋</button><button class="dock-button zoom-fit" id="zoomFit" type="button" aria-label="ملاءمة الصفحة" title="ملاءمة الصفحة">⌖</button></div>
        <i class="dock-divider"></i>
        <div class="dock-group dock-pages"><button class="dock-button" id="previousPage" type="button" aria-label="الصفحة السابقة">‹</button><span class="page-counter"><b id="currentPageLabel">1</b><span>/</span>${editor.pageCount.toLocaleString('ar-EG')}</span><button class="dock-button" id="nextPage" type="button" aria-label="الصفحة التالية">›</button></div>
        <div class="dock-group view-switch" role="group" aria-label="طريقة عرض الصفحات"><button type="button" class="view-choice active" data-view="single" aria-pressed="true" title="صفحة واحدة">▢</button><button type="button" class="view-choice" data-view="continuous" aria-pressed="false" title="صفحات متتابعة">▤</button><button type="button" class="view-choice" data-view="spread" aria-pressed="false" title="صفحتان جنبًا إلى جنب">▥</button></div>
        <i class="dock-divider"></i>
        <div class="dock-group dock-end"><button type="button" class="dock-button dock-orientation" id="toggleDockOrientation" title="تغيير اتجاه الشريط" aria-label="تغيير اتجاه الشريط">↔</button><button type="button" class="dock-save" id="saveDrawing" title="حفظ وتنزيل PDF"><span>↓</span><b>حفظ</b></button></div>
      </div>
      <div class="editor-stage" id="editorStage"><div class="editor-pages view-single" id="editorPages"></div></div>
      <div class="workspace-status" id="editorStatus" role="status"></div>`;

    $$('.draw-tool').forEach((button) => button.addEventListener('click', () => setDrawingMode(button.dataset.mode)));
    $('#smartShapes').classList.toggle('active', editor.smartShapes);
    $('#smartShapes').setAttribute('aria-pressed', String(editor.smartShapes));
    $('#smartShapes').addEventListener('click', toggleSmartShapes);
    $('#drawColor').addEventListener('input', (event) => { editor.color = event.target.value; if (editor.mode === 'eraser') setDrawingMode('pen'); });
    $('#brushSize').addEventListener('input', (event) => { editor.brushSize = Number(event.target.value); });
    $('#undoStroke').addEventListener('click', undoDrawingStroke);
    $('#clearPage').addEventListener('click', clearDrawingPage);
    $('#zoomOut').addEventListener('click', () => changeEditorZoom(-.15));
    $('#zoomIn').addEventListener('click', () => changeEditorZoom(.15));
    $('#zoomFit').addEventListener('click', () => setEditorZoom(1));
    $('#previousPage').addEventListener('click', () => changeEditorPage(-1));
    $('#nextPage').addEventListener('click', () => changeEditorPage(1));
    $$('.view-choice').forEach((button) => button.addEventListener('click', () => setEditorView(button.dataset.view)));
    $('#fullscreenEditor').addEventListener('click', toggleEditorFullscreen);
    $('#toggleDockOrientation').addEventListener('click', toggleDockOrientation);
    const dockGrip = $('#dragEditorDock');
    dockGrip.addEventListener('pointerdown', startDockDrag);
    dockGrip.addEventListener('pointermove', continueDockDrag);
    dockGrip.addEventListener('pointerup', finishDockDrag);
    dockGrip.addEventListener('pointercancel', finishDockDrag);
    $('#exitDrawing').addEventListener('click', async () => {
      if (document.fullscreenElement === workspace) await document.exitFullscreen();
      workspace.classList.remove('editor-fullscreen');
      if (state.editor && state.editor.pageObserver) state.editor.pageObserver.disconnect();
      state.editor = null;
      workspace.hidden = true;
    });
    $('#saveDrawing').addEventListener('click', saveDrawingEdits);
    $('#editorPages').addEventListener('pointerdown', beginDrawingStroke);
    $('#editorPages').addEventListener('pointermove', continueDrawingStroke);
    ['pointerup', 'pointercancel', 'lostpointercapture'].forEach((name) => $('#editorPages').addEventListener(name, finishDrawingStroke));
    $('#editorStage').addEventListener('scroll', handleEditorScroll, { passive: true });
    applyDockLayout();
    syncFullscreenButton();
  }

  async function renderEditorPage({ preserveScroll = false } = {}) {
    const editor = state.editor;
    const stage = $('#editorStage');
    const pages = $('#editorPages');
    if (!editor || !stage || !pages) return;
    const renderVersion = (editor.renderVersion || 0) + 1;
    editor.renderVersion = renderVersion;
    const previousScrollTop = stage.scrollTop;
    const previousScrollLeft = stage.scrollLeft;
    if (editor.pageObserver) editor.pageObserver.disconnect();
    pages.classList.add('render-busy');
    const stagedCards = [];
    const addStagedCard = (number) => {
      const card = createEditorPageCard(number);
      card.classList.add('render-staging');
      stagedCards.push(card);
      pages.appendChild(card);
      return card;
    };

    try {
      if (editor.viewMode === 'continuous') {
        for (let number = 1; number <= editor.pageCount; number += 1) addStagedCard(number);
        const current = stagedCards.find((card) => Number(card.dataset.pageNumber) === editor.pageNumber);
        if ('IntersectionObserver' in window) {
          await paintEditorPage(editor.pageNumber, current);
        } else {
          for (const card of stagedCards) await paintEditorPage(Number(card.dataset.pageNumber), card);
        }
      } else {
        let numbers = [editor.pageNumber];
        if (editor.viewMode === 'spread') {
          const first = Math.floor((editor.pageNumber - 1) / 2) * 2 + 1;
          numbers = [first];
          if (first + 1 <= editor.pageCount) numbers.push(first + 1);
        }
        for (const number of numbers) {
          const card = addStagedCard(number);
          await paintEditorPage(number, card);
        }
      }

      if (state.editor !== editor || editor.renderVersion !== renderVersion) return;
      $$('.editor-page:not(.render-staging)', pages).forEach((card) => card.remove());
      stagedCards.forEach((card) => card.classList.remove('render-staging'));
      pages.className = `editor-pages view-${editor.viewMode}${editor.zoom > 1.001 ? ' zoomed' : ''}`;
      pages.style.transform = '';
      pages.style.transformOrigin = '';

      if (editor.viewMode === 'continuous') {
        if ('IntersectionObserver' in window) {
          editor.pageObserver = new IntersectionObserver((entries) => {
            entries.forEach((entry) => {
              if (!entry.isIntersecting) return;
              const number = Number(entry.target.dataset.pageNumber);
              paintEditorPage(number, entry.target).catch((error) => editorStatus(error.message || 'تعذر عرض الصفحة.', 'error'));
            });
            updateCurrentContinuousPage();
          }, { root: stage, rootMargin: '700px 0px', threshold: .01 });
          stagedCards.forEach((card) => editor.pageObserver.observe(card));
        }
        if (preserveScroll) {
          stage.scrollTop = previousScrollTop;
          stage.scrollLeft = previousScrollLeft;
        } else {
          $(`.editor-page[data-page-number="${editor.pageNumber}"]`, pages)?.scrollIntoView({ block: 'start' });
        }
      } else {
        stage.scrollTop = preserveScroll ? previousScrollTop : 0;
        stage.scrollLeft = preserveScroll ? previousScrollLeft : 0;
      }

      editor.lastStageWidth = stage.clientWidth;
      editor.lastStageHeight = stage.clientHeight;
      updateEditorNavigation();
    } catch (error) {
      stagedCards.forEach((card) => card.remove());
      if (state.editor === editor && editor.renderVersion === renderVersion) {
        pages.classList.remove('render-busy');
        pages.style.transform = '';
        pages.style.transformOrigin = '';
      }
      throw error;
    } finally {
      if (state.editor !== editor || editor.renderVersion !== renderVersion) stagedCards.forEach((card) => card.remove());
      if (state.editor === editor && editor.renderVersion === renderVersion) pages.classList.remove('render-busy');
    }
  }

  function createEditorPageCard(pageNumber) {
    const card = document.createElement('div');
    card.className = 'editor-page page-loading';
    card.dataset.pageNumber = String(pageNumber);
    card.setAttribute('aria-label', `صفحة ${pageNumber}`);
    card.style.aspectRatio = '0.77';
    return card;
  }

  async function paintEditorPage(pageNumber, card) {
    const editor = state.editor;
    if (!editor || !card || !card.isConnected || card.dataset.rendered === 'true' || card.dataset.rendered === 'rendering') return;
    const renderVersion = editor.renderVersion || 0;
    card.dataset.rendered = 'rendering';
    try {
    const page = await editor.jsDocument.getPage(pageNumber);
    const unitViewport = page.getViewport({ scale: 1 });
    const stage = $('#editorStage');
    const style = getComputedStyle(stage);
    const isFullscreen = document.fullscreenElement === workspace || workspace.classList.contains('editor-fullscreen');
    const gap = editor.viewMode === 'spread' ? 52 : (isFullscreen ? 0 : 34);
    const paddingX = parseFloat(style.paddingLeft) + parseFloat(style.paddingRight);
    const paddingY = parseFloat(style.paddingTop) + parseFloat(style.paddingBottom);
    const availableWidth = Math.max(160, stage.clientWidth - paddingX - gap);
    const maxWidth = editor.viewMode === 'spread' ? Math.max(130, availableWidth / 2) : availableWidth;
    const availableHeight = Math.max(180, stage.clientHeight - paddingY - (isFullscreen ? 0 : 34));
    const pageAspect = unitViewport.width / unitViewport.height;
    const availableAspect = maxWidth / availableHeight;
    const widthFit = editor.viewMode === 'continuous'
      || (window.innerWidth <= 1366 && availableAspect > pageAspect * 1.25);
    const fitScale = Math.min(
      2.1,
      maxWidth / unitViewport.width,
      widthFit ? Infinity : availableHeight / unitViewport.height
    );
    const scale = fitScale * editor.zoom;
    const viewport = page.getViewport({ scale });
    const cssWidth = Math.ceil(viewport.width);
    const cssHeight = Math.ceil(viewport.height);
    const maxBackingSide = editor.viewMode === 'continuous' ? 3800 : 4200;
    const outputScale = Math.min(Math.min(window.devicePixelRatio || 1, 2), maxBackingSide / Math.max(cssWidth, cssHeight));
    const width = Math.ceil(cssWidth * outputScale);
    const height = Math.ceil(cssHeight * outputScale);
    card.innerHTML = `<canvas class="pdf-canvas" aria-hidden="true"></canvas><canvas class="ink-canvas" data-page-number="${pageNumber}" aria-label="ارسم هنا فوق صفحة PDF"></canvas>`;
    card.classList.remove('page-loading');
    card.style.aspectRatio = '';
    card.style.width = `${cssWidth}px`;
    card.style.height = `${cssHeight}px`;
    const base = $('.pdf-canvas', card);
    const overlay = $('.ink-canvas', card);
    base.width = overlay.width = width;
    base.height = overlay.height = height;
    overlay.dataset.outputScale = String(outputScale);
    const context = base.getContext('2d', { alpha: false });
    context.fillStyle = document.documentElement.dataset.theme === 'dark' ? '#18253a' : '#ffffff';
    context.fillRect(0, 0, width, height);
    const transform = outputScale === 1 ? null : [outputScale, 0, 0, outputScale, 0, 0];
    await page.render({ canvasContext: context, viewport, transform }).promise;
    if (state.editor !== editor || editor.renderVersion !== renderVersion) return;
    card.dataset.rendered = 'true';
    editor.viewports.set(pageNumber, { unit: unitViewport, pageRotation: page.rotate || 0, scale, outputScale });
    redrawEditorOverlay(pageNumber, overlay);
    } catch (error) {
      card.dataset.rendered = '';
      throw error;
    }
  }

  function updateEditorNavigation() {
    const editor = state.editor;
    if (!editor || !$('#currentPageLabel')) return;
    $('#currentPageLabel').textContent = editor.pageNumber.toLocaleString('ar-EG');
    const firstPage = editor.viewMode === 'spread' ? Math.floor((editor.pageNumber - 1) / 2) * 2 + 1 : editor.pageNumber;
    const step = editor.viewMode === 'spread' ? 2 : 1;
    $('#previousPage').disabled = firstPage <= 1;
    $('#nextPage').disabled = firstPage + step > editor.pageCount;
  }

  async function setEditorView(view) {
    const editor = state.editor;
    if (!editor || editor.viewMode === view) return;
    editor.viewMode = view;
    $$('.view-choice').forEach((button) => {
      const active = button.dataset.view === view;
      button.classList.toggle('active', active);
      button.setAttribute('aria-pressed', String(active));
    });
    await renderEditorPage();
  }

  async function changeEditorZoom(delta) {
    await setEditorZoom(state.editor.zoom + delta);
  }

  async function setEditorZoom(zoom) {
    const editor = state.editor;
    if (!editor) return;
    editor.zoom = Math.max(.5, Math.min(3, Math.round(zoom * 100) / 100));
    $('#zoomLabel').textContent = `${Math.round(editor.zoom * 100).toLocaleString('ar-EG')}%`;
    await renderEditorPage({ preserveScroll: true });
  }

  async function changeEditorPage(offset) {
    const editor = state.editor;
    const step = editor.viewMode === 'spread' ? 2 : 1;
    const currentFirstPage = editor.viewMode === 'spread' ? Math.floor((editor.pageNumber - 1) / 2) * 2 + 1 : editor.pageNumber;
    const nextPage = currentFirstPage + offset * step;
    if (nextPage < 1 || nextPage > editor.pageCount) return;
    if (editor.viewMode === 'continuous') {
      editor.pageNumber = nextPage;
      updateEditorNavigation();
      $(`.editor-page[data-page-number="${nextPage}"]`, $('#editorPages'))?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }
    $('#previousPage').disabled = true;
    $('#nextPage').disabled = true;
    try {
      editor.pageNumber = nextPage;
      await renderEditorPage();
    } catch (error) {
      editorStatus(error.message || 'تعذر عرض الصفحة.', 'error');
    } finally {
      if (state.editor && $('#previousPage')) {
        updateEditorNavigation();
      }
    }
  }

  function setDrawingMode(mode) {
    const editor = state.editor;
    if (!editor) return;
    editor.mode = mode;
    $$('.draw-tool').forEach((button) => {
      const active = button.dataset.mode === mode;
      button.classList.toggle('active', active);
      button.setAttribute('aria-pressed', String(active));
    });
    $$('.ink-canvas').forEach((overlay) => { overlay.style.cursor = mode === 'eraser' ? 'cell' : mode === 'highlighter' ? 'text' : 'crosshair'; });
  }

  function currentStrokes(pageNumber = state.editor.pageNumber) {
    const editor = state.editor;
    if (!editor.strokes.has(pageNumber)) editor.strokes.set(pageNumber, []);
    return editor.strokes.get(pageNumber);
  }

  function pointerPosition(event, canvas) {
    const bounds = canvas.getBoundingClientRect();
    return { x: Math.max(0, Math.min(1, (event.clientX - bounds.left) / bounds.width)), y: Math.max(0, Math.min(1, (event.clientY - bounds.top) / bounds.height)) };
  }

  function beginDrawingStroke(event) {
    const editor = state.editor;
    const canvas = event.target.closest('.ink-canvas');
    if (!editor || !canvas) return;
    event.preventDefault();
    if (event.pointerType === 'touch') {
      editor.touchPointers.set(event.pointerId, { x: event.clientX, y: event.clientY, pageNumber: Number(canvas.dataset.pageNumber) });
      if (editor.touchPointers.size >= 2) {
        cancelActiveStroke();
        if (editor.touchPointers.size === 2) {
          editor.panGesture = true;
          editor.gestureMode = 'pending';
          editor.panCenter = touchCenter(editor.touchPointers);
          editor.gestureStartCenter = editor.panCenter;
          editor.zoomAnchor = captureZoomAnchor(editor.gestureStartCenter, editor.touchPointers);
          editor.initialTouchDistance = touchDistance(editor.touchPointers);
          editor.initialGestureZoom = editor.zoom;
          editor.previewZoom = editor.zoom;
          editor.pinchOrigin = null;
          editor.pinchOffset = { x: 0, y: 0 };
          editor.panTotalX = 0;
          editor.panTotalY = 0;
          const stage = $('#editorStage');
          editor.panCanScroll = stage.scrollHeight > stage.clientHeight + 2 || stage.scrollWidth > stage.clientWidth + 2;
        }
        if (canvas.setPointerCapture) canvas.setPointerCapture(event.pointerId);
        return;
      }
      if (editor.panGesture) return;
    }
    if (canvas.setPointerCapture) canvas.setPointerCapture(event.pointerId);
    const pageNumber = Number(canvas.dataset.pageNumber);
    editor.activePageNumber = pageNumber;
    editor.pageNumber = pageNumber;
    editor.activeCanvas = canvas;
    editor.activePointerId = event.pointerId;
    const outputScale = Number(canvas.dataset.outputScale) || 1;
    const stroke = { mode: editor.mode, color: editor.color, size: editor.brushSize / (canvas.height / outputScale), points: [pointerPosition(event, canvas)] };
    currentStrokes(pageNumber).push(stroke);
    editor.activeStroke = stroke;
    editor.drawing = true;
    updateEditorNavigation();
    drawStrokeSegment(canvas.getContext('2d'), stroke, stroke.points[0], stroke.points[0], canvas.width, canvas.height);
  }

  function continueDrawingStroke(event) {
    const editor = state.editor;
    if (!editor) return;
    if (event.pointerType === 'touch' && editor.touchPointers.has(event.pointerId)) {
      const touchPoint = editor.touchPointers.get(event.pointerId);
      editor.touchPointers.set(event.pointerId, { x: event.clientX, y: event.clientY, pageNumber: touchPoint?.pageNumber });
      if (editor.panGesture && editor.touchPointers.size >= 2) {
        const center = touchCenter(editor.touchPointers);
        const deltaX = center.x - editor.panCenter.x;
        const deltaY = center.y - editor.panCenter.y;
        const stage = $('#editorStage');
        const distance = touchDistance(editor.touchPointers);
        if (editor.gestureMode === 'pending') {
          if (Math.abs(distance - editor.initialTouchDistance) > Math.max(10, editor.initialTouchDistance * .04)) editor.gestureMode = 'pinch';
          else if (Math.hypot(center.x - editor.gestureStartCenter.x, center.y - editor.gestureStartCenter.y) > 8) editor.gestureMode = 'pan';
        }
        if (editor.gestureMode === 'pinch') {
          const ratio = distance / Math.max(editor.initialTouchDistance, 1);
          editor.previewZoom = Math.max(.5, Math.min(3, editor.initialGestureZoom * ratio));
          editor.pinchOffset = {
            x: center.x - editor.gestureStartCenter.x,
            y: center.y - editor.gestureStartCenter.y
          };
          const pages = $('#editorPages');
          if (!editor.pinchOrigin) {
            const bounds = pages.getBoundingClientRect();
            editor.pinchOrigin = { x: editor.gestureStartCenter.x - bounds.left, y: editor.gestureStartCenter.y - bounds.top };
          }
          pages.style.transformOrigin = `${editor.pinchOrigin.x}px ${editor.pinchOrigin.y}px`;
          pages.style.transform = `translate3d(${editor.pinchOffset.x}px, ${editor.pinchOffset.y}px, 0) scale(${editor.previewZoom / editor.initialGestureZoom})`;
          $('#zoomLabel').textContent = `${Math.round(editor.previewZoom * 100).toLocaleString('ar-EG')}%`;
        } else if (editor.gestureMode === 'pan') {
          editor.panTotalX += deltaX;
          editor.panTotalY += deltaY;
          stage.scrollTop -= deltaY;
          stage.scrollLeft -= deltaX;
        }
        editor.panCenter = center;
        return;
      }
    }
    if (!editor.drawing || !editor.activeStroke || editor.activePointerId !== event.pointerId) return;
    event.preventDefault();
    const stroke = editor.activeStroke;
    const canvas = editor.activeCanvas;
    const current = pointerPosition(event, canvas);
    const previous = stroke.points[stroke.points.length - 1];
    stroke.points.push(current);
    drawStrokeSegment(canvas.getContext('2d'), stroke, previous, current, canvas.width, canvas.height);
  }

  function finishDrawingStroke(event) {
    const editor = state.editor;
    if (!editor) return;
    if (event.pointerType === 'touch') {
      editor.touchPointers.delete(event.pointerId);
      if (editor.touchPointers.size === 0) {
        const gestureMode = editor.gestureMode;
        const shouldTurnPage = editor.panGesture && gestureMode !== 'pinch' && !editor.panCanScroll && editor.viewMode !== 'continuous';
        const verticalTurn = Math.abs(editor.panTotalY) >= 65;
        const horizontalTurn = Math.abs(editor.panTotalX) >= 80;
        const direction = verticalTurn ? (editor.panTotalY < 0 ? 1 : -1) : (editor.panTotalX < 0 ? 1 : -1);
        editor.panGesture = false;
        editor.gestureMode = 'none';
        if (gestureMode === 'pinch') finishPinchZoom();
        if (shouldTurnPage && (verticalTurn || horizontalTurn)) changeEditorPage(direction);
      }
    }
    if (editor.activePointerId === event.pointerId) {
      if (event.type === 'pointerup' && editor.smartShapes && editor.activeStroke && editor.activeStroke.mode === 'pen') {
        const canvas = editor.activeCanvas;
        const recognized = recognizeSmartShape(editor.activeStroke, canvas.width, canvas.height);
        if (recognized) {
          editor.activeStroke.points = recognized.points;
          editor.activeStroke.recognizedShape = recognized.name;
          redrawEditorOverlay(editor.activePageNumber, canvas);
        }
      }
      editor.drawing = false;
      editor.activeStroke = null;
      editor.activeCanvas = null;
      editor.activePointerId = null;
    }
  }

  function touchCenter(pointerMap) {
    const points = Array.from(pointerMap.values());
    return { x: points.reduce((sum, point) => sum + point.x, 0) / points.length, y: points.reduce((sum, point) => sum + point.y, 0) / points.length };
  }

  function touchDistance(pointerMap) {
    const points = Array.from(pointerMap.values()).slice(0, 2);
    return points.length < 2 ? 0 : distance(points[0], points[1]);
  }

  async function finishPinchZoom() {
    const editor = state.editor;
    const anchor = editor.zoomAnchor ? {
      ...editor.zoomAnchor,
      clientX: editor.zoomAnchor.clientX + (editor.pinchOffset?.x || 0),
      clientY: editor.zoomAnchor.clientY + (editor.pinchOffset?.y || 0)
    } : null;
    editor.zoom = editor.previewZoom;
    $('#zoomLabel').textContent = `${Math.round(editor.zoom * 100).toLocaleString('ar-EG')}%`;
    editor.pinchOrigin = null;
    const pages = $('#editorPages');
    try {
      await renderEditorPage({ preserveScroll: true });
      const anchorPage = $(`.editor-page[data-page-number="${anchor?.pageNumber}"]`, $('#editorPages'));
      if (anchorPage) await paintEditorPage(Number(anchorPage.dataset.pageNumber), anchorPage);
      restoreZoomAnchor(anchor);
    } catch (error) {
      editorStatus(error.message || 'تعذر تحديث مستوى التكبير.', 'error');
    } finally {
      if (pages) {
        pages.style.transform = '';
        pages.style.transformOrigin = '';
      }
    }
    editor.zoomAnchor = null;
    editor.pinchOffset = null;
  }

  function captureZoomAnchor(center, pointerMap) {
    const editor = state.editor;
    const element = document.elementFromPoint(center.x, center.y);
    let pageElement = element && element.closest ? element.closest('.editor-page') : null;
    const firstTouch = Array.from(pointerMap.values())[0];
    if (!pageElement && firstTouch) pageElement = $(`.editor-page[data-page-number="${firstTouch.pageNumber}"]`);
    if (!pageElement) pageElement = $(`.editor-page[data-page-number="${editor.pageNumber}"]`);
    if (!pageElement) return { pageNumber: editor.pageNumber, x: .5, y: .5, clientX: center.x, clientY: center.y };
    const bounds = pageElement.getBoundingClientRect();
    return {
      pageNumber: Number(pageElement.dataset.pageNumber),
      x: Math.max(0, Math.min(1, (center.x - bounds.left) / bounds.width)),
      y: Math.max(0, Math.min(1, (center.y - bounds.top) / bounds.height)),
      clientX: center.x,
      clientY: center.y
    };
  }

  function restoreZoomAnchor(anchor) {
    const stage = $('#editorStage');
    if (!anchor || !stage) return;
    const page = $(`.editor-page[data-page-number="${anchor.pageNumber}"]`, $('#editorPages'));
    if (!page) return;
    const bounds = page.getBoundingClientRect();
    const dx = bounds.left + anchor.x * bounds.width - anchor.clientX;
    const dy = bounds.top + anchor.y * bounds.height - anchor.clientY;
    stage.scrollLeft = Math.max(0, stage.scrollLeft + dx);
    stage.scrollTop = Math.max(0, stage.scrollTop + dy);
  }

  function cancelActiveStroke() {
    const editor = state.editor;
    if (!editor || !editor.activeStroke) return;
    const strokes = currentStrokes(editor.activePageNumber);
    if (strokes[strokes.length - 1] === editor.activeStroke) strokes.pop();
    const overlay = $(`.ink-canvas[data-page-number="${editor.activePageNumber}"]`);
    redrawEditorOverlay(editor.activePageNumber, overlay);
    editor.drawing = false;
    editor.activeStroke = null;
    editor.activeCanvas = null;
    editor.activePointerId = null;
  }

  function handleEditorScroll() {
    if (state.editor?.viewMode === 'continuous') updateCurrentContinuousPage();
  }

  function updateCurrentContinuousPage() {
    const editor = state.editor;
    const stage = $('#editorStage');
    if (!editor || !stage || editor.viewMode !== 'continuous') return;
    const centerY = stage.getBoundingClientRect().top + stage.clientHeight / 2;
    const pages = $$('.editor-page', $('#editorPages'));
    let closest = null;
    let distance = Infinity;
    pages.forEach((page) => {
      const rect = page.getBoundingClientRect();
      const offset = Math.abs(rect.top + rect.height / 2 - centerY);
      if (offset < distance) { distance = offset; closest = page; }
    });
    if (closest) {
      editor.pageNumber = Number(closest.dataset.pageNumber);
      updateEditorNavigation();
    }
  }

  async function toggleEditorFullscreen() {
    try {
      if (document.fullscreenElement === workspace) {
        await document.exitFullscreen();
        return;
      } else if (workspace.classList.contains('editor-fullscreen')) {
        workspace.classList.remove('editor-fullscreen');
      } else if (workspace.requestFullscreen) {
        await workspace.requestFullscreen();
        syncFullscreenButton();
        return;
      } else {
        workspace.classList.add('editor-fullscreen');
      }
    } catch (error) {
      workspace.classList.toggle('editor-fullscreen', !workspace.classList.contains('editor-fullscreen'));
    }
    syncFullscreenButton();
    await new Promise((resolve) => requestAnimationFrame(resolve));
    await renderEditorPage({ preserveScroll: true });
  }

  function syncFullscreenButton() {
    const button = $('#fullscreenEditor');
    const active = document.fullscreenElement === workspace || workspace.classList.contains('editor-fullscreen');
    document.documentElement.classList.toggle('pdf-workspace-fullscreen', active);
    document.body.classList.toggle('pdf-workspace-fullscreen', active);
    if (!button) return;
    button.innerHTML = '<span>⛶</span>';
    button.title = active ? 'الخروج من ملء الشاشة' : 'ملء الشاشة';
    button.setAttribute('aria-label', active ? 'الخروج من ملء الشاشة' : 'عرض الملف بملء الشاشة');
  }

  function handleFullscreenChange() {
    syncFullscreenButton();
    if (state.editor) requestAnimationFrame(() => renderEditorPage({ preserveScroll: true }).catch((error) => editorStatus(error.message || 'تعذر تحديث عرض الملف.', 'error')));
  }

  function loadDockLayout() {
    const defaults = { floating: false, orientation: 'horizontal', edge: 'top', left: null, top: null };
    try { return Object.assign(defaults, JSON.parse(localStorage.getItem('waraaq-pdf-dock') || '{}')); }
    catch (error) { return defaults; }
  }

  function saveDockLayout() {
    try { localStorage.setItem('waraaq-pdf-dock', JSON.stringify(dockLayout)); } catch (error) { /* storage can be disabled */ }
  }

  function updateDockEdgeClass(edge) {
    ['top', 'bottom', 'left', 'right'].forEach((name) => workspace.classList.toggle(`dock-at-${name}`, name === edge));
  }

  function applyDockLayout() {
    const dock = $('.editor-dock');
    if (!dock) return;
    dock.classList.toggle('dock-vertical', dockLayout.orientation === 'vertical');
    dock.classList.toggle('dock-floating', Boolean(dockLayout.floating));
    dock.dataset.edge = dockLayout.edge || 'top';
    const orientationButton = $('#toggleDockOrientation');
    if (orientationButton) {
      orientationButton.textContent = dockLayout.orientation === 'vertical' ? '↕' : '↔';
      orientationButton.title = dockLayout.orientation === 'vertical' ? 'اجعل الشريط أفقيًا' : 'اجعل الشريط رأسيًا';
      orientationButton.setAttribute('aria-label', orientationButton.title);
    }
    if (dockLayout.floating) {
      dock.style.left = `${Number(dockLayout.left) || 8}px`;
      dock.style.top = `${Number(dockLayout.top) || 8}px`;
      updateDockEdgeClass(dockLayout.edge || 'top');
      requestAnimationFrame(() => placeDock(dockLayout.edge, dockLayout.left, dockLayout.top, false));
    } else {
      dock.style.left = '';
      dock.style.top = '';
      updateDockEdgeClass('top');
    }
  }

  function startDockDrag(event) {
    if (!state.editor || event.button !== 0) return;
    event.preventDefault();
    const dock = $('.editor-dock');
    const rect = dock.getBoundingClientRect();
    dock.classList.add('dock-floating', 'dock-dragging');
    dock.style.left = `${rect.left}px`;
    dock.style.top = `${rect.top}px`;
    updateDockEdgeClass(dock.dataset.edge || 'top');
    state.dockDrag = { pointerId: event.pointerId, offsetX: event.clientX - rect.left, offsetY: event.clientY - rect.top };
    if (event.currentTarget.setPointerCapture) event.currentTarget.setPointerCapture(event.pointerId);
  }

  function continueDockDrag(event) {
    const drag = state.dockDrag;
    if (!drag || drag.pointerId !== event.pointerId) return;
    event.preventDefault();
    const dock = $('.editor-dock');
    const rect = dock.getBoundingClientRect();
    const left = Math.max(5, Math.min(window.innerWidth - rect.width - 5, event.clientX - drag.offsetX));
    const top = Math.max(5, Math.min(window.innerHeight - rect.height - 5, event.clientY - drag.offsetY));
    dock.style.left = `${left}px`;
    dock.style.top = `${top}px`;
  }

  function finishDockDrag(event) {
    const drag = state.dockDrag;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const dock = $('.editor-dock');
    const rect = dock.getBoundingClientRect();
    const x = event.clientX || rect.left + rect.width / 2;
    const y = event.clientY || rect.top + rect.height / 2;
    dock.classList.remove('dock-dragging');
    state.dockDrag = null;
    void snapDockToNearestEdge(x, y);
  }

  async function snapDockToNearestEdge(x, y) {
    const dock = $('.editor-dock');
    if (!dock) return;
    const distances = { top: y, bottom: window.innerHeight - y, left: x, right: window.innerWidth - x };
    const edge = Object.keys(distances).sort((a, b) => distances[a] - distances[b])[0];
    const orientation = edge === 'left' || edge === 'right' ? 'vertical' : 'horizontal';
    dockLayout.floating = true;
    dockLayout.edge = edge;
    dockLayout.orientation = orientation;
    dock.classList.toggle('dock-vertical', orientation === 'vertical');
    dock.classList.add('dock-floating');
    dock.dataset.edge = edge;
    updateDockEdgeClass(edge);
    updateDockOrientationButton();
    await new Promise((resolve) => requestAnimationFrame(resolve));
    const newRect = dock.getBoundingClientRect();
    await placeDock(edge, x - newRect.width / 2, y - newRect.height / 2, true);
  }

  async function placeDock(edge, left, top, persist = true) {
    const dock = $('.editor-dock');
    if (!dock) return;
    const rect = dock.getBoundingClientRect();
    const margin = 8;
    let nextLeft = Number(left);
    let nextTop = Number(top);
    if (edge === 'left') nextLeft = margin;
    if (edge === 'right') nextLeft = window.innerWidth - rect.width - margin;
    if (edge === 'top') nextTop = margin;
    if (edge === 'bottom') nextTop = window.innerHeight - rect.height - margin;
    if (edge === 'top' || edge === 'bottom') nextLeft = Math.max(margin, Math.min(window.innerWidth - rect.width - margin, nextLeft));
    else nextTop = Math.max(margin, Math.min(window.innerHeight - rect.height - margin, nextTop));
    nextLeft = Math.max(margin, Math.min(window.innerWidth - rect.width - margin, nextLeft));
    nextTop = Math.max(margin, Math.min(window.innerHeight - rect.height - margin, nextTop));
    dock.style.left = `${nextLeft}px`;
    dock.style.top = `${nextTop}px`;
    dock.dataset.edge = edge;
    updateDockEdgeClass(edge);
    dockLayout.left = nextLeft;
    dockLayout.top = nextTop;
    if (persist) saveDockLayout();
  }

  function updateDockOrientationButton() {
    const button = $('#toggleDockOrientation');
    if (!button) return;
    button.textContent = dockLayout.orientation === 'vertical' ? '↕' : '↔';
    button.title = dockLayout.orientation === 'vertical' ? 'اجعل الشريط أفقيًا' : 'اجعل الشريط رأسيًا';
    button.setAttribute('aria-label', button.title);
  }

  async function toggleDockOrientation() {
    const dock = $('.editor-dock');
    if (!dock) return;
    const rect = dock.getBoundingClientRect();
    const centerX = rect.left + rect.width / 2;
    const centerY = rect.top + rect.height / 2;
    const orientation = dockLayout.orientation === 'vertical' ? 'horizontal' : 'vertical';
    const edge = orientation === 'vertical'
      ? (centerX < window.innerWidth / 2 ? 'left' : 'right')
      : (centerY < window.innerHeight / 2 ? 'top' : 'bottom');
    dockLayout.floating = true;
    dockLayout.orientation = orientation;
    dockLayout.edge = edge;
    dock.classList.add('dock-floating');
    dock.classList.toggle('dock-vertical', orientation === 'vertical');
    dock.dataset.edge = edge;
    updateDockEdgeClass(edge);
    updateDockOrientationButton();
    await new Promise((resolve) => requestAnimationFrame(resolve));
    await placeDock(edge, centerX - dock.getBoundingClientRect().width / 2, centerY - dock.getBoundingClientRect().height / 2);
  }

  function loadSmartShapeSetting() {
    try { return localStorage.getItem('waraaq-smart-shapes') === 'true'; }
    catch (error) { return false; }
  }

  function toggleSmartShapes() {
    state.smartShapes = !state.smartShapes;
    if (state.editor) state.editor.smartShapes = state.smartShapes;
    const button = $('#smartShapes');
    if (button) {
      button.classList.toggle('active', state.smartShapes);
      button.setAttribute('aria-pressed', String(state.smartShapes));
      button.title = state.smartShapes ? 'تصحيح الأشكال مفعّل' : 'تصحيح الأشكال تلقائيًا';
    }
    try { localStorage.setItem('waraaq-smart-shapes', String(state.smartShapes)); } catch (error) { /* storage can be disabled */ }
  }

  function recognizeSmartShape(stroke, width, height) {
    const points = stroke.points.map((point) => ({ x: point.x * width, y: point.y * height }));
    if (points.length < 4) return null;
    let pathLength = 0;
    for (let index = 1; index < points.length; index += 1) pathLength += distance(points[index - 1], points[index]);
    const endDistance = distance(points[0], points[points.length - 1]);
    const closed = endDistance < Math.max(20, pathLength * .16) && pathLength > 70;
    if (!closed && endDistance / Math.max(pathLength, 1) > .9) {
      return { name: 'line', points: [normalizedPoint(points[0], width, height), normalizedPoint(points[points.length - 1], width, height)] };
    }
    if (!closed) return null;

    const shapePoints = points.slice(0, -1);
    const bounds = getPointBounds(shapePoints);
    if (bounds.width < 18 || bounds.height < 18) return null;
    const corners = findStrokeCorners(shapePoints);
    if (corners.length === 3) {
      const triangle = corners.map((corner) => normalizedPoint(corner.point, width, height));
      triangle.push(triangle[0]);
      return { name: 'triangle', points: triangle };
    }
    if (corners.length >= 3 && corners.length <= 6) {
      const rectangle = fitRotatedRectangle(shapePoints, corners, width, height);
      if (rectangle) return rectangle;
    }

    const cx = (bounds.minX + bounds.maxX) / 2;
    const cy = (bounds.minY + bounds.maxY) / 2;
    const aspect = bounds.width / bounds.height;
    const circle = aspect > .86 && aspect < 1.16;
    const radiusX = circle ? (bounds.width + bounds.height) / 4 : bounds.width / 2;
    const radiusY = circle ? radiusX : bounds.height / 2;
    const ellipse = [];
    const segmentCount = 72;
    for (let index = 0; index <= segmentCount; index += 1) {
      const angle = index / segmentCount * Math.PI * 2;
      ellipse.push({ x: (cx + Math.cos(angle) * radiusX) / width, y: (cy + Math.sin(angle) * radiusY) / height });
    }
    return { name: circle ? 'circle' : 'ellipse', points: ellipse };
  }

  function distance(first, second) { return Math.hypot(second.x - first.x, second.y - first.y); }

  function normalizedPoint(point, width, height) { return { x: point.x / width, y: point.y / height }; }

  function getPointBounds(points) {
    const xs = points.map((point) => point.x);
    const ys = points.map((point) => point.y);
    const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
    return { minX, maxX, minY, maxY, width: maxX - minX, height: maxY - minY };
  }

  function findStrokeCorners(points) {
    const length = points.length;
    const look = Math.max(2, Math.min(9, Math.round(length * .025)));
    const sampleStep = Math.max(1, Math.floor(look / 2));
    const rawCorners = [];
    for (let index = 0; index < length; index += sampleStep) {
      const before = points[(index - look + length) % length];
      const middle = points[index];
      const after = points[(index + look) % length];
      const first = { x: middle.x - before.x, y: middle.y - before.y };
      const second = { x: after.x - middle.x, y: after.y - middle.y };
      const firstLength = Math.hypot(first.x, first.y), secondLength = Math.hypot(second.x, second.y);
      if (firstLength < 1 || secondLength < 1) continue;
      const cosine = Math.max(-1, Math.min(1, (first.x * second.x + first.y * second.y) / (firstLength * secondLength)));
      const turn = Math.acos(cosine) * 180 / Math.PI;
      if (turn > 42) rawCorners.push({ index, point: middle, turn });
    }
    const corners = [];
    const mergeGap = look * 4;
    rawCorners.forEach((candidate) => {
      const previous = corners[corners.length - 1];
      if (previous && candidate.index - previous.index < mergeGap) {
        if (candidate.turn > previous.turn) corners[corners.length - 1] = candidate;
      } else corners.push(candidate);
    });
    if (corners.length > 1 && (corners[0].index + length - corners[corners.length - 1].index) < mergeGap) {
      if (corners[0].turn >= corners[corners.length - 1].turn) corners.pop();
      else corners.shift();
    }
    return corners;
  }

  function fitRotatedRectangle(points, corners, canvasWidth, canvasHeight) {
    const center = points.reduce((sum, point) => ({ x: sum.x + point.x / points.length, y: sum.y + point.y / points.length }), { x: 0, y: 0 });
    let covarianceXX = 0, covarianceYY = 0, covarianceXY = 0;
    points.forEach((point) => {
      const dx = point.x - center.x, dy = point.y - center.y;
      covarianceXX += dx * dx; covarianceYY += dy * dy; covarianceXY += dx * dy;
    });
    const angle = .5 * Math.atan2(2 * covarianceXY, covarianceXX - covarianceYY);
    const ux = Math.cos(angle), uy = Math.sin(angle), vx = -uy, vy = ux;
    const projected = points.map((point) => {
      const dx = point.x - center.x, dy = point.y - center.y;
      return { u: dx * ux + dy * uy, v: dx * vx + dy * vy };
    });
    const minU = Math.min(...projected.map((point) => point.u)), maxU = Math.max(...projected.map((point) => point.u));
    const minV = Math.min(...projected.map((point) => point.v)), maxV = Math.max(...projected.map((point) => point.v));
    let width = maxU - minU, height = maxV - minV;
    if (Math.min(width, height) < 18) return null;
    const square = Math.max(width, height) / Math.min(width, height) < 1.24;
    if (square) width = height = (width + height) / 2;
    const middleU = (minU + maxU) / 2, middleV = (minV + maxV) / 2;
    const cornersUV = [[-1,-1],[1,-1],[1,1],[-1,1],[-1,-1]];
    const rectangle = cornersUV.map(([sx, sy]) => {
      const u = middleU + sx * width / 2, v = middleV + sy * height / 2;
      return { x: (center.x + ux * u + vx * v) / canvasWidth, y: (center.y + uy * u + vy * v) / canvasHeight };
    });
    return { name: square ? 'square' : 'rectangle', points: rectangle };
  }

  function drawStrokeSegment(context, stroke, from, to, width, height) {
    context.save();
    context.globalCompositeOperation = stroke.mode === 'eraser' ? 'destination-out' : 'source-over';
    context.globalAlpha = stroke.mode === 'highlighter' ? .29 : 1;
    context.strokeStyle = stroke.mode === 'eraser' ? '#000000' : stroke.color;
    context.fillStyle = stroke.mode === 'eraser' ? '#000000' : stroke.color;
    context.lineWidth = Math.max(1.5, stroke.size * height);
    context.lineCap = 'round';
    context.lineJoin = 'round';
    const fromX = from.x * width;
    const fromY = from.y * height;
    const toX = to.x * width;
    const toY = to.y * height;
    context.beginPath();
    if (Math.hypot(toX - fromX, toY - fromY) < .5) {
      context.arc(fromX, fromY, context.lineWidth / 2, 0, Math.PI * 2);
      context.fill();
    } else {
      context.moveTo(fromX, fromY);
      context.lineTo(toX, toY);
      context.stroke();
    }
    context.restore();
  }

  function redrawEditorOverlay(pageNumber = state.editor.pageNumber, canvas = $(`.ink-canvas[data-page-number="${pageNumber}"]`)) {
    const editor = state.editor;
    if (!editor || !canvas) return;
    const context = canvas.getContext('2d');
    context.clearRect(0, 0, canvas.width, canvas.height);
    const strokes = editor.strokes.get(pageNumber) || [];
    strokes.forEach((stroke) => {
      for (let index = 0; index < stroke.points.length; index += 1) {
        const point = stroke.points[index];
        drawStrokeSegment(context, stroke, index ? stroke.points[index - 1] : point, point, canvas.width, canvas.height);
      }
    });
  }

  function undoDrawingStroke() {
    const pageNumber = state.editor.viewMode === 'continuous' ? state.editor.pageNumber : (state.editor.activePageNumber || state.editor.pageNumber);
    const strokes = currentStrokes(pageNumber);
    if (strokes.length) { strokes.pop(); redrawEditorOverlay(pageNumber); }
  }

  function clearDrawingPage() {
    const pageNumber = state.editor.viewMode === 'continuous' ? state.editor.pageNumber : (state.editor.activePageNumber || state.editor.pageNumber);
    state.editor.strokes.set(pageNumber, []);
    redrawEditorOverlay(pageNumber);
  }

  function editorStatus(message, kind = '') {
    const element = $('#editorStatus');
    if (!element) return;
    element.className = `workspace-status visible ${kind}`;
    element.innerHTML = kind === 'working' ? `<span class="spinner"></span>${escapeHtml(message)}` : escapeHtml(message);
  }

  async function saveDrawingEdits() {
    const editor = state.editor;
    const button = $('#saveDrawing');
    if (!editor || !button) return;
    button.disabled = true;
    button.innerHTML = '<span class="spinner"></span> جاري حفظ التعديلات';
    editorStatus('جاري إضافة العلامات إلى الملف…', 'working');
    try {
      const lib = requirePdfLib();
      const output = await lib.PDFDocument.load(new Uint8Array(editor.sourceBytes.slice(0)), { updateMetadata: false });
      for (let pageNumber = 1; pageNumber <= editor.pageCount; pageNumber += 1) {
        const strokes = editor.strokes.get(pageNumber) || [];
        if (!strokes.length) continue;
        editorStatus(`جاري حفظ علامات الصفحة ${pageNumber} من ${editor.pageCount}…`, 'working');
        const renderedPage = await editor.jsDocument.getPage(pageNumber);
        const unitViewport = renderedPage.getViewport({ scale: 1 });
        const page = output.getPage(pageNumber - 1);
        const physicalWidth = page.getWidth();
        const physicalHeight = page.getHeight();
        const scale = Math.min(4, 3200 / Math.max(unitViewport.width, unitViewport.height));
        const displayCanvas = document.createElement('canvas');
        displayCanvas.width = Math.ceil(unitViewport.width * scale);
        displayCanvas.height = Math.ceil(unitViewport.height * scale);
        const displayContext = displayCanvas.getContext('2d');
        strokes.forEach((stroke) => {
          for (let index = 0; index < stroke.points.length; index += 1) {
            const point = stroke.points[index];
            drawStrokeSegment(displayContext, stroke, index ? stroke.points[index - 1] : point, point, displayCanvas.width, displayCanvas.height);
          }
        });
        const rawCanvas = document.createElement('canvas');
        rawCanvas.width = Math.ceil(physicalWidth * scale);
        rawCanvas.height = Math.ceil(physicalHeight * scale);
        const rawContext = rawCanvas.getContext('2d');
        rawContext.translate(rawCanvas.width / 2, rawCanvas.height / 2);
        rawContext.rotate(-(renderedPage.rotate || 0) * Math.PI / 180);
        rawContext.drawImage(displayCanvas, -displayCanvas.width / 2, -displayCanvas.height / 2, displayCanvas.width, displayCanvas.height);
        const png = await new Promise((resolve) => rawCanvas.toBlob(resolve, 'image/png'));
        if (!png) throw new Error(`تعذر حفظ علامات الصفحة ${pageNumber}.`);
        const image = await output.embedPng(new Uint8Array(await png.arrayBuffer()));
        page.drawImage(image, { x: 0, y: 0, width: physicalWidth, height: physicalHeight });
        displayCanvas.width = displayCanvas.height = 0;
        rawCanvas.width = rawCanvas.height = 0;
      }
      const outputBytes = await output.save({ useObjectStreams: true });
      const fileName = `${extensionless(editor.file.name)}-annotated.pdf`;
      saveDownload(new Blob([outputBytes], { type: 'application/pdf' }), fileName);
      editorStatus('تم حفظ الرسم داخل نسخة PDF وبدأ التنزيل.', 'success');
      showToast('ملفك المعدّل جاهز للتحميل.');
    } catch (error) {
      console.error(error);
      editorStatus(error && error.message ? error.message : 'تعذر حفظ التعديلات.', 'error');
    } finally {
      if ($('#saveDrawing')) {
        button.disabled = false;
        button.innerHTML = 'حفظ وتنزيل PDF <span>↓</span>';
      }
    }
  }

  async function performAction() {
    const runButton = $('#runTool');
    runButton.disabled = true;
    runButton.innerHTML = '<span class="spinner"></span> جاري التجهيز';
    status('جاري معالجة الملف على جهازك…', 'working');
    try {
      const outputs = await processSelectedTool();
      status(outputs.message || 'تم تجهيز الملف بنجاح، وبدأ التنزيل.', 'success');
      outputs.files.forEach((item) => saveDownload(item.blob, item.name));
      if (outputs.toast) showToast(outputs.toast);
    } catch (error) {
      console.error(error);
      status(error && error.message ? error.message : 'حدثت مشكلة أثناء معالجة الملف.', 'error');
    } finally {
      if ($('#runTool')) {
        runButton.disabled = false;
        runButton.innerHTML = `${toolInfo[state.tool].button}<span>←</span>`;
      }
    }
  }

  async function processSelectedTool() {
    const lib = requirePdfLib();
    const id = state.tool;
    const file = state.files[0];
    const base = extensionless(file.name);
    if (id === 'merge') {
      const merged = await lib.PDFDocument.create();
      for (const sourceFile of state.files) {
        const source = await readPdf(sourceFile);
        const pages = await merged.copyPages(source, source.getPageIndices());
        pages.forEach((page) => merged.addPage(page));
      }
      return { files: [{ name: 'merged.pdf', blob: new Blob([await merged.save()], { type: 'application/pdf' }) }] };
    }
    if (id === 'images') return makePdfFromImages();
    if (id === 'text') return extractText(file, base);
    if (id === 'pdfImages') return convertPdfToImages(file, base);
    if (id === 'compress') return compressPdf(file, base);

    const pdf = await readPdf(file);
    const pageCount = pdf.getPageCount();
    if (id === 'split') {
      const selected = parsePages($('#pageRange').value, pageCount);
      const output = await lib.PDFDocument.create();
      (await output.copyPages(pdf, selected)).forEach((page) => output.addPage(page));
      return { files: [{ name: `${base}-pages.pdf`, blob: new Blob([await output.save()], { type: 'application/pdf' }) }] };
    }
    if (id === 'delete') {
      const selected = parsePages($('#pageRange').value, pageCount);
      if (selected.length >= pageCount) throw new Error('لا يمكن حذف كل الصفحات؛ يجب أن يبقى في الملف صفحة واحدة على الأقل.');
      selected.sort((a, b) => b - a).forEach((index) => pdf.removePage(index));
    }
    if (id === 'rotate') {
      const angle = Number($('#rotation').value);
      pdf.getPages().forEach((page) => page.setRotation(lib.degrees((page.getRotation().angle + angle) % 360)));
    }
    if (id === 'reorder') {
      const requested = parsePages($('#pageRange').value, pageCount);
      const order = requested.concat(pdf.getPageIndices().filter((index) => !requested.includes(index)));
      const reordered = await lib.PDFDocument.create();
      (await reordered.copyPages(pdf, order)).forEach((page) => reordered.addPage(page));
      return { files: [{ name: `${base}-reordered.pdf`, blob: new Blob([await reordered.save()], { type: 'application/pdf' }) }] };
    }
    if (id === 'sign') {
      const pageNumber = Math.max(1, Number($('#signPage').value || 1));
      if (pageNumber > pageCount) throw new Error(`الملف يحتوي على ${pageCount} صفحات فقط.`);
      const image = await pdf.embedPng(signatureCanvas.toDataURL('image/png'));
      const page = pdf.getPage(pageNumber - 1);
      const width = Math.min(180, page.getWidth() * .3);
      const height = width * image.height / image.width;
      page.drawImage(image, { x: page.getWidth() - width - 38, y: 34, width, height });
    }
    if (id === 'watermark') {
      const text = $('#watermarkText').value.trim();
      if (!text) throw new Error('اكتب نص العلامة المائية.');
      await addWatermark(pdf, text, $('#watermarkColor').value, Number($('#watermarkOpacity').value));
    }
    if (id === 'pageNumbers') {
      const font = await pdf.embedFont(lib.StandardFonts.Helvetica);
      const start = Math.max(1, Number($('#startingNumber').value || 1));
      pdf.getPages().forEach((page, index) => {
        const label = String(start + index);
        const size = 10;
        const textWidth = font.widthOfTextAtSize(label, size);
        page.drawText(label, { x: (page.getWidth() - textWidth) / 2, y: 18, size, font, color: lib.rgb(.38, .42, .49) });
      });
    }
    const suffix = { delete: 'edited', rotate: 'rotated', sign: 'signed', watermark: 'watermarked', pageNumbers: 'numbered' }[id] || 'edited';
    return { files: [{ name: `${base}-${suffix}.pdf`, blob: new Blob([await pdf.save()], { type: 'application/pdf' }) }] };
  }

  async function addWatermark(pdf, text, colorHex, opacity) {
    const [red, green, blue] = colorHex.match(/[0-9a-f]{2}/gi).map((part) => parseInt(part, 16) / 255);
    for (const page of pdf.getPages()) {
      const width = page.getWidth();
      const height = page.getHeight();
      const ratio = Math.min(2, 1400 / Math.max(width, height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.ceil(width * ratio);
      canvas.height = Math.ceil(height * ratio);
      const context = canvas.getContext('2d');
      context.translate(canvas.width / 2, canvas.height / 2);
      context.rotate(-Math.PI / 5);
      context.direction = 'rtl';
      context.textAlign = 'center';
      context.textBaseline = 'middle';
      context.font = `700 ${Math.max(24, canvas.width * .075)}px "IBM Plex Sans Arabic", Arial, sans-serif`;
      context.fillStyle = `rgba(${Math.round(red * 255)}, ${Math.round(green * 255)}, ${Math.round(blue * 255)}, ${opacity})`;
      context.fillText(text, 0, 0, canvas.width * .88);
      const image = await pdf.embedPng(canvas.toDataURL('image/png'));
      page.drawImage(image, { x: 0, y: 0, width, height });
    }
  }

  async function makePdfFromImages() {
    const lib = requirePdfLib();
    const output = await lib.PDFDocument.create();
    for (const file of state.files) {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const image = file.type === 'image/png' ? await output.embedPng(bytes) : await output.embedJpg(bytes);
      const scale = Math.min(1, 2400 / Math.max(image.width, image.height));
      const width = image.width * scale;
      const height = image.height * scale;
      const page = output.addPage([width, height]);
      page.drawImage(image, { x: 0, y: 0, width, height });
    }
    return { files: [{ name: 'images-to-pdf.pdf', blob: new Blob([await output.save()], { type: 'application/pdf' }) }] };
  }

  async function getPdfJsDocument(file) {
    const engine = requirePdfJs();
    return engine.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
  }

  async function extractText(file, base) {
    const pdf = await getPdfJsDocument(file);
    const chunks = [];
    for (let number = 1; number <= pdf.numPages; number += 1) {
      const page = await pdf.getPage(number);
      const content = await page.getTextContent();
      let line = '';
      for (const item of content.items) {
        if (!item.str) continue;
        line += item.str;
        line += item.hasEOL ? '\n' : ' ';
      }
      chunks.push(`--- الصفحة ${number} ---\n${line.trim()}`);
    }
    return { files: [{ name: `${base}.txt`, blob: new Blob([chunks.join('\n\n')], { type: 'text/plain;charset=utf-8' }) }] };
  }

  async function convertPdfToImages(file, base) {
    const Zip = window.JSZip;
    if (!Zip) throw new Error('تعذر تحميل أداة تجميع الصور. حدّث الصفحة وحاول مرة أخرى.');
    const pdf = await getPdfJsDocument(file);
    const range = $('#pageRange').value;
    const pages = parsePages(range, pdf.numPages, true);
    const zip = new Zip();
    for (let index = 0; index < pages.length; index += 1) {
      status(`جاري تحويل الصفحة ${index + 1} من ${pages.length}…`, 'working');
      const page = await pdf.getPage(pages[index] + 1);
      const viewport = page.getViewport({ scale: 1.7 });
      const scale = Math.min(1, 2000 / Math.max(viewport.width, viewport.height));
      const finalViewport = page.getViewport({ scale: 1.7 * scale });
      const canvas = document.createElement('canvas');
      canvas.width = Math.ceil(finalViewport.width);
      canvas.height = Math.ceil(finalViewport.height);
      await page.render({ canvasContext: canvas.getContext('2d'), viewport: finalViewport }).promise;
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
      if (!blob) throw new Error('تعذر إنشاء صورة لإحدى الصفحات.');
      const pageLabel = String(pages[index] + 1).padStart(3, '0');
      zip.file(`page-${pageLabel}.png`, blob);
      canvas.width = 0;
      canvas.height = 0;
    }
    const blob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
    return { files: [{ name: `${base}-images.zip`, blob }], message: 'تم تجهيز الصور في ملف ZIP وبدأ التنزيل.' };
  }

  async function compressPdf(file, base) {
    const lib = requirePdfLib();
    const source = await getPdfJsDocument(file);
    const output = await lib.PDFDocument.create();
    const quality = Number($('#quality').value);
    const maxSide = quality < .6 ? 1250 : quality < .8 ? 1750 : 2200;
    for (let number = 1; number <= source.numPages; number += 1) {
      status(`جاري ضغط الصفحة ${number} من ${source.numPages}…`, 'working');
      const page = await source.getPage(number);
      const sourceViewport = page.getViewport({ scale: 1 });
      const scale = Math.min(quality < .6 ? 1.15 : quality < .8 ? 1.5 : 1.9, maxSide / Math.max(sourceViewport.width, sourceViewport.height));
      const viewport = page.getViewport({ scale });
      const canvas = document.createElement('canvas');
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      await page.render({ canvasContext: canvas.getContext('2d'), viewport }).promise;
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
      if (!blob) throw new Error('تعذر ضغط إحدى الصفحات.');
      const image = await output.embedJpg(new Uint8Array(await blob.arrayBuffer()));
      const outputPage = output.addPage([sourceViewport.width, sourceViewport.height]);
      outputPage.drawImage(image, { x: 0, y: 0, width: sourceViewport.width, height: sourceViewport.height });
      canvas.width = 0;
      canvas.height = 0;
    }
    const bytes = await output.save({ useObjectStreams: true });
    return { files: [{ name: `${base}-compressed.pdf`, blob: new Blob([bytes], { type: 'application/pdf' }) }], message: 'تم ضغط الملف وبدأ التنزيل. راجع حجم النسخة الجديدة قبل حذف الأصل.' };
  }

  function openSignature() {
    signatureModal.hidden = false;
    state.drawing = false;
    state.hasInk = false;
    signatureContext.clearRect(0, 0, signatureCanvas.width, signatureCanvas.height);
    signatureContext.lineWidth = 4;
    signatureContext.lineCap = 'round';
    signatureContext.lineJoin = 'round';
    signatureContext.strokeStyle = '#243852';
    $('#signPage').focus();
  }

  function canvasPoint(event) {
    const bounds = signatureCanvas.getBoundingClientRect();
    return { x: (event.clientX - bounds.left) * signatureCanvas.width / bounds.width, y: (event.clientY - bounds.top) * signatureCanvas.height / bounds.height };
  }

  signatureCanvas.addEventListener('pointerdown', (event) => {
    event.preventDefault();
    signatureCanvas.setPointerCapture(event.pointerId);
    const point = canvasPoint(event);
    signatureContext.beginPath();
    signatureContext.moveTo(point.x, point.y);
    state.drawing = true;
    state.hasInk = true;
  });
  signatureCanvas.addEventListener('pointermove', (event) => {
    if (!state.drawing) return;
    const point = canvasPoint(event);
    signatureContext.lineTo(point.x, point.y);
    signatureContext.stroke();
  });
  ['pointerup', 'pointercancel', 'lostpointercapture'].forEach((name) => signatureCanvas.addEventListener(name, () => { state.drawing = false; }));
  $('#clearSignature').addEventListener('click', () => { signatureContext.clearRect(0, 0, signatureCanvas.width, signatureCanvas.height); state.hasInk = false; });
  $('#applySignature').addEventListener('click', async () => {
    if (!state.hasInk) { showToast('ارسم التوقيع قبل إضافته.'); return; }
    signatureModal.hidden = true;
    state.signatureReady = true;
    await performAction();
  });
  $('.modal-close').addEventListener('click', () => { signatureModal.hidden = true; });
  signatureModal.addEventListener('click', (event) => { if (event.target === signatureModal) signatureModal.hidden = true; });
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    signatureModal.hidden = true;
    if (workspace.classList.contains('editor-fullscreen')) {
      workspace.classList.remove('editor-fullscreen');
      syncFullscreenButton();
      renderEditorPage({ preserveScroll: true });
    }
  });

  $$('.tool-card, .quick-tool').forEach((card) => card.addEventListener('click', () => openTool(card.dataset.tool)));
  $$('.category-tab').forEach((tab) => tab.addEventListener('click', () => {
    state.category = tab.dataset.category;
    $$('.category-tab').forEach((item) => { const active = item === tab; item.classList.toggle('active', active); item.setAttribute('aria-selected', String(active)); });
    filterTools();
  }));
  searchInput.addEventListener('input', filterTools);
  function filterTools() {
    const query = searchInput.value.trim().toLocaleLowerCase('ar');
    let visible = 0;
    $$('.tool-card').forEach((card) => {
      const categoryMatch = state.category === 'all' || card.dataset.category === state.category;
      const text = `${card.textContent} ${card.dataset.search}`.toLocaleLowerCase('ar');
      const searchMatch = !query || text.includes(query);
      card.hidden = !(categoryMatch && searchMatch);
      if (!card.hidden) visible += 1;
    });
    emptySearch.hidden = visible > 0;
  }

  const menuToggle = $('.menu-toggle');
  menuToggle.addEventListener('click', () => {
    const open = $('.main-nav').classList.toggle('open');
    menuToggle.setAttribute('aria-expanded', String(open));
  });
  $$('.main-nav a').forEach((link) => link.addEventListener('click', () => { $('.main-nav').classList.remove('open'); menuToggle.setAttribute('aria-expanded', 'false'); }));

  document.addEventListener('fullscreenchange', handleFullscreenChange);
  let editorResizeTimer;
  window.addEventListener('resize', () => {
    if (!state.editor) return;
    window.clearTimeout(editorResizeTimer);
    editorResizeTimer = window.setTimeout(() => {
      const editor = state.editor;
      const stage = $('#editorStage');
      if (!editor || !stage) return;
      const widthChanged = Math.abs(stage.clientWidth - (editor.lastStageWidth || 0)) > 2;
      const heightChanged = Math.abs(stage.clientHeight - (editor.lastStageHeight || 0)) > 2;
      if (!widthChanged && !heightChanged) return;
      if (dockLayout.floating) void placeDock(dockLayout.edge, dockLayout.left, dockLayout.top, false);
      renderEditorPage({ preserveScroll: true }).catch((error) => editorStatus(error.message || 'تعذر تحديث عرض الملف.', 'error'));
    }, 160);
  });

  const themeToggle = $('.theme-toggle');
  function applyTheme(theme, persist = false) {
    const dark = theme === 'dark';
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    themeToggle.querySelector('.theme-glyph').textContent = dark ? '☀' : '☾';
    themeToggle.setAttribute('aria-label', dark ? 'التبديل إلى الوضع الفاتح' : 'التبديل إلى الوضع الداكن');
    document.querySelector('meta[name="theme-color"]').content = dark ? '#101827' : '#f7f8fa';
    if (persist) {
      try { localStorage.setItem('waraaq-theme', dark ? 'dark' : 'light'); } catch (error) { /* storage can be disabled */ }
    }
  }
  let initialTheme = 'light';
  try { initialTheme = localStorage.getItem('waraaq-theme') || 'light'; } catch (error) { /* storage can be disabled */ }
  applyTheme(initialTheme);
  themeToggle.addEventListener('click', () => applyTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark', true));

  const installButton = $('#installAppButton');
  let pendingInstallPrompt = null;
  const isStandalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
  if (isStandalone) installButton.hidden = true;
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    pendingInstallPrompt = event;
  });
  window.addEventListener('appinstalled', () => {
    pendingInstallPrompt = null;
    installButton.hidden = true;
    showToast('تم تثبيت ورّاق كتطبيق مستقل.');
  });
  installButton.addEventListener('click', async () => {
    if (!pendingInstallPrompt) {
      const isSafari = /Safari/.test(navigator.userAgent) && !/Chrome|Chromium|CriOS|Edg/.test(navigator.userAgent);
      showToast(isSafari ? 'على Mac اختر ملف ← إضافة إلى Dock، وعلى iPhone/iPad اختر مشاركة ← إضافة إلى الشاشة الرئيسية.' : 'افتح قائمة المتصفح واختر تثبيت التطبيق أو إضافته إلى الشاشة الرئيسية.');
      return;
    }
    pendingInstallPrompt.prompt();
    await pendingInstallPrompt.userChoice;
    pendingInstallPrompt = null;
  });

  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./service-worker.js?v=3', { scope: './' }).catch(() => {
        // The editor still runs online when the browser blocks offline storage.
      });
    }, { once: true });
  }
})();