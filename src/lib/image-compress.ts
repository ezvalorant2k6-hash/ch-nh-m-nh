"use client";

export interface CompressImageOptions {
  maxDimension?: number;
  quality?: number;
}

function loadImageElement(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = (err) => {
      URL.revokeObjectURL(url);
      reject(err);
    };
    img.src = url;
  });
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  mimeType: string,
  quality: number
): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), mimeType, quality);
  });
}

/**
 * Nén và thu nhỏ ảnh ngay trên trình duyệt trước khi upload lên server/Storage.
 * Mặc định ưu tiên WebP (maxDimension: 1000, quality: 0.8) để tiết kiệm dung lượng Free Tier.
 */
export async function compressImageFile(
  file: File,
  options: CompressImageOptions = {}
): Promise<File> {
  if (typeof window === "undefined") return file;
  if (!file.type.startsWith("image/") || file.type === "image/gif") {
    return file;
  }

  const maxDimension = options.maxDimension ?? 1000;
  const quality = options.quality ?? 0.8;

  let bitmap: ImageBitmap | null = null;
  try {
    let srcWidth = 0;
    let srcHeight = 0;
    let drawable: CanvasImageSource;

    if (typeof createImageBitmap === "function") {
      bitmap = await createImageBitmap(file);
      srcWidth = bitmap.width;
      srcHeight = bitmap.height;
      drawable = bitmap;
    } else {
      const img = await loadImageElement(file);
      srcWidth = img.naturalWidth;
      srcHeight = img.naturalHeight;
      drawable = img;
    }

    if (!srcWidth || !srcHeight) return file;

    const longestSide = Math.max(srcWidth, srcHeight);
    const scale = longestSide > maxDimension ? maxDimension / longestSide : 1;
    const targetWidth = Math.max(1, Math.round(srcWidth * scale));
    const targetHeight = Math.max(1, Math.round(srcHeight * scale));

    // Nếu ảnh đã nhỏ hơn ngưỡng chiều dài và nhẹ hơn 100 KB (đã là WebP) thì giữ nguyên
    if (scale === 1 && file.type === "image/webp" && file.size <= 100 * 1024) {
      return file;
    }

    const canvas = document.createElement("canvas");
    canvas.width = targetWidth;
    canvas.height = targetHeight;

    const ctx = canvas.getContext("2d");
    if (!ctx) return file;

    ctx.drawImage(drawable, 0, 0, targetWidth, targetHeight);

    // Ưu tiên định dạng WebP để giảm dung lượng tối đa, fallback sang JPEG nếu trình duyệt không hỗ trợ
    let blob = await canvasToBlob(canvas, "image/webp", quality);
    let outputMime = "image/webp";
    let outputExt = "webp";

    if (!blob || blob.type !== "image/webp") {
      blob = await canvasToBlob(canvas, "image/jpeg", quality);
      outputMime = "image/jpeg";
      outputExt = "jpg";
    }

    if (!blob || (blob.size >= file.size && file.type === outputMime)) {
      return file;
    }

    const baseName = file.name.replace(/\.[^.]+$/, "") || "image";
    return new File([blob], `${baseName}.${outputExt}`, {
      type: outputMime,
      lastModified: Date.now(),
    });
  } catch {
    return file;
  } finally {
    bitmap?.close();
  }
}
