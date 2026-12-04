const MAX_DIMENSION = 1920;
const WEBP_QUALITY = 0.82;

function canvasToWebP(canvas) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("WebP conversion failed"))),
      "image/webp",
      WEBP_QUALITY
    );
  });
}

/**
 * Shrink listing photos in the browser before they are sent to Supabase.
 * If decoding or WebP conversion is unsupported, keep the original file.
 */
export async function optimizeListingImage(file) {
  if (!(file instanceof File) || !file.type.startsWith("image/")) return file;
  if (typeof createImageBitmap !== "function") return file;

  let bitmap;
  try {
    bitmap = await createImageBitmap(file);
    const scale = Math.min(1, MAX_DIMENSION / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));

    // Avoid re-encoding already-small WebP images.
    if (file.type === "image/webp" && scale === 1 && file.size <= 350 * 1024) {
      return file;
    }

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d", { alpha: false });
    if (!context) return file;

    context.drawImage(bitmap, 0, 0, width, height);
    const blob = await canvasToWebP(canvas);

    // Never replace a good original with a larger converted image.
    if (blob.size >= file.size) return file;

    const baseName = file.name.replace(/\.[^.]+$/, "") || "listing-photo";
    return new File([blob], `${baseName}.webp`, {
      type: "image/webp",
      lastModified: Date.now()
    });
  } catch (error) {
    console.warn("Listing photo optimization skipped; using original:", error);
    return file;
  } finally {
    bitmap?.close?.();
  }
}
