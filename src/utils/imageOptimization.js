const MAX_DIMENSION = 1920;
const WEBP_QUALITY = 0.82;
const THUMBNAIL_MAX_DIMENSION = 480;
const THUMBNAIL_QUALITY = 0.68;

function canvasToWebP(canvas, quality) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("WebP conversion failed"))),
      "image/webp",
      quality
    );
  });
}

async function createWebPVariant(file, maxDimension, quality) {
  if (!(file instanceof File) || !file.type.startsWith("image/")) return null;
  if (typeof createImageBitmap !== "function") return null;

  let bitmap;
  try {
    bitmap = await createImageBitmap(file);
    const scale = Math.min(1, maxDimension / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d", { alpha: false });
    if (!context) return null;

    context.drawImage(bitmap, 0, 0, width, height);
    const blob = await canvasToWebP(canvas, quality);
    const baseName = file.name.replace(/\.[^.]+$/, "") || "listing-photo";
    return new File([blob], `${baseName}.webp`, {
      type: "image/webp",
      lastModified: Date.now()
    });
  } catch (error) {
    console.warn("Listing image variant could not be created:", error);
    return null;
  } finally {
    bitmap?.close?.();
  }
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

    if (file.type === "image/webp" && scale === 1 && file.size <= 350 * 1024) {
      return file;
    }

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d", { alpha: false });
    if (!context) return file;

    context.drawImage(bitmap, 0, 0, width, height);
    const blob = await canvasToWebP(canvas, WEBP_QUALITY);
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

/** Create a compact WebP used only in homepage listing cards. */
export async function createListingThumbnail(file) {
  const thumbnail = await createWebPVariant(file, THUMBNAIL_MAX_DIMENSION, THUMBNAIL_QUALITY);
  if (!thumbnail || thumbnail.size >= file.size) return null;
  return thumbnail;
}

/**
 * Return a thumbnail URL for newly uploaded photos. Existing listings keep
 * using their original photo URL until a thumbnail is created for them.
 */
export function getListingThumbnailUrl(photoUrl) {
  if (typeof photoUrl !== "string" || !photoUrl) return photoUrl;
  try {
    const url = new URL(photoUrl);
    const marker = "-full-";
    const markerIndex = url.pathname.lastIndexOf(marker);
    if (markerIndex < 0) return photoUrl;

    const slashIndex = url.pathname.lastIndexOf("/");
    const folder = url.pathname.slice(0, slashIndex + 1);
    const fileKey = url.pathname.slice(slashIndex + 1, markerIndex);
    url.pathname = `${folder}${fileKey}-thumb.webp`;
    return url.toString();
  } catch {
    return photoUrl;
  }
}
