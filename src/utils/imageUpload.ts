export const MAX_UPLOAD_IMAGE_BYTES = 3 * 1024 * 1024; // 3 MB
export const MAX_UPLOAD_IMAGE_LABEL = '3 MB';
const SAFE_DIRECT_DATA_URL_LENGTH = 680_000;
const MAX_STORED_DATA_URL_LENGTH = 860_000;

interface ProcessImageOptions {
  maxDimension?: number;
  label?: string;
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Gagal membaca berkas gambar.'));
      }
    };
    reader.onerror = () => reject(new Error('Gagal membaca berkas gambar.'));
    reader.readAsDataURL(file);
  });
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Format gambar tidak dapat diproses oleh browser.'));
    img.src = src;
  });
}

function encodeCanvas(
  img: HTMLImageElement,
  width: number,
  height: number,
  mime: 'image/webp' | 'image/jpeg',
  quality: number,
): string {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Browser tidak mendukung pemrosesan gambar.');
  }
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  if (mime === 'image/jpeg') {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL(mime, quality);
}

/**
 * Validates and optimizes an uploaded image (up to 3 MB) so it preserves crisp visual quality
 * while staying safely within Cloud Firestore's 1 MiB document size ceiling.
 */
export async function processUploadedImage(
  file: File,
  options: ProcessImageOptions = {},
): Promise<string> {
  const label = options.label || 'Gambar';
  if (!file.type.startsWith('image/')) {
    throw new Error(`${label} harus berupa berkas gambar JPG, PNG, atau WebP (maks. ${MAX_UPLOAD_IMAGE_LABEL}).`);
  }
  if (file.size > MAX_UPLOAD_IMAGE_BYTES) {
    throw new Error(`${label} terlalu besar. Gunakan gambar JPG/PNG/WebP berukuran maksimal ${MAX_UPLOAD_IMAGE_LABEL}.`);
  }

  const rawDataUrl = await readFileAsDataUrl(file);
  if (rawDataUrl.length <= SAFE_DIRECT_DATA_URL_LENGTH) {
    return rawDataUrl;
  }

  const img = await loadImageElement(rawDataUrl);
  const naturalW = img.naturalWidth || img.width;
  const naturalH = img.naturalHeight || img.height;
  const initialMaxDim = options.maxDimension ?? 1600;

  const dimensionSteps = [
    initialMaxDim,
    Math.round(initialMaxDim * 0.8),
    Math.round(initialMaxDim * 0.62),
    800,
    640,
  ].filter((d, idx, arr) => d >= 320 && arr.indexOf(d) === idx);

  const qualitySteps = [0.86, 0.78, 0.7, 0.6, 0.5];

  let bestResult = '';
  for (const maxDim of dimensionSteps) {
    const scale = Math.min(1, maxDim / Math.max(naturalW, naturalH, 1));
    const targetW = Math.max(1, Math.round(naturalW * scale));
    const targetH = Math.max(1, Math.round(naturalH * scale));

    for (const quality of qualitySteps) {
      const webpUrl = encodeCanvas(img, targetW, targetH, 'image/webp', quality);
      const jpegUrl = encodeCanvas(img, targetW, targetH, 'image/jpeg', quality);
      const candidate =
        webpUrl.startsWith('data:image/webp') && webpUrl.length < jpegUrl.length
          ? webpUrl
          : jpegUrl;

      if (!bestResult || candidate.length < bestResult.length) {
        bestResult = candidate;
      }
      if (candidate.length <= MAX_STORED_DATA_URL_LENGTH) {
        return candidate;
      }
    }
  }

  if (bestResult && bestResult.length <= 930_000) {
    return bestResult;
  }

  throw new Error(
    `${label} tetap melebihi kapasitas simpan setelah optimasi. Coba unggah gambar dengan resolusi sedikit lebih kecil (maks. ${MAX_UPLOAD_IMAGE_LABEL}).`,
  );
}
