import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { CHAT_PHOTO_MAX_BYTES, validateChatPhoto } from "../src/lib/chat-photo.js";

function photo(type, bytes) {
  return new Blob([Uint8Array.from(bytes)], { type });
}

const signatures = [
  ["image/jpeg", "jpg", [0xff, 0xd8, 0xff, 0xdb]],
  ["image/png", "png", [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]],
  ["image/webp", "webp", [0x52, 0x49, 0x46, 0x46, 0x00, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50]]
];

for (const [mime, extension, signature] of signatures) {
  test("valid " + mime + " files with matching magic bytes are accepted", async () => {
    const result = await validateChatPhoto(photo(mime, signature), value => value, async () => ({
      width: 64,
      height: 64,
      close() {}
    }));
    assert.equal(result, extension);
  });
}

test("a MIME type cannot disguise a file with a different signature", async () => {
  await assert.rejects(
    validateChatPhoto(photo("image/jpeg", signatures[1][2]), value => value, null),
    /does not match its image type/
  );
});

test("empty, unsupported and oversized files are rejected", async () => {
  await assert.rejects(validateChatPhoto(photo("image/jpeg", []), value => value, null), /under 5 MB/);
  await assert.rejects(validateChatPhoto(photo("application/pdf", [0x25, 0x50, 0x44, 0x46]), value => value, null), /under 5 MB/);
  const oversized = {
    type: "image/jpeg",
    size: CHAT_PHOTO_MAX_BYTES + 1,
    slice() { throw new Error("Oversized files should be rejected before reading bytes."); }
  };
  await assert.rejects(validateChatPhoto(oversized, value => value, null), /under 5 MB/);
});

test("invalid image decoding is rejected and the bitmap is closed", async () => {
  let closed = false;
  await assert.rejects(
    validateChatPhoto(photo("image/png", signatures[1][2]), value => value, async () => ({
      width: 0,
      height: 0,
      close() { closed = true; }
    })),
    /not a valid image/
  );
  assert.equal(closed, true);
});

test("valid signature checks still work when createImageBitmap is unavailable", async () => {
  const result = await validateChatPhoto(photo("image/png", signatures[1][2]), value => value, null);
  assert.equal(result, "png");
});

test("listing photo selection validates signatures and image decoding before upload", async () => {
  const app = await readFile(new URL("../src/App.jsx", import.meta.url), "utf8");
  assert.match(app, /import \{ validateChatPhoto \} from "\.\/lib\/chat-photo\.js"/);
  assert.match(app, /await validateChatPhoto\(file, ui\)/);
  assert.match(app, /photoSelectionRequestRef/);
  assert.match(app, /Only valid JPG, PNG or WebP photos up to 5 MB are allowed/);
});
