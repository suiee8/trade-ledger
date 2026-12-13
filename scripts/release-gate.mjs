import {readFileSync,writeFileSync} from "node:fs";
import {cleanHead,eligible,git,releaseFiles,reportPath,run} from "./verification.mjs";

console.log("Owner checks required before release: green hosted CI, main protection, ZAP review, HTTPS and restore drill, Google branding, credentials, restricted egress and live sign-in. See docs/release-checklist.md.");
try {
  const args=process.argv.slice(2);
  if(args[0]==="--") args.shift();
  if(args.length!==1 || args[0]!=="1.0.0") throw Error("Expected pnpm release -- 1.0.0");
  if(git("branch","--show-current")!=="production/finalize") throw Error("Use production/finalize");
  let report;
  try {report=JSON.parse(readFileSync(reportPath,"utf8"));} catch {}
  const head=cleanHead();
  if(!eligible(report,head)) throw Error("Need a clean tree and all checks PASS on this commit within 24 hours. Run pnpm verify:local.");
  const files=releaseFiles();
  try {
    for(const f of files) writeFileSync(f.path,f.next);
    if(run("uv",["lock","--directory","api","--check"]).status!==0 ||
       run("pnpm",["api:contract"]).status!==0) throw Error("Lockfile or contract validation failed");
    git("commit","--only","-m","Release 1.0.0","--",...files.map(f=>f.path));
  } catch(error) {
    if(git("rev-parse","HEAD")===head) for(const f of files) writeFileSync(f.path,f.original);
    throw error;
  }
  console.log("PASS committed 1.0.0 locally");
} catch(error) {
  console.error("Release refused. "+error.message);
  process.exitCode=1;
}
