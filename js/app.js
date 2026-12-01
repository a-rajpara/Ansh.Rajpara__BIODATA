import * as pdfjsLib from "../pdfjs/build/pdf.mjs";

pdfjsLib.GlobalWorkerOptions.workerSrc =
  "../pdfjs/build/pdf.worker.mjs";

// Document configuration
const CONFIG = {
  title: "Ansh Rajpara-Biodata",
  file: "assets/sample.pdf",
  version: "1"
};

// Elements
const $ = id => document.getElementById(id);

const elements = {
  title: $("document-title"),
  lastUpdated: $("last-updated"),
  area: $("document-area"),
  pages: $("pdf-pages"),
  loading: $("loading-message"),
  empty: $("empty-message"),
  error: $("error-message"),
  errorDetails: $("error-details"),
  pageNumber: $("page-number"),
  pageCount: $("page-count"),
  prev: $("prev-page"),
  next: $("next-page"),
  zoomIn: $("zoom-in"),
  zoomOut: $("zoom-out"),
  zoomLevel: $("zoom-level"),
  fitWidth: $("fit-width"),
  fullscreen: $("fullscreen-btn"),
  localPdf: $("local-pdf")
};

// Viewer state
let pdfDocument = null;
let currentPage = 1;
let zoom = 1;
let fitWidthMode = true;
let currentFileUrl = null;
let renderTasks = [];

// Initial configuration
elements.title.textContent = CONFIG.title;
elements.lastUpdated.textContent = "Online document";

const getDocumentUrl = () => {
  const url = new URL(CONFIG.file, location.href);
  url.searchParams.set("v", CONFIG.version);
  return url.href;
};

// Loading and error messages
function showLoading() {
  elements.loading.hidden = false;
  elements.empty.hidden = true;
  elements.error.hidden = true;
  elements.pages.replaceChildren();
}

function showError(message) {
  elements.loading.hidden = true;
  elements.empty.hidden = true;
  elements.error.hidden = false;
  elements.errorDetails.textContent = message;
}

function showEmpty() {
  elements.loading.hidden = true;
  elements.error.hidden = true;
  elements.empty.hidden = false;
  elements.pages.replaceChildren();
}

// Cancel unfinished rendering
function cancelRendering() {
  renderTasks.forEach(task => task.cancel());
  renderTasks = [];
}

// Render one page
async function renderPage(pageNumber) {
  if (!pdfDocument) return;

  const page = await pdfDocument.getPage(pageNumber);

  const baseViewport = page.getViewport({ scale: 1 });

  const availableWidth =
    elements.area.clientWidth -
    (window.innerWidth <= 768 ? 12 : 40);

  const scale = fitWidthMode
    ? Math.min(availableWidth / baseViewport.width, 2)
    : zoom;

  const viewport = page.getViewport({ scale });
  const annotations = await page.getAnnotations();
  const linkAnnotations = annotations.filter(annotation =>
  annotation.subtype === "Link" &&
  (annotation.url || annotation.unsafeUrl));

  const outputScale = Math.min(window.devicePixelRatio || 1, 2);

  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d");

  canvas.width = Math.floor(viewport.width * outputScale);
  canvas.height = Math.floor(viewport.height * outputScale);

  canvas.style.width = `${viewport.width}px`;
  canvas.style.height = `${viewport.height}px`;

  const wrapper = document.createElement("div");
  wrapper.className = "pdf-page";
  wrapper.dataset.page = pageNumber;

  wrapper.appendChild(canvas);
  
// Create a layer for clickable PDF links
  const annotationLayer = document.createElement("div");
  annotationLayer.className = "annotation-layer";
  
  wrapper.style.position = "relative";

  annotationLayer.style.position = "absolute";
  annotationLayer.style.top = "0";
  annotationLayer.style.left = "0";
  annotationLayer.style.width = `${viewport.width}px`;
  annotationLayer.style.height = `${viewport.height}px`;
  annotationLayer.style.pointerEvents = "none";

  wrapper.appendChild(annotationLayer);

// Add clickable external links
  for (const annotation of linkAnnotations) {
  const url = annotation.url || annotation.unsafeUrl;

  if (!url || !annotation.rect) continue;

  let parsedUrl;

  try {
    parsedUrl = new URL(url);
  } catch {
    continue;
  }

  if (!["http:", "https:", "mailto:"].includes(parsedUrl.protocol)) {
    continue;
  }

  const [x1, y1, x2, y2] = annotation.rect;
const [a, b, c, d, e, f] = viewport.transform;

const transformPoint = (x, y) => [
  a * x + c * y + e,
  b * x + d * y + f
];

const points = [
  transformPoint(x1, y1),
  transformPoint(x2, y1),
  transformPoint(x1, y2),
  transformPoint(x2, y2)
];

const rect = [
  Math.min(...points.map(p => p[0])),
  Math.min(...points.map(p => p[1])),
  Math.max(...points.map(p => p[0])),
  Math.max(...points.map(p => p[1]))
];

  const link = document.createElement("a");
  link.href = url;
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  link.style.position = "absolute";
  link.style.left = `${Math.min(rect[0], rect[2])}px`;
  link.style.top = `${Math.min(rect[1], rect[3])}px`;
  link.style.width = `${Math.abs(rect[2] - rect[0])}px`;
  link.style.height = `${Math.abs(rect[3] - rect[1])}px`;
  link.style.pointerEvents = "auto";
  link.style.cursor = "pointer";

  annotationLayer.appendChild(link);
}

  const existing = elements.pages.querySelector(
    `[data-page="${pageNumber}"]`
  );

  if (existing) {
    existing.replaceWith(wrapper);
  } else {
    elements.pages.appendChild(wrapper);
  }

  const task = page.render({
    canvasContext: context,
    viewport,
    transform: outputScale !== 1
      ? [outputScale, 0, 0, outputScale, 0, 0]
      : null
  });

  renderTasks.push(task);

  try {
    await task.promise;
  } catch (error) {
    if (error.name !== "RenderingCancelledException") {
      throw error;
    }
  }
}

// Render all document pages
async function renderDocument() {
  if (!pdfDocument) return;

  cancelRendering();
  elements.pages.replaceChildren();

  for (let page = 1; page <= pdfDocument.numPages; page++) {
    await renderPage(page);
  }

  updateControls();
}

// Update toolbar
function updateControls() {
  elements.pageNumber.value = currentPage;
  elements.pageCount.textContent = pdfDocument?.numPages ?? "–";

  elements.prev.disabled = !pdfDocument || currentPage <= 1;
  elements.next.disabled =
    !pdfDocument || currentPage >= pdfDocument.numPages;

  elements.zoomIn.disabled = !pdfDocument;
  elements.zoomOut.disabled = !pdfDocument;
  elements.fitWidth.disabled = !pdfDocument;

  elements.zoomLevel.textContent =
    `${Math.round(zoom * 100)}%`;
}

// Navigate to page
function goToPage(number) {
  if (!pdfDocument) return;

  currentPage = Math.max(
    1,
    Math.min(pdfDocument.numPages, number)
  );

  const page = elements.pages.querySelector(
    `[data-page="${currentPage}"]`
  );

  if (page) {
    elements.area.scrollTo({
      top: page.offsetTop - elements.pages.offsetTop,
      behavior: "smooth"
    });
  }

  updateControls();
}

// Load PDF
async function loadPDF(source, isLocal = false) {
  showLoading();
  cancelRendering();

  try {
    if (currentFileUrl?.startsWith("blob:")) {
      URL.revokeObjectURL(currentFileUrl);
    }

    currentFileUrl = isLocal
      ? URL.createObjectURL(source)
      : source;

    const loadingTask = pdfjsLib.getDocument({url: currentFileUrl});

    pdfDocument = await loadingTask.promise;

    currentPage = 1;
    zoom = 1;
    fitWidthMode = true;

    elements.loading.hidden = true;
    elements.empty.hidden = true;
    elements.error.hidden = true;

    await renderDocument();

    // Analytics event placeholder
    console.info("Document successfully loaded:", {
      pages: pdfDocument.numPages,
      local: isLocal
    });

  } catch (error) {
    console.error("PDF loading error:", error);
    pdfDocument = null;
    showError(
      "The document could not be opened. Please check the PDF file."
    );
  }
}

// Navigation
elements.prev.addEventListener("click", () => {
  goToPage(currentPage - 1);
});

elements.next.addEventListener("click", () => {
  goToPage(currentPage + 1);
});

elements.pageNumber.addEventListener("change", () => {
  goToPage(Number(elements.pageNumber.value));
});

// Zoom
elements.zoomIn.addEventListener("click", async () => {
  fitWidthMode = false;
  zoom = Math.min(zoom + 0.15, 3);
  await renderDocument();
});

elements.zoomOut.addEventListener("click", async () => {
  fitWidthMode = false;
  zoom = Math.max(zoom - 0.15, 0.4);
  await renderDocument();
});

elements.fitWidth.addEventListener("click", async () => {
  fitWidthMode = true;
  await renderDocument();
});

// Full screen
elements.fullscreen.addEventListener("click", async () => {
  if (!document.fullscreenElement) {
    await elements.area.requestFullscreen();
  } else {
    await document.exitFullscreen();
  }
});

// Local PDF selection
elements.localPdf.addEventListener("change", event => {
  const file = event.target.files[0];

  if (file) {
    loadPDF(file, true);
  }
});

// Re-render on resizing
let resizeTimer;

window.addEventListener("resize", () => {
  clearTimeout(resizeTimer);

  resizeTimer = setTimeout(() => {
    if (pdfDocument) renderDocument();
  }, 250);
});

// Start viewer
async function startViewer() {
  showLoading();

  try {
    const response = await fetch(getDocumentUrl(), {
      method: "HEAD"
    });

    if (!response.ok) {
      showEmpty();
      return;
    }

    await loadPDF(getDocumentUrl());

  } catch {
    showEmpty();
  }
}

updateControls();
startViewer();