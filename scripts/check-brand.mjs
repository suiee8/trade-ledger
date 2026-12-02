import { spawnSync } from "node:child_process";

const former = "Obsidian";
const subject = "Ledger";
const words = [former, subject];
const lower = words.map((word) => word.toLowerCase());
const legacySlug = lower.join("-");
const legacyPrefix = lower.join("_").toUpperCase();
const variants = [
  words.join(" "), lower.join(" "), legacySlug, lower.join("_"),
  words.join(""), legacyPrefix,
];
const exceptions = new Map([
  ["api/src/trade_ledger/llm/secrets.py", [`LEGACY_SERVICE: Final = "${legacySlug}"`]],
  ["api/src/trade_ledger/settings.py", [`LEGACY_ENV_PREFIX = "${legacyPrefix}_"`]],
  ["docs/migration.md", [`Trade Ledger was formerly ${words.join(" ")}.`]],
  ["web/src/lib/storageMigration.ts", [".", ":", "-"].map((separator) =>
    `  ["${legacySlug}${separator}", "${separator === "." ? "ledger." : `trade-ledger${separator}`}"],`)],
]);

function git(args, ok) {
  const result = spawnSync("git", args, { encoding: "utf8" });
  if (!ok.includes(result.status)) throw new Error("Could not inspect tracked files", { cause: result.error });
  return result.stdout;
}

const violations = [];
for (const path of git(["ls-files", "-z"], [0]).split("\0")) {
  if (variants.some((variant) => path.includes(variant))) violations.push(path);
}
const matches = git(["grep", "-I", "-n", "-z", "-E", variants.join("|"), "--"], [0, 1]);
for (const match of matches.split(/\r?\n/).filter(Boolean)) {
  const [path, line, content] = match.split("\0");
  if (!exceptions.get(path)?.includes(content)) violations.push(`${path}:${line}`);
}
if (violations.length) {
  console.error("Legacy project name found in tracked files:\n" + violations.join("\n"));
  process.exitCode = 1;
}
