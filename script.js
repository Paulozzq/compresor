const MAX_BYTES_DEFAULT = 1.2 * 1024 * 1024;

const fileInput = document.querySelector("#fileInput");
const dropzone = document.querySelector("#dropzone");
const compressButton = document.querySelector("#compressButton");
const targetSize = document.querySelector("#targetSize");
const maxSide = document.querySelector("#maxSide");
const result = document.querySelector("#result");
const preview = document.querySelector("#preview");
const originalSize = document.querySelector("#originalSize");
const compressedSize = document.querySelector("#compressedSize");
const saving = document.querySelector("#saving");
const downloadLink = document.querySelector("#downloadLink");
const statusText = document.querySelector("#status");

let selectedFile = null;
let objectUrl = null;

fileInput.addEventListener("change", () => {
  if (fileInput.files?.[0]) {
    setSelectedFile(fileInput.files[0]);
  }
});

compressButton.addEventListener("click", async () => {
  if (!selectedFile) return;

  compressButton.disabled = true;
  statusText.textContent = "Comprimiendo la foto...";

  try {
    const limitBytes = Number(targetSize.value) * 1024 * 1024 || MAX_BYTES_DEFAULT;
    const compressed = await compressImage(selectedFile, limitBytes, Number(maxSide.value));
    showResult(selectedFile, compressed.blob, compressed.width, compressed.height);
    statusText.textContent = compressed.blob.size <= limitBytes
      ? "Listo. La foto quedo debajo del tamano elegido."
      : "Listo. Esta imagen llego al limite practico de compresion.";
  } catch (error) {
    statusText.textContent = error.message || "No se pudo comprimir esa imagen.";
  } finally {
    compressButton.disabled = false;
  }
});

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
    setSelectedFile(file);
  }
});

function setSelectedFile(file) {
  if (!file.type.startsWith("image/")) {
    statusText.textContent = "Selecciona un archivo de imagen.";
    return;
  }

  selectedFile = file;
  compressButton.disabled = false;
  result.hidden = true;
  statusText.textContent = `${file.name} cargada. Puedes comprimirla ahora.`;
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

function showResult(originalFile, blob, width, height) {
  if (objectUrl) {
    URL.revokeObjectURL(objectUrl);
  }

  objectUrl = URL.createObjectURL(blob);
  const outputName = buildOutputName(originalFile.name);

  preview.src = objectUrl;
  originalSize.textContent = formatBytes(originalFile.size);
  compressedSize.textContent = `${formatBytes(blob.size)} - ${width} x ${height}px`;
  saving.textContent = `${Math.max(0, Math.round((1 - blob.size / originalFile.size) * 100))}%`;
  downloadLink.href = objectUrl;
  downloadLink.download = outputName;
  result.hidden = false;
}

function buildOutputName(name) {
  const cleanName = name.replace(/\.[^.]+$/, "").replace(/[^\w-]+/g, "-");
  return `${cleanName || "foto"}-compresor-inmac.jpg`;
}

function formatBytes(bytes) {
  if (bytes < 1024 * 1024) {
    return `${Math.round(bytes / 1024)} KB`;
  }

  return `${(bytes / 1024 / 1024).toFixed(2)} MB`;
}
