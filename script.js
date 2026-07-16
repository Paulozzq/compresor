const MAX_BYTES_DEFAULT = 1.2 * 1024 * 1024;
const SUPPORTED_DOCUMENT_EXTENSIONS = new Set([
  "pdf",
  "doc",
  "docx",
  "xls",
  "xlsx",
  "ppt",
  "pptx",
  "txt",
  "csv",
]);

const imageTab = document.querySelector("#imageTab");
const documentTab = document.querySelector("#documentTab");
const imagePanel = document.querySelector("#imagePanel");
const documentPanel = document.querySelector("#documentPanel");
const imageInput = document.querySelector("#imageInput");
const documentInput = document.querySelector("#documentInput");
const imageDropzone = document.querySelector("#imageDropzone");
const documentDropzone = document.querySelector("#documentDropzone");
const imageCompressButton = document.querySelector("#imageCompressButton");
const documentCompressButton = document.querySelector("#documentCompressButton");
const targetSize = document.querySelector("#targetSize");
const documentTargetSize = document.querySelector("#documentTargetSize");
const maxSide = document.querySelector("#maxSide");
const imageResult = document.querySelector("#imageResult");
const documentResult = document.querySelector("#documentResult");
const preview = document.querySelector("#preview");
const originalSize = document.querySelector("#originalSize");
const compressedSize = document.querySelector("#compressedSize");
const saving = document.querySelector("#saving");
const downloadLink = document.querySelector("#downloadLink");
const documentOriginalSize = document.querySelector("#documentOriginalSize");
const documentCompressedSize = document.querySelector("#documentCompressedSize");
const documentSaving = document.querySelector("#documentSaving");
const documentDownloadLink = document.querySelector("#documentDownloadLink");
const documentExtension = document.querySelector("#documentExtension");
const statusText = document.querySelector("#status");

let selectedImage = null;
let selectedDocument = null;
let imageObjectUrl = null;
let documentObjectUrl = null;

imageTab.addEventListener("click", () => setActiveTab("image"));
documentTab.addEventListener("click", () => setActiveTab("document"));

imageInput.addEventListener("change", () => {
  if (imageInput.files?.[0]) {
    setSelectedImage(imageInput.files[0]);
  }
});

documentInput.addEventListener("change", () => {
  if (documentInput.files?.[0]) {
    setSelectedDocument(documentInput.files[0]);
  }
});

imageCompressButton.addEventListener("click", async () => {
  if (!selectedImage) return;

  imageCompressButton.disabled = true;
  statusText.textContent = "Comprimiendo la foto...";

  try {
    const limitBytes = Number(targetSize.value) * 1024 * 1024 || MAX_BYTES_DEFAULT;
    const compressed = await compressImage(selectedImage, limitBytes, Number(maxSide.value));
    showImageResult(selectedImage, compressed.blob, compressed.width, compressed.height);
    statusText.textContent =
      compressed.blob.size <= limitBytes
        ? "Listo. La foto quedo debajo del tamano elegido."
        : "Listo. Esta imagen llego al limite practico de compresion.";
  } catch (error) {
    statusText.textContent = error.message || "No se pudo comprimir esa imagen.";
  } finally {
    imageCompressButton.disabled = false;
  }
});

documentCompressButton.addEventListener("click", async () => {
  if (!selectedDocument) return;

  documentCompressButton.disabled = true;
  statusText.textContent = "Comprimiendo el archivo...";

  try {
    const limitBytes = Number(documentTargetSize.value) * 1024 * 1024;
    const blob = await compressDocument(selectedDocument);
    showDocumentResult(selectedDocument, blob);
    statusText.textContent =
      blob.size <= limitBytes
        ? "Listo. El archivo quedo debajo del tamano elegido."
        : "Listo. Este archivo llego al limite practico de compresion.";
  } catch (error) {
    statusText.textContent = error.message || "No se pudo comprimir ese archivo.";
  } finally {
    documentCompressButton.disabled = false;
  }
});

bindDropzone(imageDropzone, setSelectedImage);
bindDropzone(documentDropzone, setSelectedDocument);

function setActiveTab(mode) {
  const isImage = mode === "image";

  imageTab.classList.toggle("is-active", isImage);
  documentTab.classList.toggle("is-active", !isImage);
  imageTab.setAttribute("aria-selected", String(isImage));
  documentTab.setAttribute("aria-selected", String(!isImage));
  imagePanel.hidden = !isImage;
  documentPanel.hidden = isImage;
  imageResult.hidden = !isImage || !imageObjectUrl;
  documentResult.hidden = isImage || !documentObjectUrl;
  statusText.textContent = "";
}

function bindDropzone(dropzone, onFile) {
  ["dragenter", "dragover"].forEach((eventName) => {
    dropzone.addEventListener(eventName, (event) => {
      event.preventDefault();
      dropzone.classList.add("is-dragover");
    });
  });

  ["dragleave", "drop"].forEach((eventName) => {
    dropzone.addEventListener(eventName, (event) => {
      event.preventDefault();
      dropzone.classList.remove("is-dragover");
    });
  });

  dropzone.addEventListener("drop", (event) => {
    const file = event.dataTransfer?.files?.[0];
    if (file) {
      onFile(file);
    }
  });
}

function setSelectedImage(file) {
  if (!file.type.startsWith("image/")) {
    statusText.textContent = "Selecciona un archivo de imagen.";
    return;
  }

  selectedImage = file;
  imageCompressButton.disabled = false;
  imageResult.hidden = true;
  statusText.textContent = `${file.name} cargada. Puedes comprimirla ahora.`;
}

function setSelectedDocument(file) {
  if (!isSupportedDocument(file)) {
    statusText.textContent = "Selecciona un PDF, Word, Excel, PowerPoint, TXT o CSV.";
    return;
  }

  selectedDocument = file;
  documentCompressButton.disabled = false;
  documentResult.hidden = true;
  statusText.textContent = `${file.name} cargado. Puedes comprimirlo ahora.`;
}

function isSupportedDocument(file) {
  const extension = getExtension(file.name);
  return SUPPORTED_DOCUMENT_EXTENSIONS.has(extension);
}

async function compressImage(file, limitBytes, initialMaxSide) {
  const bitmap = await createImageBitmap(file);
  let sourceCanvas = drawToCanvas(bitmap, initialMaxSide);
  let bestBlob = null;
  let bestWidth = sourceCanvas.width;
  let bestHeight = sourceCanvas.height;

  for (let resizePass = 0; resizePass < 8; resizePass += 1) {
    const blob = await findBestJpeg(sourceCanvas, limitBytes);

    if (!bestBlob || blob.size < bestBlob.size) {
      bestBlob = blob;
      bestWidth = sourceCanvas.width;
      bestHeight = sourceCanvas.height;
    }

    if (blob.size <= limitBytes) {
      return { blob, width: sourceCanvas.width, height: sourceCanvas.height };
    }

    if (Math.max(sourceCanvas.width, sourceCanvas.height) <= 420) {
      break;
    }

    const nextWidth = Math.max(1, Math.round(sourceCanvas.width * 0.82));
    const nextHeight = Math.max(1, Math.round(sourceCanvas.height * 0.82));
    sourceCanvas = resizeCanvas(sourceCanvas, nextWidth, nextHeight);
  }

  return { blob: bestBlob, width: bestWidth, height: bestHeight };
}

function drawToCanvas(bitmap, maxLength) {
  const scale = Math.min(1, maxLength / Math.max(bitmap.width, bitmap.height));
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;

  const context = canvas.getContext("2d", { alpha: false });
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, width, height);
  context.drawImage(bitmap, 0, 0, width, height);
  return canvas;
}

function resizeCanvas(sourceCanvas, width, height) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;

  const context = canvas.getContext("2d", { alpha: false });
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, width, height);
  context.drawImage(sourceCanvas, 0, 0, width, height);
  return canvas;
}

async function findBestJpeg(canvas, limitBytes) {
  let low = 0.35;
  let high = 0.94;
  let bestUnderLimit = null;
  let smallest = null;

  for (let i = 0; i < 9; i += 1) {
    const quality = (low + high) / 2;
    const blob = await canvasToBlob(canvas, quality);

    if (!smallest || blob.size < smallest.size) {
      smallest = blob;
    }

    if (blob.size <= limitBytes) {
      bestUnderLimit = blob;
      low = quality;
    } else {
      high = quality;
    }
  }

  return bestUnderLimit || smallest;
}

function canvasToBlob(canvas, quality) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error("El navegador no pudo crear la foto comprimida."));
      },
      "image/jpeg",
      quality
    );
  });
}

async function compressDocument(file) {
  if (!("CompressionStream" in window)) {
    throw new Error("Tu navegador no soporta compresion de archivos. Prueba con Chrome, Edge o un navegador moderno.");
  }

  const stream = file.stream().pipeThrough(new CompressionStream("gzip"));
  return new Response(stream).blob();
}

function showImageResult(originalFile, blob, width, height) {
  if (imageObjectUrl) {
    URL.revokeObjectURL(imageObjectUrl);
  }

  imageObjectUrl = URL.createObjectURL(blob);
  const outputName = buildOutputName(originalFile.name);

  preview.src = imageObjectUrl;
  originalSize.textContent = formatBytes(originalFile.size);
  compressedSize.textContent = `${formatBytes(blob.size)} - ${width} x ${height}px`;
  saving.textContent = `${Math.max(0, Math.round((1 - blob.size / originalFile.size) * 100))}%`;
  downloadLink.href = imageObjectUrl;
  downloadLink.download = outputName;
  imageResult.hidden = false;
  documentResult.hidden = true;
}

function showDocumentResult(originalFile, blob) {
  if (documentObjectUrl) {
    URL.revokeObjectURL(documentObjectUrl);
  }

  documentObjectUrl = URL.createObjectURL(blob);
  const extension = getExtension(originalFile.name).toUpperCase();

  documentExtension.textContent = extension || "FILE";
  documentOriginalSize.textContent = formatBytes(originalFile.size);
  documentCompressedSize.textContent = formatBytes(blob.size);
  documentSaving.textContent = `${Math.max(0, Math.round((1 - blob.size / originalFile.size) * 100))}%`;
  documentDownloadLink.href = documentObjectUrl;
  documentDownloadLink.download = `${originalFile.name}.gz`;
  documentResult.hidden = false;
  imageResult.hidden = true;
}

function buildOutputName(name) {
  const cleanName = name.replace(/\.[^.]+$/, "").replace(/[^\w-]+/g, "-");
  return `${cleanName || "foto"}-compresor-inmac.jpg`;
}

function getExtension(name) {
  return name.includes(".") ? name.split(".").pop().toLowerCase() : "";
}

function formatBytes(bytes) {
  if (bytes < 1024 * 1024) {
    return `${Math.round(bytes / 1024)} KB`;
  }

  return `${(bytes / 1024 / 1024).toFixed(2)} MB`;
}
