import { mkdirSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

// On Windows, Python may be denied write access to Node's system temp folder.
// Keep synthetic journals inside the ignored project scratch directory instead.
export function testDirectory(prefix) {
  const base = process.platform === "win32"
    ? fileURLToPath(new URL("../../.tmp/", import.meta.url))
    : tmpdir();
  mkdirSync(base, { recursive: true });
  return mkdtempSync(join(base, prefix));
}
