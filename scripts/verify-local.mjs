import {createHash} from "node:crypto";
import {readFileSync,existsSync,mkdirSync,mkdtempSync,rmSync,statfsSync,writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {reusable,checks,cleanHead,collect,eligible,reportPath,run} from "./verification.mjs";
import {testPorts} from "./test-ports.mjs";

const windows=process.platform==="win32";
const scratch=mkdtempSync(join(tmpdir(),"ledger-verify-"));
Object.assign(process.env,{TRADE_LEDGER_DATA_DIR:join(scratch,"journal"),
  TRADE_LEDGER_PUBLIC:"false",TRADE_LEDGER_LLM_SECRET_STORE:"memory",
  TRADE_LEDGER_PERSIST_JOURNAL:"true"});
const command=(cmd,...args)=>()=>run(cmd,args);
const skipped=note=>({status:77,note});
const head=()=>{try{return cleanHead();}catch{return "";}};
const initial=head();
const runtime=[process.platform,process.arch,process.version,process.env.E2E_BROWSER_CHANNEL,
  process.env.E2E_CHROMIUM_PATH,process.env.CHROME_PATH].join("|");
const fingerprint=createHash("sha256").update(runtime).digest("hex");
let previous;
if(process.argv.includes("--resume")){
  try { previous=JSON.parse(readFileSync(reportPath,"utf8")); } catch { /* first run */ }
}
const cached=reusable(previous,initial,fingerprint);
const report={head:initial,runtime:fingerprint,started:cached.length?previous.started:new Date().toISOString(),rows:[]};
mkdirSync("artifacts",{recursive:true});
function save(){
  const lines=["# Local verification","",report.time??"In progress","",
    "Clean commit "+(report.head||"unverified"),"",
    "| Check | Result | Evidence | Next step |","|---|---|---|---|",
    ...report.rows.map(r=>"| "+[r.id,r.status,r.evidence,r.status==="PASS"?"—":checks[r.id]].join(" | ")+" |")];
  writeFileSync("docs/verification-report.md",lines.join("\n")+"\n");
  writeFileSync(reportPath,JSON.stringify(report,null,2)+"\n");
}
const tasks={
  prerequisites(){
    const ready=Number(process.versions.node.split(".")[0])>=22 &&
      ["pnpm","git","npm","uv","uvx"].every(exe=>run(exe,["--version"]).status===0) &&
      existsSync("web/node_modules") && existsSync("api/.venv") &&
      run("uv",["lock","--directory","api","--check"]).status===0;
    return {status:ready?0:1,note:"Node "+process.versions.node+", toolchain and lock check"};
  },
  async ports(){
    const ports=await testPorts(["E2E_API_PORT","E2E_WEB_PORT","E2E_MOCK_PORT","LIGHTHOUSE_PORT"]);
    return {status:0,note:"Loopback "+Object.values(ports).join(", ")};
  },
  tooling:command(process.execPath,"--test","scripts/verification.test.mjs"),
  brand:command(process.execPath,"scripts/check-brand.mjs"),
  check:command("pnpm","check"),
  contract:command("pnpm","api:contract"),
  core:command("pnpm","coverage:core"),
  web:command("pnpm","coverage:web"),
  browser(){
    const {bavail,bsize}=statfsSync(".");
    return bavail*bsize<2*2**30 ? skipped("Under 2 GiB free") : run("pnpm",["test:e2e"]);
  },
  browserEdition:command("pnpm","verify:browser"),
  temporary:command("pnpm","-C","web","test:e2e","--temporary"),
  windows:()=>windows?run("powershell.exe",["-NoProfile","-File","scripts/verify-windows.ps1","-SeparateAntivirus"]):skipped("Requires native Windows"),
  antivirus:command("uv","run","--directory","api","--frozen","python","../scripts/check-av.py"),
  deploy:command(process.execPath,"scripts/deploy-check.mjs"),
  zap:command(process.execPath,"scripts/deploy-check.mjs","--zap"),
  lighthouse:command(process.execPath,"scripts/lighthouse.mjs"),
  pnpmAudit:command("pnpm","audit","--audit-level","high"),
  pipAudit(){
    const locked=run("uv",["export","--directory","api","--frozen","--no-hashes","--no-emit-project"]);
    if(locked.status!==0 || !locked.stdout.trim()) return {status:1};
    const file=join(scratch,"requirements.txt");
    writeFileSync(file,locked.stdout,{mode:0o600});
    return run("uvx",["pip-audit","--requirement",file]);
  },
  secrets(){
    const args=["git",".","--redact","--no-banner"];
    const native=run("gitleaks",args);
    if(native.error?.code!=="ENOENT") return native;
    return run("docker",["run","--rm","--network","none","-v",process.cwd()+":/repo:ro",
      "-w","/repo","-e","GIT_CONFIG_COUNT=1","-e","GIT_CONFIG_KEY_0=safe.directory",
      "-e","GIT_CONFIG_VALUE_0=/repo","zricethezav/gitleaks:v8.24.3@sha256:e1b35e12a8c6fa8901f060459cfb6b2fc4c484d3afbe3b029733a3bbfab07055",...args]);
  },
};
try {
  for(const row of cached) {
    tasks[row.id]=()=>({status:0,note:row.evidence});
    console.log("Reusing PASS",row.id);
  }
  save();
  console.log("Using disposable journals. Harmless EICAR scanner tests may cause antivirus alerts.");
  await collect(tasks,row=>{
    console.log(row.status,row.id,row.evidence);
    report.rows.push(row);
    save();
  },id=>console.log("Running",id));
  report.time=new Date().toISOString();
  report.head=initial===head()?initial:"";
  save();
  console.log("See docs/verification-report.md");
  if(!report.head)console.warn("A clean, unchanged Git tree is required for release evidence.");
  if(!eligible(report,report.head)) process.exitCode=1;
} finally {rmSync(scratch,{recursive:true,force:true,maxRetries:3});}
