const PDFJS_VERSION = '6.5.438';
const PDFJS_ROOT = `https://cdn.jsdelivr.net/npm/pdfjs-dist@${PDFJS_VERSION}/`;
const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

const state = {
  pdfjs: null,
  pdfjsPromise: null,
  pdfLibPromise: null,
  pdfDoc: null,
  pdfBytes: null,
  currentFile: null,
  currentName: '',
  page: 1,
  pageCount: 0,
  zoom: 1,
  autoFit: true,
  rotation: 0,
  currentViewport: null,
  pageOrigin: [0, 0],
  annotations: new Map(),
  activeTool: null,
  activeStroke: null,
  pendingTextPoint: null,
  pendingTextPage: null,
  colors: { draw: '#3564d8', highlight: '#ffdb55' },
  shapeAssist: true,
  touchZoom: null,
  wheelZoom: null,
  zoomTimer: null,
  renderTask: null,
  renderId: 0,
  pageRenderTasks: new Map(),
  pageRenderIds: new Map(),
  pageRenderParams: new Map(),
  renderedPages: new Map(),
  pageRenderInfo: new Map(),
  pageSlots: new Map(),
  pageObserver: null,
  scrollFrame: 0,
  documentId: 0,
  textCache: new Map(),
  searchMatches: [],
  searchIndex: -1,
  recent: [],
  toastTimer: null,
  signatureHasInk: false,
  drawing: false,
};

const views = {
  home: $('#dashboard-view'),
  reader: $('#reader-view'),
  tools: $('#tools-view'),
  recent: $('#recent-view'),
};

function loadPdfJs() {
  if (state.pdfjs) return Promise.resolve(state.pdfjs);
  if (state.pdfjsPromise) return state.pdfjsPromise;
  state.pdfjsPromise = import(`${PDFJS_ROOT}build/pdf.mjs`).then((pdfjs) => {
    pdfjs.GlobalWorkerOptions.workerSrc = `${PDFJS_ROOT}build/pdf.worker.mjs`;
    state.pdfjs = pdfjs;
    return pdfjs;
  }).catch((error) => {
    state.pdfjsPromise = null;
    throw error;
  });
  return state.pdfjsPromise;
}

function loadPdfLib() {
  if (window.PDFLib) return Promise.resolve(window.PDFLib);
  if (state.pdfLibPromise) return state.pdfLibPromise;
  state.pdfLibPromise = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://cdn.jsdelivr.net/npm/pdf-lib@1.17.1/dist/pdf-lib.min.js';
    script.async = true;
    script.onload = () => window.PDFLib ? resolve(window.PDFLib) : reject(new Error('تعذّر تحميل أدوات إنشاء PDF.'));
    script.onerror = () => reject(new Error('تعذّر تحميل أدوات إنشاء PDF. تحقق من اتصال الإنترنت وحاول مجددًا.'));
    document.head.append(script);
  }).catch((error) => {
    state.pdfLibPromise = null;
    throw error;
  });
  return state.pdfLibPromise;
}

function showToast(message, duration = 2800) {
  const toast = $('#toast');
  toast.textContent = message;
  toast.classList.add('is-visible');
  window.clearTimeout(state.toastTimer);
  state.toastTimer = window.setTimeout(() => toast.classList.remove('is-visible'), duration);
}

function setStageStatus(message, duration = 0) {
  const status = $('#stage-status');
  if (!message) {
    status.hidden = true;
    return;
  }
  status.textContent = message;
  status.hidden = false;
  if (duration) window.setTimeout(() => { if (status.textContent === message) status.hidden = true; }, duration);
}

function setView(name) {
  const target = name === 'reader' ? 'reader' : (views[name] ? name : 'home');
  for (const [key, view] of Object.entries(views)) view.hidden = key !== target;
  const labels = { home: 'الرئيسية', reader: 'قارئ PDF', tools: 'أدوات PDF', recent: 'الملفات الأخيرة' };
  $('#breadcrumb-current').textContent = labels[target];
  $$('[data-view]').forEach((button) => {
    const selected = button.dataset.view === target;
    button.classList.toggle('is-active', selected);
    if (button.classList.contains('nav-item')) button.setAttribute('aria-current', selected ? 'page' : 'false');
  });
  if (target === 'recent') renderRecent();
  if (target === 'reader' && state.pdfDoc) requestAnimationFrame(() => renderCurrentPage());
}

function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return 'حجم غير معروف';
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} كيلوبايت`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} ميجابايت`;
}

function formatDate(timestamp) {
  return new Intl.DateTimeFormat('ar-EG', { hour: 'numeric', minute: '2-digit' }).format(new Date(timestamp));
}

function addRecent(file) {
  const key = `${file.name}-${file.size}-${file.lastModified || 0}`;
  state.recent = state.recent.filter((entry) => entry.key !== key);
  state.recent.unshift({ key, file, name: file.name, size: file.size, openedAt: Date.now() });
  state.recent = state.recent.slice(0, 8);
  renderRecent();
}

function createRecentCard(entry) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'recent-file';
  button.title = `افتح ${entry.name}`;
  button.addEventListener('click', () => openFile(entry.file));
  const icon = document.createElement('span');
  icon.className = 'recent-file-icon';
  icon.textContent = 'PDF';
  const text = document.createElement('span');
  text.className = 'recent-file-copy';
  const name = document.createElement('strong');
  name.textContent = entry.name;
  const detail = document.createElement('small');
  detail.textContent = `${formatBytes(entry.size)} · ${formatDate(entry.openedAt)}`;
  text.append(name, detail);
  button.append(icon, text);
  return button;
}

function renderRecent() {
  const empty = (message) => {
    const node = document.createElement('div');
    node.className = 'recent-empty';
    const icon = document.createElement('span');
    icon.className = 'empty-file';
    icon.textContent = 'PDF';
    const text = document.createElement('span');
    const strong = document.createElement('strong');
    strong.textContent = 'لا توجد ملفات بعد';
    const small = document.createElement('small');
    small.textContent = message;
    text.append(strong, small);
    node.append(icon, text);
    return node;
  };
  for (const selector of ['#recent-list', '#recent-list-full']) {
    const container = $(selector);
    if (!container) continue;
    container.replaceChildren();
    if (!state.recent.length) {
      container.append(empty(selector === '#recent-list' ? 'افتح ملفًا لتجده هنا أثناء هذه الجلسة.' : 'افتح ملف PDF لتبدأ القراءة.'));
    } else {
      const entries = selector === '#recent-list' ? state.recent.slice(0, 4) : state.recent;
      entries.forEach((entry) => container.append(createRecentCard(entry)));
    }
  }
}

function toUint8(data) {
  if (data instanceof Uint8Array) return new Uint8Array(data);
  if (data instanceof ArrayBuffer) return new Uint8Array(data.slice(0));
  return new Uint8Array(data);
}

async function openFile(file, options = {}) {
  if (!file) return;
  if (!(file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf'))) {
    showToast('اختر ملفًا بصيغة PDF.');
    return;
  }
  try {
    showToast('جارٍ فتح الملف…', 5000);
    const bytes = new Uint8Array(await file.arrayBuffer());
    await loadDocument(bytes, file.name, { file, startPage: 1, remember: true, ...options });
  } catch (error) {
    console.error(error);
    showToast(describePdfError(error));
  }
}

function describePdfError(error) {
  const text = String(error?.message || error || '');
  if (window.location.protocol === 'file:') {
    return 'قارئ PDF يحتاج إلى خادم محلي. شغّل الأمر الموجود في README.md ثم افتح localhost.';
  }
  if (/origin null|file:\/\/|dynamically imported module|module script|cors|worker.*file/i.test(text)) {
    return 'افتح الموقع عبر خادم محلي كما هو موضح في README.md؛ فتح index.html مباشرة يمنع قارئ PDF من العمل.';
  }
  if (/password|encrypted/i.test(text)) return 'تعذّر فتح الملف. قد يكون تالفًا أو محميًا بكلمة مرور.';
  if (/worker|fetch|import|network|load/i.test(text)) return 'لم يتم تحميل قارئ PDF. تحقق من اتصال الإنترنت وأعد المحاولة.';
  return 'تعذّر فتح الملف. تأكد من أنه ملف PDF صالح.';
}

async function loadDocument(bytes, name, options = {}) {
  const pdfjs = await loadPdfJs();
  const documentId = ++state.documentId;
  const normalizedBytes = toUint8(bytes);
  if (state.renderTask) {
    try { state.renderTask.cancel(); } catch { /* Render may already be complete. */ }
    state.renderTask = null;
  }
  if (state.pageObserver) {
    state.pageObserver.disconnect();
    state.pageObserver = null;
  }
  for (const task of state.pageRenderTasks.values()) {
    try { task.cancel(); } catch { /* A page render may already be complete. */ }
  }
  state.pageRenderTasks.clear();
  state.pageRenderIds.clear();
  state.pageRenderParams.clear();
  state.renderedPages.clear();
  state.pageRenderInfo.clear();
  state.renderId += 1;
  if (state.pdfDoc) {
    try { await state.pdfDoc.destroy(); } catch { /* Previous reader may already be closed. */ }
  }
  state.pdfDoc = null;
  state.pdfBytes = normalizedBytes;
  state.currentName = name || 'ملف PDF.pdf';
  state.currentFile = options.file || new File([normalizedBytes], state.currentName, { type: 'application/pdf' });
  state.page = Math.max(1, Number(options.startPage) || 1);
  state.rotation = 0;
  state.currentViewport = null;
  state.annotations.clear();
  state.activeTool = null;
  state.activeStroke = null;
  state.zoom = 1;
  state.autoFit = true;
  state.textCache.clear();
  state.searchMatches = [];
  state.searchIndex = -1;
  $('#search-input').value = '';
  $('#search-status').textContent = '';
  $('#search-bar').hidden = true;
  updateAnnotationControls();
  setView('reader');
  $('#document-name').textContent = state.currentName;
  $('#document-name').title = state.currentName;
  $('#document-size').textContent = formatBytes(normalizedBytes.byteLength);

  const loadingTask = pdfjs.getDocument({
    data: normalizedBytes,
    cMapUrl: `${PDFJS_ROOT}cmaps/`,
    cMapPacked: true,
    standardFontDataUrl: `${PDFJS_ROOT}standard_fonts/`,
  });
  loadingTask.onPassword = (updatePassword) => {
    const password = window.prompt('هذا الملف محمي. أدخل كلمة المرور لفتحه:');
    if (password === null) {
      loadingTask.destroy();
      return;
    }
    updatePassword(password);
  };
  const documentProxy = await loadingTask.promise;
  if (documentId !== state.documentId) {
    await documentProxy.destroy();
    return;
  }
  state.pdfDoc = documentProxy;
  state.pageCount = documentProxy.numPages;
  state.page = Math.min(state.page, state.pageCount);
  $('#page-total').textContent = state.pageCount.toLocaleString('ar-EG');
  $('#page-number').max = String(state.pageCount);
  $('#page-number').value = String(state.page);
  updatePageLabels();
  if (options.remember !== false && state.currentFile) addRecent(state.currentFile);
  await buildPageSlots();
  if (state.page > 1) state.pageSlots.get(state.page)?.scrollIntoView({ block: 'start', inline: 'nearest', behavior: 'auto' });
  observePageSlots();
  await renderCurrentPage();
  showToast('تم فتح الملف.');
}

function updatePageLabels() {
  const arPage = state.page.toLocaleString('ar-EG');
  $('#mini-page-number').textContent = arPage;
  $('#rail-page-count').textContent = `صفحة ${arPage}`;
  $('#page-number').value = String(state.page);
  $('#page-number').setAttribute('aria-label', `الصفحة ${state.page} من ${state.pageCount}`);
}

function computeFitScale(viewport) {
  const stage = $('#document-stage');
  const width = Math.max(250, stage.clientWidth - 48);
  const height = Math.max(260, stage.clientHeight - 77);
  return Math.min(width / viewport.width, height / viewport.height, 1.35, 1);
}

function sizePageSlot(slot, width, height) {
  const body = slot.querySelector('.page-slot-body');
  slot.dataset.viewportWidth = String(width);
  slot.dataset.viewportHeight = String(height);
  slot.style.width = `${Math.ceil(width)}px`;
  slot.style.height = `${Math.ceil(height) + 23}px`;
  body.style.width = `${Math.ceil(width)}px`;
  body.style.height = `${Math.ceil(height)}px`;
}

function showPagePlaceholder(slot, pageNumber) {
  const body = slot.querySelector('.page-slot-body');
  const placeholder = document.createElement('div');
  placeholder.className = 'pdf-page-placeholder';
  placeholder.textContent = `تجهيز الصفحة ${pageNumber.toLocaleString('ar-EG')}…`;
  body.replaceChildren(placeholder);
}

async function buildPageSlots() {
  if (!state.pdfDoc) return;
  const firstPage = await state.pdfDoc.getPage(1);
  const baseViewport = firstPage.getViewport({ scale: 1, rotation: state.rotation });
  if (state.autoFit) state.zoom = computeFitScale(baseViewport);
  const fittedViewport = firstPage.getViewport({ scale: state.zoom, rotation: state.rotation });
  const fragment = document.createDocumentFragment();
  state.pageSlots.clear();
  for (let pageNumber = 1; pageNumber <= state.pageCount; pageNumber += 1) {
    const slot = document.createElement('section');
    slot.className = 'pdf-page-slot';
    slot.dataset.page = String(pageNumber);
    slot.setAttribute('aria-label', `صفحة ${pageNumber.toLocaleString('ar-EG')}`);
    const body = document.createElement('div');
    body.className = 'page-slot-body';
    const label = document.createElement('span');
    label.className = 'page-slot-label';
    label.textContent = `صفحة ${pageNumber.toLocaleString('ar-EG')}`;
    slot.append(body, label);
    sizePageSlot(slot, fittedViewport.width, fittedViewport.height);
    showPagePlaceholder(slot, pageNumber);
    state.pageSlots.set(pageNumber, slot);
    fragment.append(slot);
  }
  $('#document-paper').replaceChildren(fragment);
  $('#document-paper').classList.add('page-stack');
  $('#document-stage').scrollTo({ top: 0, left: 0, behavior: 'auto' });
  $('#zoom-value').textContent = `${Math.round(state.zoom * 100)}%`;
}

function observePageSlots() {
  if (state.pageObserver) state.pageObserver.disconnect();
  if (!('IntersectionObserver' in window)) {
    for (let page = 1; page <= Math.min(state.pageCount, 4); page += 1) renderPage(page);
    return;
  }
  state.pageObserver = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      const pageNumber = Number(entry.target.dataset.page);
      if (entry.isIntersecting) renderPage(pageNumber);
      else if (Math.abs(pageNumber - state.page) > 4) releasePage(pageNumber);
    }
    scheduleCurrentPageUpdate();
  }, { root: $('#document-stage'), rootMargin: '1050px 0px', threshold: 0.01 });
  state.pageSlots.forEach((slot) => state.pageObserver.observe(slot));
}

function scheduleCurrentPageUpdate() {
  if (state.scrollFrame) return;
  state.scrollFrame = requestAnimationFrame(() => {
    state.scrollFrame = 0;
    updateCurrentPageFromScroll();
  });
}

function updateCurrentPageFromScroll() {
  if (!state.pageSlots.size) return;
  const stageRect = $('#document-stage').getBoundingClientRect();
  const center = stageRect.top + (Math.min(stageRect.height, window.innerHeight) * 0.42);
  let closestPage = state.page;
  let closestDistance = Number.POSITIVE_INFINITY;
  state.pageSlots.forEach((slot, pageNumber) => {
    const rect = slot.getBoundingClientRect();
    const distance = center < rect.top ? rect.top - center : (center > rect.bottom ? center - rect.bottom : 0);
    if (distance < closestDistance) {
      closestDistance = distance;
      closestPage = pageNumber;
    }
  });
  if (closestPage !== state.page) {
    state.page = closestPage;
    updatePageLabels();
  }
}

function releasePage(pageNumber) {
  if (Math.abs(pageNumber - state.page) <= 4) return;
  const task = state.pageRenderTasks.get(pageNumber);
  if (task) {
    try { task.cancel(); } catch { /* Render may already be complete. */ }
  }
  state.pageRenderTasks.delete(pageNumber);
  state.pageRenderParams.delete(pageNumber);
  state.pageRenderInfo.delete(pageNumber);
  if (!state.renderedPages.has(pageNumber)) return;
  state.renderedPages.delete(pageNumber);
  const slot = state.pageSlots.get(pageNumber);
  if (slot) showPagePlaceholder(slot, pageNumber);
}

async function renderPage(pageNumber, force = false) {
  if (!state.pdfDoc || $('#reader-view').hidden) return;
  const slot = state.pageSlots.get(pageNumber);
  if (!slot) return;
  const rendered = state.renderedPages.get(pageNumber);
  if (!force && rendered && rendered.zoom === state.zoom && rendered.rotation === state.rotation) return;
  const pending = state.pageRenderParams.get(pageNumber);
  if (!force && pending && pending.zoom === state.zoom && pending.rotation === state.rotation) return;

  const previousTask = state.pageRenderTasks.get(pageNumber);
  if (previousTask) {
    try { previousTask.cancel(); } catch { /* Previous render may already be complete. */ }
  }
  const documentProxy = state.pdfDoc;
  const documentId = state.documentId;
  const renderId = (state.pageRenderIds.get(pageNumber) || 0) + 1;
  state.pageRenderIds.set(pageNumber, renderId);
  state.pageRenderParams.set(pageNumber, { zoom: state.zoom, rotation: state.rotation, renderId });
  if (pageNumber === state.page) setStageStatus(`تجهيز الصفحة ${pageNumber.toLocaleString('ar-EG')}…`);
  try {
    const page = await documentProxy.getPage(pageNumber);
    if (documentId !== state.documentId || renderId !== state.pageRenderIds.get(pageNumber)) return;
    const viewport = page.getViewport({ scale: state.zoom, rotation: state.rotation });
    const areaScale = Math.sqrt(8_000_000 / Math.max(1, viewport.width * viewport.height));
    const outputScale = Math.min(window.devicePixelRatio || 1, 2, areaScale);
    const cssWidth = Math.ceil(viewport.width);
    const cssHeight = Math.ceil(viewport.height);
    const canvas = document.createElement('canvas');
    canvas.className = 'pdf-page-canvas';
    canvas.setAttribute('aria-label', `صفحة PDF رقم ${pageNumber}`);
    canvas.width = Math.max(1, Math.floor(viewport.width * outputScale));
    canvas.height = Math.max(1, Math.floor(viewport.height * outputScale));
    canvas.style.width = `${cssWidth}px`;
    canvas.style.height = `${cssHeight}px`;
    const context = canvas.getContext('2d', { alpha: false });
    context.fillStyle = '#fff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    const task = page.render({
      canvasContext: context,
      viewport,
      transform: outputScale === 1 ? null : [outputScale, 0, 0, outputScale, 0, 0],
    });
    state.pageRenderTasks.set(pageNumber, task);
    await task.promise;
    if (documentId !== state.documentId || renderId !== state.pageRenderIds.get(pageNumber)) return;

    const origin = [page.view[0] || 0, page.view[1] || 0];
    const layer = document.createElement('div');
    layer.className = 'page-layer';
    layer.style.width = `${cssWidth}px`;
    layer.style.height = `${cssHeight}px`;
    const annotationCanvas = document.createElement('canvas');
    annotationCanvas.className = 'annotation-canvas';
    annotationCanvas.width = canvas.width;
    annotationCanvas.height = canvas.height;
    annotationCanvas.style.width = `${cssWidth}px`;
    annotationCanvas.style.height = `${cssHeight}px`;
    layer.append(canvas, annotationCanvas);
    drawPageAnnotations(annotationCanvas, viewport, outputScale, pageNumber, origin);
    bindAnnotationCanvas(annotationCanvas, viewport, origin, pageNumber);
    sizePageSlot(slot, viewport.width, viewport.height);
    slot.querySelector('.page-slot-body').replaceChildren(layer);
    state.pageRenderInfo.set(pageNumber, { viewport, outputScale, origin });
    state.renderedPages.set(pageNumber, { zoom: state.zoom, rotation: state.rotation });
    state.pageRenderTasks.delete(pageNumber);
    state.pageRenderParams.delete(pageNumber);
    updateAnnotationControls();
    if (pageNumber === state.page) setStageStatus('', 0);
  } catch (error) {
    if (error?.name !== 'RenderingCancelledException') {
      console.error(error);
      if (pageNumber === state.page) setStageStatus('تعذّر رسم الصفحة.', 2200);
    }
  } finally {
    if (renderId === state.pageRenderIds.get(pageNumber)) {
      state.pageRenderTasks.delete(pageNumber);
      state.pageRenderParams.delete(pageNumber);
    }
  }
}

function renderCurrentPage() {
  if (!state.pdfDoc || $('#reader-view').hidden) return;
  renderPage(state.page);
  renderPage(state.page - 1);
  renderPage(state.page + 1);
}

function scalePageSlotPlaceholders(ratio) {
  if (!Number.isFinite(ratio) || ratio <= 0) return;
  state.pageSlots.forEach((slot) => {
    const body = slot.querySelector('.page-slot-body');
    const width = Number(slot.dataset.viewportWidth) || body.clientWidth;
    const height = Number(slot.dataset.viewportHeight) || body.clientHeight;
    sizePageSlot(slot, width * ratio, height * ratio);
    const layer = body.querySelector('.page-layer');
    if (layer) {
      layer.dataset.zoomOriginX ||= '50';
      layer.dataset.zoomOriginY ||= '0';
      layer.style.transformOrigin = `${layer.dataset.zoomOriginX}% ${layer.dataset.zoomOriginY}%`;
      layer.style.transform = `scale(${ratio})`;
    }
  });
}

function rerenderVisiblePages() {
  const stageRect = $('#document-stage').getBoundingClientRect();
  const targets = new Set([state.page, state.page - 1, state.page + 1]);
  state.renderedPages.forEach((_, pageNumber) => {
    const slot = state.pageSlots.get(pageNumber);
    if (!slot) return;
    const rect = slot.getBoundingClientRect();
    if (rect.bottom >= stageRect.top - 900 && rect.top <= stageRect.bottom + 900) targets.add(pageNumber);
  });
  for (const pageNumber of targets) {
    if (pageNumber >= 1 && pageNumber <= state.pageCount) renderPage(pageNumber, true);
  }
}

function pageAnnotationList(pageNumber = state.page) {
  if (!state.annotations.has(pageNumber)) state.annotations.set(pageNumber, []);
  return state.annotations.get(pageNumber);
}

function redrawPageAnnotations(pageNumber) {
  const info = state.pageRenderInfo.get(pageNumber);
  const slot = state.pageSlots.get(pageNumber);
  const overlay = slot?.querySelector('.annotation-canvas');
  if (info && overlay) drawPageAnnotations(overlay, info.viewport, info.outputScale, pageNumber, info.origin);
}

function updateAnnotationControls() {
  for (const tool of ['draw', 'highlight', 'text', 'erase']) {
    const button = $(`#${tool}-tool`);
    if (!button) continue;
    const active = state.activeTool === tool;
    button.setAttribute('aria-pressed', active ? 'true' : 'false');
  }
  for (const overlay of $$('.annotation-canvas')) {
    overlay.classList.toggle('tool-active', Boolean(state.activeTool));
    overlay.classList.toggle('eraser-active', state.activeTool === 'erase');
    overlay.style.pointerEvents = state.activeTool ? 'auto' : 'none';
    overlay.style.cursor = state.activeTool === 'text' ? 'text' : (state.activeTool === 'erase' ? 'cell' : (state.activeTool ? 'crosshair' : 'default'));
  }
  const color = $('#annotation-color');
  if (color) color.value = state.colors[state.activeTool] || state.colors.draw;
  const save = $('#save-annotations');
  if (save) save.disabled = state.annotations.size === 0;
  const shapeAssist = $('#shape-assist');
  if (shapeAssist) shapeAssist.setAttribute('aria-pressed', state.shapeAssist ? 'true' : 'false');
}

function setActiveTool(tool) {
  if (!state.pdfDoc) {
    showToast('افتح ملف PDF أولًا لاستخدام أداة التعليق.');
    $('#pdf-picker').click();
    return;
  }
  state.activeTool = state.activeTool === tool ? null : tool;
  state.activeStroke = null;
  updateAnnotationControls();
  if (!state.activeTool) showToast('تم إيقاف أداة التعليق.');
  else showToast(tool === 'draw' ? 'وضع الرسم نشط — ارسم على الصفحة.' : tool === 'highlight' ? 'وضع التمييز نشط — اسحب فوق الجزء المطلوب.' : tool === 'erase' ? 'الممحاة تحذف العلامة التي تمر عليها.' : 'وضع النص نشط — اضغط على موضع الكتابة.');
}

function pointToSegmentDistance(point, start, end) {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const lengthSquared = (dx * dx) + (dy * dy);
  if (!lengthSquared) return Math.hypot(point.x - start.x, point.y - start.y);
  const t = Math.max(0, Math.min(1, (((point.x - start.x) * dx) + ((point.y - start.y) * dy)) / lengthSquared));
  return Math.hypot(point.x - (start.x + t * dx), point.y - (start.y + t * dy));
}

function eraseAnnotationsAt(pageNumber, point) {
  const annotations = state.annotations.get(pageNumber);
  if (!annotations?.length) return;
  const radius = Math.max(14, Number($('#pen-size').value) * 3);
  const hits = (annotation) => {
    if (annotation.type === 'path') {
      const limit = radius + (annotation.width / 2);
      if (annotation.points.length === 1) return Math.hypot(point.x - annotation.points[0].x, point.y - annotation.points[0].y) <= limit;
      for (let index = 1; index < annotation.points.length; index += 1) {
        if (pointToSegmentDistance(point, annotation.points[index - 1], annotation.points[index]) <= limit) return true;
      }
      return false;
    }
    if (annotation.type === 'text') {
      const lines = annotation.text.split('\n');
      const width = Math.max(...lines.map((line) => line.length), 1) * annotation.size * 0.7;
      const lower = annotation.y - (lines.length * annotation.size * 1.4);
      const upper = annotation.y + annotation.size * 0.4;
      return point.x >= annotation.x - width - radius && point.x <= annotation.x + radius && point.y >= lower - radius && point.y <= upper + radius;
    }
    if (annotation.type === 'shape') {
      return point.x >= annotation.x - radius
        && point.x <= annotation.x + annotation.shapeWidth + radius
        && point.y >= annotation.y - radius
        && point.y <= annotation.y + annotation.shapeHeight + radius;
    }
    return false;
  };
  const remaining = annotations.filter((annotation) => !hits(annotation));
  if (remaining.length === annotations.length) return;
  if (remaining.length) state.annotations.set(pageNumber, remaining);
  else state.annotations.delete(pageNumber);
  redrawPageAnnotations(pageNumber);
  updateAnnotationControls();
}

function recognizeShape(stroke) {
  const points = stroke.points;
  if (points.length < 6) return null;
  const first = points[0];
  const last = points[points.length - 1];
  const minX = Math.min(...points.map((point) => point.x));
  const maxX = Math.max(...points.map((point) => point.x));
  const minY = Math.min(...points.map((point) => point.y));
  const maxY = Math.max(...points.map((point) => point.y));
  const width = maxX - minX;
  const height = maxY - minY;
  const shortestSide = Math.min(width, height);
  const longestSide = Math.max(width, height);
  if (shortestSide < 14 || longestSide / shortestSide > 6) return null;
  const closeEnough = Math.max(16, shortestSide * 0.24);
  if (Math.hypot(last.x - first.x, last.y - first.y) > closeEnough) return null;

  // Pointer events are not evenly spaced: sample the stroke by distance so a
  // slow corner does not outweigh a quickly drawn side (especially on mobile).
  const sampled = [];
  const sampleStep = Math.max(2, shortestSide * 0.025);
  for (let index = 1; index < points.length; index += 1) {
    const start = points[index - 1];
    const end = points[index];
    const distance = Math.hypot(end.x - start.x, end.y - start.y);
    const steps = Math.max(1, Math.ceil(distance / sampleStep));
    for (let step = 0; step < steps; step += 1) {
      const t = step / steps;
      sampled.push({ x: start.x + (end.x - start.x) * t, y: start.y + (end.y - start.y) * t });
    }
  }
  sampled.push(last);

  const edgeTolerance = Math.max(6, shortestSide * 0.16);
  const edgeCounts = [0, 0, 0, 0];
  const edgeSpans = [[], [], [], []];
  let edgePoints = 0;
  for (const point of sampled) {
    const distances = [Math.abs(point.x - minX), Math.abs(point.x - maxX), Math.abs(point.y - minY), Math.abs(point.y - maxY)];
    let nearest = 0;
    for (let index = 1; index < distances.length; index += 1) if (distances[index] < distances[nearest]) nearest = index;
    if (distances[nearest] <= edgeTolerance) {
      edgeCounts[nearest] += 1;
      edgeSpans[nearest].push(nearest < 2 ? (point.y - minY) / height : (point.x - minX) / width);
      edgePoints += 1;
    }
  }
  const rectangleCoverage = edgePoints / sampled.length;
  const eachSideCovered = edgeCounts.every((count, index) => {
    if (count / sampled.length < 0.055) return false;
    const span = edgeSpans[index];
    if (!span.length) return false;
    let low = Infinity;
    let high = -Infinity;
    for (const value of span) {
      low = Math.min(low, value);
      high = Math.max(high, value);
    }
    return high - low >= 0.48;
  });
  if (rectangleCoverage >= 0.62 && eachSideCovered) {
    return { type: 'shape', shape: 'rect', x: minX, y: minY, shapeWidth: width, shapeHeight: height, color: stroke.color, width: stroke.width };
  }

  const centerX = (minX + maxX) / 2;
  const centerY = (minY + maxY) / 2;
  const radiusX = width / 2;
  const radiusY = height / 2;
  const angleBins = new Set();
  let totalDeviation = 0;
  let largestDeviation = 0;
  for (const point of sampled) {
    const normalizedX = (point.x - centerX) / radiusX;
    const normalizedY = (point.y - centerY) / radiusY;
    const radialDistance = Math.hypot(normalizedX, normalizedY);
    const deviation = Math.abs(radialDistance - 1);
    totalDeviation += deviation;
    largestDeviation = Math.max(largestDeviation, deviation);
    let bin = Math.floor((Math.atan2(normalizedY, normalizedX) + Math.PI) / (Math.PI * 2) * 12);
    if (bin === 12) bin = 0;
    angleBins.add(bin);
  }
  const averageDeviation = totalDeviation / sampled.length;
  if (averageDeviation < 0.22 && largestDeviation < 0.58 && angleBins.size >= 8) {
    return { type: 'shape', shape: 'ellipse', x: minX, y: minY, shapeWidth: width, shapeHeight: height, color: stroke.color, width: stroke.width };
  }
  return { type: 'unrecognized' };
}

function pdfPointFromPointer(event, canvas, viewport, origin) {
  const rect = canvas.getBoundingClientRect();
  const viewportX = ((event.clientX - rect.left) / rect.width) * viewport.width;
  const viewportY = ((event.clientY - rect.top) / rect.height) * viewport.height;
  const [x, y] = viewport.convertToPdfPoint(viewportX, viewportY);
  return { x: x - origin[0], y: y - origin[1] };
}

function traceSmoothPath(context, points, mapPoint) {
  const mapped = points.map(mapPoint);
  if (!mapped.length) return;
  context.moveTo(mapped[0].x, mapped[0].y);
  if (mapped.length === 2) {
    context.lineTo(mapped[1].x, mapped[1].y);
    return;
  }
  for (let index = 0; index < mapped.length - 1; index += 1) {
    const previous = mapped[Math.max(0, index - 1)];
    const start = mapped[index];
    const end = mapped[index + 1];
    const next = mapped[Math.min(mapped.length - 1, index + 2)];
    const controlOne = {
      x: start.x + ((end.x - previous.x) / 6),
      y: start.y + ((end.y - previous.y) / 6),
    };
    const controlTwo = {
      x: end.x - ((next.x - start.x) / 6),
      y: end.y - ((next.y - start.y) / 6),
    };
    context.bezierCurveTo(controlOne.x, controlOne.y, controlTwo.x, controlTwo.y, end.x, end.y);
  }
}

function drawPageAnnotations(canvas, viewport, outputScale, pageNumber, origin) {
  const context = canvas.getContext('2d');
  context.setTransform(outputScale, 0, 0, outputScale, 0, 0);
  context.clearRect(0, 0, viewport.width, viewport.height);
  const annotations = state.annotations.get(pageNumber) || [];
  for (const annotation of annotations) {
    if (annotation.type === 'path') {
      if (!annotation.points.length) continue;
      context.save();
      context.globalAlpha = annotation.kind === 'highlight' ? 0.34 : 1;
      context.strokeStyle = annotation.color;
      context.fillStyle = annotation.color;
      context.lineWidth = annotation.width * viewport.scale;
      context.lineCap = 'round';
      context.lineJoin = 'round';
      const first = viewport.convertToViewportPoint(annotation.points[0].x + origin[0], annotation.points[0].y + origin[1]);
      context.beginPath();
      traceSmoothPath(context, annotation.points, (point) => {
        const mapped = viewport.convertToViewportPoint(point.x + origin[0], point.y + origin[1]);
        return { x: mapped[0], y: mapped[1] };
      });
      if (annotation.points.length === 1) {
        context.arc(first[0], first[1], Math.max(1, context.lineWidth / 2), 0, Math.PI * 2);
        context.fill();
      } else context.stroke();
      context.restore();
    } else if (annotation.type === 'shape') {
      context.save();
      context.globalAlpha = 1;
      context.strokeStyle = annotation.color;
      context.lineWidth = annotation.width * viewport.scale;
      context.lineCap = 'round';
      context.lineJoin = 'round';
      context.beginPath();
      if (annotation.shape === 'rect') {
        const corners = [
          [annotation.x, annotation.y],
          [annotation.x + annotation.shapeWidth, annotation.y],
          [annotation.x + annotation.shapeWidth, annotation.y + annotation.shapeHeight],
          [annotation.x, annotation.y + annotation.shapeHeight],
        ].map(([x, y]) => viewport.convertToViewportPoint(x + origin[0], y + origin[1]));
        context.moveTo(corners[0][0], corners[0][1]);
        corners.slice(1).forEach((corner) => context.lineTo(corner[0], corner[1]));
        context.closePath();
      } else {
        const center = viewport.convertToViewportPoint(annotation.x + (annotation.shapeWidth / 2) + origin[0], annotation.y + (annotation.shapeHeight / 2) + origin[1]);
        const xAxis = viewport.convertToViewportPoint(annotation.x + annotation.shapeWidth + origin[0], annotation.y + (annotation.shapeHeight / 2) + origin[1]);
        const angle = Math.atan2(xAxis[1] - center[1], xAxis[0] - center[0]);
        context.translate(center[0], center[1]);
        context.rotate(angle);
        context.ellipse(0, 0, annotation.shapeWidth * viewport.scale / 2, annotation.shapeHeight * viewport.scale / 2, 0, 0, Math.PI * 2);
      }
      context.stroke();
      context.restore();
    } else if (annotation.type === 'text') {
      const anchor = viewport.convertToViewportPoint(annotation.x + origin[0], annotation.y + origin[1]);
      const angle = Math.atan2(viewport.transform[1], viewport.transform[0]);
      context.save();
      context.translate(anchor[0], anchor[1]);
      context.rotate(angle);
      context.fillStyle = annotation.color;
      context.font = `${annotation.size * viewport.scale}px "IBM Plex Sans Arabic", Arial, sans-serif`;
      context.direction = 'rtl';
      context.textAlign = 'right';
      context.textBaseline = 'alphabetic';
      annotation.text.split('\n').forEach((line, index) => context.fillText(line, 0, index * annotation.size * viewport.scale * 1.28));
      context.restore();
    }
  }
}

function bindAnnotationCanvas(canvas, viewport, origin, pageNumber) {
  canvas.classList.toggle('tool-active', Boolean(state.activeTool));
  canvas.style.pointerEvents = state.activeTool ? 'auto' : 'none';
  canvas.style.cursor = state.activeTool === 'text' ? 'text' : (state.activeTool ? 'crosshair' : 'default');
  canvas.addEventListener('pointerdown', (event) => {
    if (!state.activeTool) return;
    event.preventDefault();
    const point = pdfPointFromPointer(event, canvas, viewport, origin);
    if (state.activeTool === 'text') {
      state.pendingTextPoint = point;
      state.pendingTextPage = pageNumber;
      $('#text-page-label').textContent = pageNumber.toLocaleString('ar-EG');
      $('#text-dialog').showModal();
      requestAnimationFrame(() => $('#placed-text').focus());
      return;
    }
    canvas.setPointerCapture(event.pointerId);
    if (state.activeTool === 'erase') {
      state.activeStroke = { kind: 'eraser' };
      eraseAnnotationsAt(pageNumber, point);
      return;
    }
    const kind = state.activeTool;
    const stroke = {
      type: 'path',
      kind,
      color: state.colors[kind],
      width: kind === 'highlight' ? 16 : Number($('#pen-size').value),
      points: [point],
    };
    pageAnnotationList(pageNumber).push(stroke);
    state.activeStroke = stroke;
    drawPageAnnotations(canvas, viewport, canvas.width / Math.max(1, viewport.width), pageNumber, origin);
    updateAnnotationControls();
  });
  canvas.addEventListener('pointermove', (event) => {
    if (!state.activeStroke) return;
    if (state.activeStroke.kind === 'eraser') {
      eraseAnnotationsAt(pageNumber, pdfPointFromPointer(event, canvas, viewport, origin));
      return;
    }
    const coalesced = event.getCoalescedEvents ? event.getCoalescedEvents() : [event];
    let changed = false;
    for (const sample of coalesced) {
      const point = pdfPointFromPointer(sample, canvas, viewport, origin);
      const previous = state.activeStroke.points[state.activeStroke.points.length - 1];
      if (Math.hypot(point.x - previous.x, point.y - previous.y) < 0.25) continue;
      state.activeStroke.points.push(point);
      changed = true;
    }
    if (!changed) return;
    drawPageAnnotations(canvas, viewport, canvas.width / Math.max(1, viewport.width), pageNumber, origin);
  });
  const finishStroke = (event) => {
    const stroke = state.activeStroke;
    if (!stroke) return;
    state.activeStroke = null;
    if (stroke.kind === 'eraser') return;
    if (event && Number.isFinite(event.clientX) && Number.isFinite(event.clientY)) {
      const point = pdfPointFromPointer(event, canvas, viewport, origin);
      const previous = stroke.points[stroke.points.length - 1];
      if (Math.hypot(point.x - previous.x, point.y - previous.y) > 0.25) stroke.points.push(point);
    }
    if (state.shapeAssist && stroke.kind === 'draw') {
      const shape = recognizeShape(stroke);
      if (shape?.type === 'shape') {
        const list = pageAnnotationList(pageNumber);
        const index = list.indexOf(stroke);
        if (index >= 0) list[index] = shape;
        showToast(shape.shape === 'rect' ? 'تم ضبط الرسم إلى مستطيل.' : 'تم ضبط الرسم إلى شكل بيضاوي.');
      } else if (shape?.type === 'unrecognized') {
        showToast('لم أتعرف على الشكل؛ حاول إغلاق الرسم أكثر ورسم أضلاعه بوضوح.');
      }
    }
    drawPageAnnotations(canvas, viewport, canvas.width / Math.max(1, viewport.width), pageNumber, origin);
    updateAnnotationControls();
  };
  canvas.addEventListener('pointerup', finishStroke);
  canvas.addEventListener('pointercancel', finishStroke);
  canvas.addEventListener('lostpointercapture', finishStroke);
}

function changePage(nextPage) {
  if (!state.pdfDoc) return;
  const page = Math.min(state.pageCount, Math.max(1, Math.trunc(Number(nextPage) || 1)));
  if (page === state.page) return;
  state.page = page;
  updatePageLabels();
  const slot = state.pageSlots.get(page);
  if (slot) slot.scrollIntoView({ block: 'start', inline: 'nearest', behavior: 'auto' });
  if (state.autoFit) fitPage();
  else renderCurrentPage();
}

function changeZoom(delta) {
  if (!state.pdfDoc) return;
  const previousZoom = state.zoom;
  state.autoFit = false;
  const next = Math.round((state.zoom + delta) * 100) / 100;
  state.zoom = Math.min(5, Math.max(0.35, next));
  scalePageSlotPlaceholders(state.zoom / previousZoom);
  rerenderVisiblePages();
}

async function fitPage() {
  if (!state.pdfDoc) return;
  const previousZoom = state.zoom;
  state.autoFit = true;
  try {
    const page = await state.pdfDoc.getPage(state.page);
    state.zoom = computeFitScale(page.getViewport({ scale: 1, rotation: state.rotation }));
  } catch (error) {
    console.error(error);
    state.zoom = Math.min(1, state.zoom);
  }
  scalePageSlotPlaceholders(state.zoom / previousZoom);
  rerenderVisiblePages();
}

function clampZoom(value) {
  return Math.round(Math.min(5, Math.max(0.35, value)) * 100) / 100;
}

function setZoomPreview(zoom, origin) {
  const value = clampZoom(zoom);
  const ratio = value / Math.max(0.01, state.zoom);
  for (const layer of $$('.page-layer')) {
    if (!layer.dataset.zoomOriginX) {
      const rect = layer.getBoundingClientRect();
      layer.dataset.zoomOriginX = String(Math.min(100, Math.max(0, ((origin.clientX - rect.left) / rect.width) * 100)));
      layer.dataset.zoomOriginY = String(Math.min(100, Math.max(0, ((origin.clientY - rect.top) / rect.height) * 100)));
    }
    layer.style.transformOrigin = `${layer.dataset.zoomOriginX}% ${layer.dataset.zoomOriginY}%`;
    layer.style.transform = `scale(${ratio})`;
  }
  $('#zoom-value').textContent = `${Math.round(value * 100)}%`;
}

function zoomOriginAt(clientX, clientY) {
  return { clientX, clientY };
}

function commitGestureZoom(gesture) {
  if (!gesture) return;
  const previousZoom = state.zoom;
  state.zoom = clampZoom(gesture.currentZoom);
  state.autoFit = false;
  $('#zoom-value').textContent = `${Math.round(state.zoom * 100)}%`;
  scalePageSlotPlaceholders(state.zoom / previousZoom);
  rerenderVisiblePages();
}

function touchDistance(first, second) {
  return Math.hypot(second.clientX - first.clientX, second.clientY - first.clientY);
}

function wireZoomGestures() {
  const stage = $('#document-stage');
  stage.addEventListener('touchstart', (event) => {
    if (!state.pdfDoc || state.activeTool || event.touches.length !== 2) return;
    event.preventDefault();
    const [first, second] = event.touches;
    const centerX = (first.clientX + second.clientX) / 2;
    const centerY = (first.clientY + second.clientY) / 2;
    state.touchZoom = {
      startDistance: Math.max(1, touchDistance(first, second)),
      startZoom: state.zoom,
      currentZoom: state.zoom,
      origin: zoomOriginAt(centerX, centerY),
    };
    state.autoFit = false;
  }, { passive: false });

  stage.addEventListener('touchmove', (event) => {
    if (!state.touchZoom || event.touches.length !== 2) return;
    event.preventDefault();
    const nextZoom = state.touchZoom.startZoom * (touchDistance(event.touches[0], event.touches[1]) / state.touchZoom.startDistance);
    state.touchZoom.currentZoom = clampZoom(nextZoom);
    setZoomPreview(state.touchZoom.currentZoom, state.touchZoom.origin);
  }, { passive: false });

  const finishTouchZoom = () => {
    if (!state.touchZoom) return;
    const gesture = state.touchZoom;
    state.touchZoom = null;
    if (Math.abs(gesture.currentZoom - gesture.startZoom) > 0.015) commitGestureZoom(gesture);
  };
  stage.addEventListener('touchend', finishTouchZoom, { passive: true });
  stage.addEventListener('touchcancel', finishTouchZoom, { passive: true });

  stage.addEventListener('wheel', (event) => {
    if (!state.pdfDoc || (!event.ctrlKey && !event.metaKey)) return;
    event.preventDefault();
    if (!state.wheelZoom) {
      state.wheelZoom = {
        startZoom: state.zoom,
        currentZoom: state.zoom,
        origin: zoomOriginAt(event.clientX, event.clientY),
      };
      state.autoFit = false;
    }
    state.wheelZoom.currentZoom = clampZoom(state.wheelZoom.currentZoom * Math.exp(-event.deltaY * 0.002));
    setZoomPreview(state.wheelZoom.currentZoom, state.wheelZoom.origin);
    window.clearTimeout(state.zoomTimer);
    state.zoomTimer = window.setTimeout(() => {
      const gesture = state.wheelZoom;
      state.wheelZoom = null;
      commitGestureZoom(gesture);
    }, 140);
  }, { passive: false });
}

async function getPdfLib() {
  try {
    return await loadPdfLib();
  } catch (error) {
    showToast(error.message || 'تعذّر تحميل أدوات PDF.');
    throw error;
  }
}

function fileNameFor(outputName) {
  return outputName.toLowerCase().endsWith('.pdf') ? outputName : `${outputName}.pdf`;
}

function outputName(suffix) {
  const base = state.currentName.replace(/\.pdf$/i, '');
  return fileNameFor(`${base}-${suffix}`);
}

async function burnAnnotations(output, pageMap = null) {
  const entries = [...state.annotations.entries()].filter(([, annotations]) => annotations.length);
  if (!entries.length) return;
  for (const [sourcePageNumber, annotations] of entries) {
    const targetIndex = pageMap ? pageMap.get(sourcePageNumber) : sourcePageNumber - 1;
    if (targetIndex === undefined || targetIndex < 0 || targetIndex >= output.getPageCount()) continue;
    const page = output.getPage(targetIndex);
    const { width, height } = page.getSize();
    const rasterScale = Math.min(3, Math.sqrt(12_000_000 / Math.max(1, width * height)));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.ceil(width * rasterScale));
    canvas.height = Math.max(1, Math.ceil(height * rasterScale));
    const context = canvas.getContext('2d');
    context.scale(rasterScale, rasterScale);
    for (const annotation of annotations) {
      if (annotation.type === 'path') {
        if (!annotation.points.length) continue;
        context.save();
        context.globalAlpha = annotation.kind === 'highlight' ? 0.34 : 1;
        context.strokeStyle = annotation.color;
        context.fillStyle = annotation.color;
        context.lineWidth = annotation.width;
        context.lineCap = 'round';
        context.lineJoin = 'round';
        context.beginPath();
        traceSmoothPath(context, annotation.points, (point) => ({ x: point.x, y: height - point.y }));
        if (annotation.points.length === 1) {
          context.arc(annotation.points[0].x, height - annotation.points[0].y, Math.max(1, annotation.width / 2), 0, Math.PI * 2);
          context.fill();
        } else context.stroke();
        context.restore();
      } else if (annotation.type === 'shape') {
        context.save();
        context.strokeStyle = annotation.color;
        context.lineWidth = annotation.width;
        context.lineCap = 'round';
        context.lineJoin = 'round';
        if (annotation.shape === 'rect') {
          context.strokeRect(annotation.x, height - annotation.y - annotation.shapeHeight, annotation.shapeWidth, annotation.shapeHeight);
        } else {
          context.beginPath();
          context.ellipse(
            annotation.x + annotation.shapeWidth / 2,
            height - annotation.y - annotation.shapeHeight / 2,
            annotation.shapeWidth / 2,
            annotation.shapeHeight / 2,
            0,
            0,
            Math.PI * 2,
          );
          context.stroke();
        }
        context.restore();
      } else if (annotation.type === 'text') {
        context.save();
        context.fillStyle = annotation.color;
        context.font = `${annotation.size}px "IBM Plex Sans Arabic", Arial, sans-serif`;
        context.direction = 'rtl';
        context.textAlign = 'right';
        context.textBaseline = 'alphabetic';
        annotation.text.split('\n').forEach((line, index) => {
          context.fillText(line, annotation.x, height - annotation.y + (index * annotation.size * 1.28));
        });
        context.restore();
      }
    }
    const image = await output.embedPng(canvas.toDataURL('image/png'));
    page.drawImage(image, { x: 0, y: 0, width, height });
  }
}

function downloadBytes(bytes, name, type = 'application/pdf') {
  const blob = new Blob([bytes], { type });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = name;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 20000);
}

async function showGeneratedPdf(bytes, name, options = {}) {
  const file = new File([bytes], name, { type: 'application/pdf' });
  await loadDocument(bytes, name, { file, remember: true, startPage: options.startPage || 1 });
  if (options.download) downloadBytes(bytes, name);
}

async function saveAnnotations(options = {}) {
  if (!state.pdfDoc || !state.pdfBytes) return showToast('افتح ملف PDF أولًا.');
  if (!state.annotations.size) {
    if (options.download) downloadBytes(state.pdfBytes, state.currentName);
    return;
  }
  try {
    const pageNumber = state.page;
    setStageStatus('جارٍ حفظ الرسم والنص…');
    const { PDFDocument } = await getPdfLib();
    const output = await PDFDocument.load(state.pdfBytes);
    await burnAnnotations(output);
    const bytes = await output.save();
    const name = outputName('معدّل');
    await showGeneratedPdf(bytes, name, { startPage: pageNumber, download: options.download !== false });
    showToast(options.download === false ? 'تم حفظ التعديلات في نسخة جديدة.' : 'تم حفظ التعديلات وتنزيل نسخة PDF.');
  } catch (error) {
    console.error(error);
    setStageStatus('');
    showToast('تعذّر حفظ التعديلات.');
  }
}

async function mergeFiles(files) {
  if (files.length < 2) {
    showToast('اختر ملفي PDF على الأقل للدمج.');
    return;
  }
  try {
    setStageStatus('جارٍ دمج الملفات…');
    const { PDFDocument } = await getPdfLib();
    const merged = await PDFDocument.create();
    for (const file of files) {
      const source = await PDFDocument.load(await file.arrayBuffer());
      const pages = await merged.copyPages(source, source.getPageIndices());
      pages.forEach((page) => merged.addPage(page));
    }
    const bytes = await merged.save();
    const name = `${files.length}-ملفات-مدمجة.pdf`;
    await showGeneratedPdf(bytes, name, { download: true });
    showToast('تم دمج الملفات وتنزيل النسخة الجديدة.');
  } catch (error) {
    console.error(error);
    setStageStatus('');
    showToast(/encrypted|password/i.test(String(error)) ? 'تعذّر دمج ملف محمي بكلمة مرور.' : 'لم يكتمل الدمج. تأكد من أن الملفات صالحة.');
  }
}

async function imagesToPdf(files) {
  if (!files.length) return;
  try {
    setStageStatus('جارٍ تحويل الصور…');
    const { PDFDocument } = await getPdfLib();
    const result = await PDFDocument.create();
    for (const file of files) {
      const bytes = await file.arrayBuffer();
      let image;
      if (file.type === 'image/png' || /\.png$/i.test(file.name)) image = await result.embedPng(bytes);
      else if (file.type === 'image/jpeg' || /\.jpe?g$/i.test(file.name)) image = await result.embedJpg(bytes);
      else continue;
      const maxWidth = 595.28;
      const maxHeight = 841.89;
      const factor = Math.min(maxWidth / image.width, maxHeight / image.height, 1);
      const width = image.width * factor;
      const height = image.height * factor;
      const page = result.addPage([Math.max(width, 1), Math.max(height, 1)]);
      page.drawImage(image, { x: 0, y: 0, width, height });
    }
    if (result.getPageCount() === 0) throw new Error('لم يتم العثور على صور PNG أو JPG.');
    const bytes = await result.save();
    const name = `${files.length}-صور.pdf`;
    await showGeneratedPdf(bytes, name, { download: true });
    showToast('تم إنشاء ملف PDF من الصور.');
  } catch (error) {
    console.error(error);
    setStageStatus('');
    showToast(error.message || 'تعذّر تحويل الصور إلى PDF.');
  }
}

async function extractCurrentPage() {
  if (!state.pdfDoc || !state.pdfBytes) return showToast('افتح ملف PDF أولًا.');
  try {
    const pageNumber = state.page;
    setStageStatus('جارٍ تجهيز الصفحة…');
    const { PDFDocument } = await getPdfLib();
    const source = await PDFDocument.load(state.pdfBytes);
    const output = await PDFDocument.create();
    const [page] = await output.copyPages(source, [pageNumber - 1]);
    output.addPage(page);
    await burnAnnotations(output, new Map([[pageNumber, 0]]));
    const bytes = await output.save();
    const name = outputName(`صفحة-${pageNumber}`);
    downloadBytes(bytes, name);
    showToast(`تم تنزيل الصفحة ${pageNumber.toLocaleString('ar-EG')}.`);
    setStageStatus('');
  } catch (error) {
    console.error(error);
    setStageStatus('');
    showToast('تعذّر حفظ الصفحة.');
  }
}

function makeNotePng(text) {
  const canvas = document.createElement('canvas');
  const width = 1400;
  const padding = 34;
  const lineHeight = 54;
  canvas.width = width;
  const context = canvas.getContext('2d');
  context.font = '600 36px "IBM Plex Sans Arabic", "Arial", sans-serif';
  context.direction = 'rtl';
  context.textAlign = 'right';
  const rows = [];
  for (const paragraph of text.split(/\n/)) {
    let line = '';
    for (const word of paragraph.split(/\s+/).filter(Boolean)) {
      const candidate = line ? `${line} ${word}` : word;
      if (line && context.measureText(candidate).width > width - (padding * 2)) {
        rows.push(line);
        line = word;
      } else line = candidate;
    }
    rows.push(line || ' ');
  }
  canvas.height = Math.max(112, rows.length * lineHeight + padding * 2);
  context.font = '600 36px "IBM Plex Sans Arabic", "Arial", sans-serif';
  context.direction = 'rtl';
  context.textAlign = 'right';
  context.fillStyle = '#fff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = '#253b60';
  rows.forEach((line, index) => context.fillText(line, width - padding, padding + 37 + (index * lineHeight)));
  return canvas;
}

async function applyNote() {
  if (!state.pdfDoc || !state.pdfBytes) return showToast('افتح ملف PDF أولًا.');
  const text = $('#note-text').value.trim();
  if (!text) return showToast('اكتب نص الملاحظة أولًا.');
  try {
    const pageNumber = state.page;
    setStageStatus('جارٍ إضافة الملاحظة…');
    const { PDFDocument } = await getPdfLib();
    const output = await PDFDocument.load(state.pdfBytes);
    await burnAnnotations(output);
    const page = output.getPage(pageNumber - 1);
    const { width, height } = page.getSize();
    const canvas = makeNotePng(text);
    const image = await output.embedPng(canvas.toDataURL('image/png'));
    const drawWidth = width - 64;
    const drawHeight = Math.min(height * 0.33, drawWidth * (image.height / image.width));
    page.drawImage(image, { x: 32, y: 34, width: drawWidth, height: drawHeight });
    const bytes = await output.save();
    const name = outputName('ملاحظة');
    $('#note-dialog').close();
    $('#note-text').value = '';
    await showGeneratedPdf(bytes, name, { startPage: pageNumber });
    showToast('أُضيفت الملاحظة إلى نسخة جديدة.');
  } catch (error) {
    console.error(error);
    setStageStatus('');
    showToast('تعذّر إضافة الملاحظة إلى الملف.');
  }
}

function getTrimmedSignature(canvas) {
  const context = canvas.getContext('2d');
  const { data, width, height } = context.getImageData(0, 0, canvas.width, canvas.height);
  let left = width;
  let right = 0;
  let top = height;
  let bottom = 0;
  for (let y = 0; y < height; y += 2) {
    for (let x = 0; x < width; x += 2) {
      const alpha = data[((y * width) + x) * 4 + 3];
      if (alpha > 16) {
        if (x < left) left = x;
        if (x > right) right = x;
        if (y < top) top = y;
        if (y > bottom) bottom = y;
      }
    }
  }
  if (right <= left || bottom <= top) return null;
  const pad = 22;
  left = Math.max(0, left - pad);
  top = Math.max(0, top - pad);
  right = Math.min(width, right + pad);
  bottom = Math.min(height, bottom + pad);
  const cropped = document.createElement('canvas');
  cropped.width = right - left;
  cropped.height = bottom - top;
  cropped.getContext('2d').drawImage(canvas, left, top, cropped.width, cropped.height, 0, 0, cropped.width, cropped.height);
  return cropped;
}

async function applySignature() {
  if (!state.pdfDoc || !state.pdfBytes) return showToast('افتح ملف PDF أولًا.');
  const canvas = $('#signature-pad');
  const cropped = getTrimmedSignature(canvas);
  if (!cropped || !state.signatureHasInk) return showToast('ارسم توقيعك داخل المساحة أولًا.');
  try {
    const pageNumber = state.page;
    setStageStatus('جارٍ إضافة التوقيع…');
    const { PDFDocument } = await getPdfLib();
    const output = await PDFDocument.load(state.pdfBytes);
    await burnAnnotations(output);
    const page = output.getPage(pageNumber - 1);
    const { width } = page.getSize();
    const image = await output.embedPng(cropped.toDataURL('image/png'));
    const drawWidth = Math.min(width * 0.42, 245);
    const drawHeight = Math.min(82, drawWidth * (image.height / image.width));
    page.drawImage(image, { x: (width - drawWidth) / 2, y: 44, width: drawWidth, height: drawHeight });
    const bytes = await output.save();
    const name = outputName('توقيع');
    $('#signature-dialog').close();
    await showGeneratedPdf(bytes, name, { startPage: pageNumber });
    showToast('أُضيف التوقيع إلى نسخة جديدة.');
  } catch (error) {
    console.error(error);
    setStageStatus('');
    showToast('تعذّر إضافة التوقيع إلى الملف.');
  }
}

function normalizeForSearch(value) {
  return String(value).toLocaleLowerCase('ar-EG').replace(/[\u064B-\u065F\u0670\u0640]/g, '').replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').trim();
}

async function textForPage(pageNumber) {
  if (state.textCache.has(pageNumber)) return state.textCache.get(pageNumber);
  const page = await state.pdfDoc.getPage(pageNumber);
  const content = await page.getTextContent();
  const text = content.items.map((item) => item.str || '').join(' ');
  state.textCache.set(pageNumber, text);
  return text;
}

async function searchDocument(fromStart = false) {
  if (!state.pdfDoc) return;
  const query = normalizeForSearch($('#search-input').value);
  if (!query) {
    state.searchMatches = [];
    $('#search-status').textContent = '';
    return;
  }
  try {
    $('#search-status').textContent = 'جارٍ البحث…';
    const matches = [];
    for (let page = 1; page <= state.pageCount; page++) {
      if (normalizeForSearch(await textForPage(page)).includes(query)) matches.push(page);
    }
    state.searchMatches = matches;
    if (!matches.length) {
      state.searchIndex = -1;
      $('#search-status').textContent = 'لا توجد نتائج';
      return;
    }
    if (fromStart || state.searchIndex < 0) {
      const current = matches.findIndex((page) => page >= state.page);
      state.searchIndex = current < 0 ? 0 : current;
    } else state.searchIndex = (state.searchIndex + 1) % matches.length;
    const matchPage = matches[state.searchIndex];
    $('#search-status').textContent = `${(state.searchIndex + 1).toLocaleString('ar-EG')} من ${matches.length.toLocaleString('ar-EG')} صفحات`;
    changePage(matchPage);
  } catch (error) {
    console.error(error);
    $('#search-status').textContent = 'تعذّر قراءة النص';
    showToast('لم نتمكن من البحث في هذا الملف.');
  }
}

function moveSearch(direction) {
  if (!state.searchMatches.length) return searchDocument(true);
  state.searchIndex = (state.searchIndex + direction + state.searchMatches.length) % state.searchMatches.length;
  const page = state.searchMatches[state.searchIndex];
  $('#search-status').textContent = `${(state.searchIndex + 1).toLocaleString('ar-EG')} من ${state.searchMatches.length.toLocaleString('ar-EG')} صفحات`;
  changePage(page);
}

function openModal(id) {
  if (!state.pdfDoc) {
    showToast('افتح ملف PDF أولًا لاستخدام هذه الأداة.');
    $('#pdf-picker').click();
    return;
  }
  if (id === 'note-dialog') $('#note-page-label').textContent = state.page.toLocaleString('ar-EG');
  if (id === 'signature-dialog') {
    $('#signature-page-label').textContent = state.page.toLocaleString('ar-EG');
    clearSignature();
  }
  $( `#${id}` ).showModal();
}

function applyPlacedText() {
  const text = $('#placed-text').value.trim();
  if (!text) return showToast('اكتب النص أولًا.');
  if (!state.pendingTextPoint) return showToast('اضغط على الصفحة لاختيار مكان النص.');
  const pageNumber = state.pendingTextPage || state.page;
  pageAnnotationList(pageNumber).push({
    type: 'text',
    text,
    x: state.pendingTextPoint.x,
    y: state.pendingTextPoint.y,
    size: Number($('#placed-text-size').value) || 16,
    color: $('#placed-text-color').value || '#243957',
  });
  $('#text-dialog').close();
  $('#placed-text').value = '';
  state.pendingTextPoint = null;
  state.pendingTextPage = null;
  redrawPageAnnotations(pageNumber);
  updateAnnotationControls();
  showToast('أُضيف النص. اضغط «حفظ التعديلات» لإضافته إلى PDF.');
}

function applyTheme(theme) {
  const selected = theme === 'dark' ? 'dark' : 'light';
  document.body.dataset.theme = selected;
  const button = $('#theme-toggle');
  if (button) {
    const dark = selected === 'dark';
    button.textContent = dark ? '☼' : '☾';
    button.title = dark ? 'الوضع الفاتح' : 'الوضع الداكن';
    button.setAttribute('aria-label', dark ? 'التبديل إلى الوضع الفاتح' : 'التبديل إلى الوضع الداكن');
    button.setAttribute('aria-pressed', dark ? 'true' : 'false');
  }
  try { localStorage.setItem('waraqa-theme', selected); } catch { /* Theme still works for this page. */ }
}

async function toggleFullscreen() {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await $('#reader-view').requestFullscreen();
  } catch (error) {
    console.error(error);
    showToast('لم يتمكن المتصفح من تفعيل ملء الشاشة.');
  }
}

function clearSignature() {
  const canvas = $('#signature-pad');
  canvas.getContext('2d').clearRect(0, 0, canvas.width, canvas.height);
  state.signatureHasInk = false;
}

function handleTool(tool) {
  if (tool === 'open') return $('#pdf-picker').click();
  if (tool === 'merge') return $('#merge-picker').click();
  if (tool === 'images') return $('#image-picker').click();
  if (tool === 'sign') return openModal('signature-dialog');
  if (tool === 'note') return openModal('note-dialog');
  if (tool === 'extract') return extractCurrentPage();
}

function openFilePicker() { $('#pdf-picker').click(); }

function wireSignaturePad() {
  const canvas = $('#signature-pad');
  const context = canvas.getContext('2d');
  context.lineWidth = 7;
  context.lineCap = 'round';
  context.lineJoin = 'round';
  context.strokeStyle = '#283f6c';
  const point = (event) => {
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((event.clientX - rect.left) / rect.width) * canvas.width,
      y: ((event.clientY - rect.top) / rect.height) * canvas.height,
    };
  };
  canvas.addEventListener('pointerdown', (event) => {
    event.preventDefault();
    canvas.setPointerCapture(event.pointerId);
    state.drawing = true;
    const p = point(event);
    context.beginPath();
    context.moveTo(p.x, p.y);
    context.lineTo(p.x + 0.01, p.y + 0.01);
    context.stroke();
    state.signatureHasInk = true;
  });
  canvas.addEventListener('pointermove', (event) => {
    if (!state.drawing) return;
    const p = point(event);
    context.lineTo(p.x, p.y);
    context.stroke();
  });
  const finish = () => { state.drawing = false; };
  canvas.addEventListener('pointerup', finish);
  canvas.addEventListener('pointercancel', finish);
  canvas.addEventListener('lostpointercapture', finish);
}

function wireEvents() {
  $('#sidebar-open').addEventListener('click', openFilePicker);
  $('#top-open').addEventListener('click', openFilePicker);
  $('#hero-open').addEventListener('click', openFilePicker);
  $$('[data-view]').forEach((button) => button.addEventListener('click', () => setView(button.dataset.view)));
  $$('.tool-card').forEach((button) => button.addEventListener('click', () => handleTool(button.dataset.tool)));
  $('#tools-grid-secondary').innerHTML = $('#tools-grid').innerHTML;
  $$('#tools-grid-secondary .tool-card').forEach((button) => button.addEventListener('click', () => handleTool(button.dataset.tool)));

  $('#pdf-picker').addEventListener('change', (event) => {
    const file = event.target.files?.[0];
    if (file) openFile(file);
    event.target.value = '';
  });
  $('#merge-picker').addEventListener('change', (event) => {
    const files = [...(event.target.files || [])];
    if (files.length) mergeFiles(files);
    event.target.value = '';
  });
  $('#image-picker').addEventListener('change', (event) => {
    const files = [...(event.target.files || [])];
    if (files.length) imagesToPdf(files);
    event.target.value = '';
  });

  $('#prev-page').addEventListener('click', () => changePage(state.page - 1));
  $('#next-page').addEventListener('click', () => changePage(state.page + 1));
  $('#page-number').addEventListener('change', (event) => changePage(event.target.value));
  $('#page-number').addEventListener('keydown', (event) => { if (event.key === 'Enter') event.target.blur(); });
  $('#zoom-out').addEventListener('click', () => changeZoom(-0.1));
  $('#zoom-in').addEventListener('click', () => changeZoom(0.1));
  $('#zoom-value').addEventListener('click', fitPage);
  $('#fit-page').addEventListener('click', fitPage);
  $('#rotate-page').addEventListener('click', () => {
    state.rotation = (state.rotation + 90) % 360;
    if (state.autoFit) fitPage();
    else rerenderVisiblePages();
  });
  $('#save-page').addEventListener('click', extractCurrentPage);
  $('#save-annotations').addEventListener('click', () => saveAnnotations({ download: true }));
  $('#download-pdf').addEventListener('click', () => {
    if (state.annotations.size) saveAnnotations({ download: true });
    else if (state.pdfBytes) downloadBytes(state.pdfBytes, state.currentName);
    else showToast('افتح ملف PDF أولًا.');
  });
  $('#draw-tool').addEventListener('click', () => setActiveTool('draw'));
  $('#highlight-tool').addEventListener('click', () => setActiveTool('highlight'));
  $('#text-tool').addEventListener('click', () => setActiveTool('text'));
  $('#erase-tool').addEventListener('click', () => setActiveTool('erase'));
  $('#shape-assist').addEventListener('click', () => {
    state.shapeAssist = !state.shapeAssist;
    updateAnnotationControls();
    showToast(state.shapeAssist ? 'ضبط الأشكال مفعّل.' : 'ضبط الأشكال متوقف؛ الرسم سيبقى حرًا.');
  });
  $('#annotation-color').addEventListener('input', (event) => {
    const colorTool = state.activeTool === 'highlight' ? 'highlight' : 'draw';
    state.colors[colorTool] = event.target.value;
  });
  $('#apply-placed-text').addEventListener('click', applyPlacedText);
  $('#placed-text').addEventListener('keydown', (event) => { if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') applyPlacedText(); });
  $('#theme-toggle').addEventListener('click', () => applyTheme(document.body.dataset.theme === 'dark' ? 'light' : 'dark'));
  $('#fullscreen-toggle').addEventListener('click', toggleFullscreen);
  document.addEventListener('fullscreenchange', () => {
    const active = Boolean(document.fullscreenElement);
    $('#fullscreen-toggle').setAttribute('aria-pressed', active ? 'true' : 'false');
    $('#fullscreen-toggle').title = active ? 'الخروج من ملء الشاشة' : 'ملء الشاشة';
  });
  $('#add-note').addEventListener('click', () => openModal('note-dialog'));
  $('#add-signature').addEventListener('click', () => openModal('signature-dialog'));
  $('#apply-note').addEventListener('click', applyNote);
  $('#apply-signature').addEventListener('click', applySignature);
  $('#clear-signature').addEventListener('click', clearSignature);
  $$('[data-close-dialog]').forEach((button) => button.addEventListener('click', () => $(`#${button.dataset.closeDialog}`).close()));
  $('#print-pdf').addEventListener('click', async () => {
    if (state.annotations.size) await saveAnnotations({ download: false });
    window.print();
  });
  $('#close-reader').addEventListener('click', () => setView('home'));
  $('#search-toggle').addEventListener('click', () => {
    $('#search-bar').hidden = !$('#search-bar').hidden;
    if (!$('#search-bar').hidden) $('#search-input').focus();
  });
  $('#search-close').addEventListener('click', () => { $('#search-bar').hidden = true; $('#search-input').value = ''; $('#search-status').textContent = ''; });
  $('#search-next').addEventListener('click', () => moveSearch(1));
  $('#search-prev').addEventListener('click', () => moveSearch(-1));
  $('#search-input').addEventListener('keydown', (event) => { if (event.key === 'Enter') searchDocument(true); });

  const dropZone = $('#drop-zone');
  for (const type of ['dragenter', 'dragover']) dropZone.addEventListener(type, (event) => { event.preventDefault(); dropZone.classList.add('drag-active'); });
  for (const type of ['dragleave', 'drop']) dropZone.addEventListener(type, (event) => { event.preventDefault(); dropZone.classList.remove('drag-active'); });
  dropZone.addEventListener('drop', (event) => {
    const file = [...(event.dataTransfer?.files || [])].find((entry) => entry.type === 'application/pdf' || entry.name.toLowerCase().endsWith('.pdf'));
    if (file) openFile(file);
    else showToast('أفلت ملف PDF لفتحه.');
  });
  document.addEventListener('dragover', (event) => event.preventDefault());
  document.addEventListener('drop', (event) => {
    if (dropZone.contains(event.target)) return;
    event.preventDefault();
    const file = [...(event.dataTransfer?.files || [])].find((entry) => entry.type === 'application/pdf' || entry.name.toLowerCase().endsWith('.pdf'));
    if (file) openFile(file);
  });

  window.addEventListener('keydown', (event) => {
    const target = event.target;
    const typing = target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target?.isContentEditable;
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'o') { event.preventDefault(); openFilePicker(); return; }
    if (typing || $('#reader-view').hidden || !state.pdfDoc) return;
    if (event.key === 'ArrowRight' || event.key === 'PageDown') { event.preventDefault(); changePage(state.page + 1); }
    if (event.key === 'ArrowLeft' || event.key === 'PageUp') { event.preventDefault(); changePage(state.page - 1); }
    if (event.key === '+' || event.key === '=') changeZoom(0.1);
    if (event.key === '-') changeZoom(-0.1);
    if (event.key === 'Escape') setView('home');
  });
  window.addEventListener('resize', () => {
    if (state.autoFit && state.pdfDoc && !$('#reader-view').hidden) fitPage();
  });
  $('#document-stage').addEventListener('scroll', scheduleCurrentPageUpdate, { passive: true });
  wireZoomGestures();
  wireSignaturePad();
}

wireEvents();
renderRecent();
try { applyTheme(localStorage.getItem('waraqa-theme') || 'light'); } catch { applyTheme('light'); }
loadPdfJs().catch(() => { /* Keep the workspace usable; show the reason when a PDF is opened. */ });
