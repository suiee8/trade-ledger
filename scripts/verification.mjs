import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";

export const checks = {
  prerequisites: "Install Node 22.13+ or 24, pnpm 12, npm, Git and uv. Run pnpm bootstrap.",
  ports: "Clear E2E_API_PORT, E2E_WEB_PORT, E2E_MOCK_PORT and LIGHTHOUSE_PORT overrides.",
  tooling: "Run node --test scripts/verification.test.mjs.",
  brand: "Run node scripts/check-brand.mjs and remove legacy references.",
  check: "Run pnpm check and fix the first failing diagnostic.",
  contract: "Review pnpm api:generate output and run pnpm api:contract.",
  core: "Run pnpm coverage:core and inspect missed statements.",
  web: "Run pnpm coverage:web and inspect missed statements.",
  browser: "Provide 2 GiB free and Edge or install Playwright Chromium and set E2E_BROWSER_CHANNEL=chromium. Run pnpm test:e2e.",
  browserEdition: "Run npm ci --prefix browser and pnpm verify:browser with Edge or Chromium.",
  temporary: "Run pnpm -C web test:e2e --temporary.",
  windows: "Run scripts/verify-windows.ps1 on Windows with current Defender or ClamAV.",
  antivirus: "Install current Defender or ClamAV definitions and run uv run --directory api python ../scripts/check-av.py.",
  deploy: "Start Docker with Compose 2.24.4+, free disk and run node scripts/deploy-check.mjs.",
  zap: "Allow 9 GiB free (17 on VFS) and run node scripts/deploy-check.mjs --zap.",
  lighthouse: "Set CHROME_PATH to Chrome or Chromium and review artifacts/lighthouse.",
  pnpmAudit: "Run pnpm audit --audit-level high and review dependency upgrades.",
  pipAudit: "Check PyPI connectivity and review the locked dependencies with pip-audit.",
  secrets: "Install Gitleaks v8 and run gitleaks git . --redact --no-banner.",
};
export const reportPath = "artifacts/verification.json";
export function run(cmd,args=[],input) {
  const shim = process.platform==="win32" && ["pnpm","npm"].includes(cmd);
  return spawnSync(shim?"cmd.exe":cmd,shim?["/d","/c",cmd,...args]:args,{
    encoding:"utf8",timeout:3600000,maxBuffer:32*1024*1024,input,windowsHide:true
  });
}
export function git(...args) {
  const result=run("git",args);
  if(result.status!==0) throw Error("Git "+args[0]+" failed");
  return result.stdout.trim();
}
export function cleanHead(){
  return git("status","--porcelain") ? "" : git("rev-parse","HEAD");
}
export function eligible(report,head,now=Date.now()){
  const finished=Date.parse(report?.time);
  const started=Date.parse(report?.started ?? report?.time);
  const age=now-started;
  return !!head && started<=finished && finished<=now && report?.head===head && age>=0 && age<86400000 &&
    Array.isArray(report.rows) && report.rows.length===Object.keys(checks).length &&
    Object.keys(checks).every(id=>report.rows.some(row=>row?.id===id && row.status==="PASS"));
}
export async function collect(tasks,record,start=()=>{}) {
  for(const id of Object.keys(checks)){
    start(id);
    let result;
    try { result=await tasks[id](); } catch { result={status:1}; }
    const code=result.status;
    const status=code===0?"PASS":code===77?"SKIPPED":"FAIL";
    // Only keep allowlisted measurements. Child output may contain paths or secrets.
    const metrics=result.stdout?.match(/SKIPPED (?:requires \d+ GiB free|Docker daemon or Compose unavailable|no ClamAV or Defender command found)|IMAGE (?:proxy|api) [0-9.]+ MiB|Lighthouse median \d+\/\d+|\d+ passed\b|TOTAL\s+\d+\s+\d+\s+\d+%/g) ?? [];
    record({id,status,evidence:[result.note ?? ("exit "+(code??"unavailable")),...metrics.slice(-4),...(code===0?[]:diagnostic(result))].join(", ")});
  }
}
export function updated(path,source,date){
  const pattern={
    "api/pyproject.toml":/^version = "0\.1\.0"/m,
    "api/src/trade_ledger/__init__.py":/^__version__ = "0\.1\.0"/m,
    "api/uv.lock":/^name = "trade-ledger-api"\r?\nversion = "0\.1\.0"/m,
    "web/src/lib/useHealth.ts":/^const EXPECTED_API_VERSION = .*"0\.1\.0"/m,
    "CHANGELOG.md":/^## \[Unreleased\]$/m,
  }[path];
  if(!pattern || !pattern.test(source)) throw Error("Review version in "+path);
  const newline=source.includes("\r\n")?"\r\n":"\n";
  return source.replace(pattern,s=>path==="CHANGELOG.md"
    ? s+newline+newline+"## [1.0.0] - "+date : s.replace("0.1.0","1.0.0"));
}
export function releaseFiles(){
  return ["api/pyproject.toml","api/src/trade_ledger/__init__.py","api/uv.lock",
    "web/src/lib/useHealth.ts","CHANGELOG.md"].map(path=>{
    const original=readFileSync(path,"utf8");
    return {path,original,next:updated(path,original,new Date().toISOString().slice(0,10))};
  });
}

// Match known messages only. Never copy arbitrary output, paths or exception values.
export function diagnostic(result) {
  const output = [result.stdout, result.stderr].join("\n");
  const patterns = [
    [/No space left|disk full/i, "disk exhausted"],
    [/Could not set lock|Conflicting lock/i, "journal database locked"],
    [/belongs to a different Windows account/, "wrong directory owner"],
    [/inherited or extra permission/, "unexpected ACL entries"],
    [/Cannot secure journal|journal permission|private journal ACL/i, "journal ACL failure"],
    [/ExecutionPolicy|running scripts is disabled/i, "PowerShell execution policy"],
    [/permission denied|access is denied/i, "access denied"],
    [/ModuleNotFoundError|ImportError/, "Python import failure"],
    [/ERROR collecting|errors? during collection/, "pytest collection failed"],
    [/Executable doesn't exist|browserType.launch/, "browser launch failed"],
    [/WebServer.*failed|config.webServer|API failed to start/i, "test server startup failed"],
    [/ZAP exit/, "review ZAP artifact"],
    [/Median below 90/, "Lighthouse below budget"],
    [/detected dubious ownership/, "Git ownership check failed"],
    [/certificate verify failed|UnknownIssuer/i, "untrusted certificate"],
    [/ECONNREFUSED|connection refused/i, "connection refused"],
    [/TimeoutError|timed out/i, "timeout"],
  ];
  const stages = [
    ["$ eslint .","web lint"], ["$ tsc --noEmit","web types"], ["$ vitest run","web tests"],
    ["$ uv run --directory api ruff","API lint"], ["$ uv run --directory api pyright","API types"],
    ["$ uv run --directory api pytest","API tests"], ["playwright: start","Playwright"],
  ];
  const stage=stages.filter(([command])=>output.includes(command)).at(-1)?.[1];
  const reason = patterns.find(([pattern])=>pattern.test(output))?.[1];
  const measurements = output.match(/\b\d+ (?:failed|errors?|skipped)\b|Median below 90: \d+\/\d+|FAIL (?:API startup|Live API and private ACL|Upload rejections|Worker limits and isolation|EICAR upload|docker compose exited \d+)|\b(?:TS\d{4,5}|EADDRINUSE|ENOENT|ENOSPC)\b/g) ?? [];
  const code = ["ENOENT","ETIMEDOUT","ENOBUFS","EACCES"].includes(result.error?.code) ? result.error.code : null;
  return [...new Set([stage,reason,code,...measurements.slice(-3)].filter(Boolean))];
}

export function reusable(report,head,runtime,now=Date.now()) {
  const age=now-Date.parse(report?.started);
  if (!head || report?.head!==head || report.runtime!==runtime ||
      !(age>=0 && age<86400000) || !Array.isArray(report.rows)) return [];
  return report.rows.filter(row=>row?.status==="PASS" && Object.hasOwn(checks,row.id) &&
    !["prerequisites","ports","tooling"].includes(row.id));
}
