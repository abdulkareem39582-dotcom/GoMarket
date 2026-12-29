import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const componentPaths = [
  "App.jsx",
  "Messages.jsx",
  "ReportListing.jsx",
  "SellerProfile.jsx",
  "AdminDashboard.jsx",
  "MyAdRow.js",
  "SupportCenter.jsx",
  "Auth.jsx"
];

function escapeRegExp(value) {
  return value.replace(/[.*+?^\u0024{}()|[\]\\]/g, "\\$&");
}

function localeSections(dictionary) {
  const markers = [...dictionary.matchAll(
    /Object\.assign\(words\.(EN|KA|RU),\s*\{|^\s*(EN|KA|RU):\s*\{/gm
  )].map(match => ({
    index: match.index,
    locale: match[1] || match[2]
  }));

  const sections = { EN: [], KA: [], RU: [] };
  for (let index = 0; index < markers.length; index += 1) {
    const marker = markers[index];
    const end = markers[index + 1]?.index ?? dictionary.length;
    sections[marker.locale].push(dictionary.slice(marker.index, end));
  }
  return Object.fromEntries(
    Object.entries(sections).map(([locale, parts]) => [locale, parts.join("\n")])
  );
}

test("core marketplace, chat, seller and moderation UI has Georgian and Russian translations", async () => {
  const dictionary = await readFile(new URL("../src/i18n.js", import.meta.url), "utf8");
  const locales = localeSections(dictionary);

  for (const file of componentPaths) {
    const source = await readFile(new URL("../src/" + file, import.meta.url), "utf8");
    const keys = new Set(
      [...source.matchAll(/\b(?:t|ui|tr)\("((?:[^"\\]|\\.)*)"\)/g)]
        .map(match => match[1])
    );

    for (const key of keys) {
      const mapping = new RegExp(\`"\${escapeRegExp(key)}"\\s*:\`);
      assert.match(locales.KA, mapping, \`Missing Georgian translation in \${file}: \${key}\`);
      assert.match(locales.RU, mapping, \`Missing Russian translation in \${file}: \${key}\`);
    }
  }
});

test("authentication copy keeps aligned English, Georgian and Russian entries", async () => {
  const source = await readFile(new URL("../src/Auth.jsx", import.meta.url), "utf8");
  const dictionary = await readFile(new URL("../src/i18n.js", import.meta.url), "utf8");
  const locales = localeSections(dictionary);
  const arrays = {};

  for (const locale of ["EN", "KA", "RU"]) {
    const match = source.match(new RegExp(\`^\${locale}: \\\\[(.*?)\\\\]\`, "m"));
    assert.ok(match, \`Missing \${locale} authentication translations\`);
    arrays[locale] = [...match[1].matchAll(/"((?:[^"\\]|\\.)*)"/g)]
      .map(entry => entry[1]);
  }

  assert.equal(arrays.KA.length, arrays.EN.length, "Georgian authentication copy must align with English");
  assert.equal(arrays.RU.length, arrays.EN.length, "Russian authentication copy must align with English");
  for (const locale of ["KA", "RU"]) {
    assert.ok(arrays[locale].every(value => value.trim().length > 0), \`\${locale} authentication entries must not be empty\`);
  }

  const authTextKeys = new Set(
    [...source.matchAll(/authText\("((?:[^"\\]|\\.)*)"\)/g)]
      .map(entry => entry[1])
  );
  for (const key of authTextKeys) {
    const mapping = new RegExp(\`"\${escapeRegExp(key)}"\\s*:\`);
    assert.match(locales.KA, mapping, \`Missing Georgian authentication message: \${key}\`);
    assert.match(locales.RU, mapping, \`Missing Russian authentication message: \${key}\`);
  }
});
