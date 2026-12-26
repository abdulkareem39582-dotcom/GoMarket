export const CHAT_PHOTO_MAX_BYTES = 5 * 1024 * 1024;

const CHAT_PHOTO_EXTENSIONS = Object.freeze({
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp"
});

export async function validateChatPhoto(file, t = value => value, decodeImage = typeof createImageBitmap === "function" ? createImageBitmap : null) {
  if (!file || !CHAT_PHOTO_EXTENSIONS[file.type] || !Number.isFinite(file.size)
      || file.size <= 0 || file.size > CHAT_PHOTO_MAX_BYTES || typeof file.slice !== "function") {
    throw new Error(t("Choose a JPG, PNG or WebP image under 5 MB."));
  }

  const header = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  const jpeg = header[0] === 0xff && header[1] === 0xd8 && header[2] === 0xff;
  const png = header.length >= 8
    && [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((byte, index) => header[index] === byte);
  const webp = header.length >= 12
    && String.fromCharCode(...header.slice(0, 4)) === "RIFF"
    && String.fromCharCode(...header.slice(8, 12)) === "WEBP";
  const signatureMatches = (file.type === "image/jpeg" && jpeg)
    || (file.type === "image/png" && png)
    || (file.type === "image/webp" && webp);
  if (!signatureMatches) {
    throw new Error(t("This file does not match its image type. Choose a valid JPG, PNG or WebP image."));
  }

  if (decodeImage) {
    let bitmap;
    try {
      bitmap = await decodeImage(file);
      if (!bitmap?.width || !bitmap?.height) throw new Error("Invalid image dimensions.");
    } catch {
      throw new Error(t("This file is not a valid image. Choose a JPG, PNG or WebP image."));
    } finally {
      bitmap?.close?.();
    }
  }

  return CHAT_PHOTO_EXTENSIONS[file.type];
}
