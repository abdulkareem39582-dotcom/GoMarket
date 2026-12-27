import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const backupScript = await readFile(
  new URL("../scripts/backup-storage.ps1", import.meta.url),
  "utf8",
).catch((error) => {
  if (error.code === "ENOENT") return null;
  throw error;
});

// Keep this focused PR independent of the operational backup-script release.
if (!backupScript) {
  test("Storage backup script contract checks wait until the script is included", {
    skip: "The Storage backup script is not part of this branch yet.",
  }, () => {});
} else {
  test("Storage backup requires an explicit validated project ref", () => {
    assert.match(backupScript, /Parameter\(Mandatory = \$true\)/);
    assert.match(backupScript, /ValidatePattern\('\^\[a-z0-9\]\{20\}\$'\)/);
    assert.match(backupScript, /--remote=\$ProjectRef/);
  });

  test("Storage backup covers every configured GoMarket bucket", () => {
    for (const bucket of [
      "chat-audio",
      "chat-photos",
      "listing-photos",
      "seller-verification",
    ]) {
      assert.ok(backupScript.includes(`"${bucket}"`));
    }
    assert.ok(backupScript.includes('"storage", "cp", "ss:///$Bucket", $Destination'));
    assert.match(backupScript, /"--recursive", "--remote=\$ProjectRef", "--experimental"/);
  });

  test("Storage backup hashes every object and the encrypted archive", () => {
    assert.match(backupScript, /Get-FileHash -Path \$File\.FullName -Algorithm SHA256/);
    assert.match(backupScript, /OBJECTS-SHA256\.txt/);
    assert.match(backupScript, /Get-FileHash -Path \$Archive -Algorithm SHA256/);
    assert.match(backupScript, /-mhe=on/);
    assert.match(backupScript, /@\("t", "-t7z", "-p", \$Archive\)/);
  });

  test("Storage backup records excluded recovery material and restore status", () => {
    assert.match(backupScript, /Auth users\/configuration and project secrets: NOT INCLUDED/);
    assert.match(backupScript, /Off-site status: NOT UPLOADED/);
    assert.match(backupScript, /Restore status: NOT RESTORE-TESTED/);
    assert.match(backupScript, /Bucket\/object metadata and per-object custom metadata: NOT INCLUDED/);
  });

  test("failed Storage backup removes incomplete archives and temporary plaintext", () => {
    assert.match(backupScript, /catch \{/);
    assert.match(backupScript, /Remove-Item \$Archive -Force/);
    assert.match(backupScript, /finally \{/);
    assert.match(backupScript, /Remove-Item \$WorkDir -Recurse -Force/);
  });
}
