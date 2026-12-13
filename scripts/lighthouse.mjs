import {spawn} from "node:child_process";
import {mkdirSync,mkdtempSync,readFileSync,rmSync,existsSync} from "node:fs";
import {tmpdir} from "node:os";
import {join,resolve} from "node:path";
import {fileURLToPath} from "node:url";
import {setTimeout as delay} from "node:timers/promises";
import {testPorts} from "./test-ports.mjs";

process.chdir(fileURLToPath(new URL("../",import.meta.url)));
const windows = process.platform==="win32";
const port = (await testPorts(["LIGHTHOUSE_PORT"])).LIGHTHOUSE_PORT;
const url = "http://127.0.0.1:"+port;
const scratch = mkdtempSync(join(tmpdir(),"ledger-lighthouse-"));
const report = resolve("artifacts/lighthouse");
const dist = join(scratch,"dist");
const python = resolve(windows?"api/.venv/Scripts/python.exe":"api/.venv/bin/python");
const env = {...process.env,VITE_API_URL:url,TRADE_LEDGER_DATA_DIR:join(scratch,"journal"),
 TRADE_LEDGER_CORS_ORIGINS:url,TRADE_LEDGER_PUBLIC:"false",TRADE_LEDGER_PERSIST_JOURNAL:"true",
 TRADE_LEDGER_LLM_SECRET_STORE:"memory"};
if(!env.CHROME_PATH && env.E2E_CHROMIUM_PATH) env.CHROME_PATH=env.E2E_CHROMIUM_PATH;
function run(command,args) {
  return new Promise((ok,fail)=>{
    const child=spawn(command,args,{env,stdio:"inherit",shell:windows && command==="npm"});
    child.once("error",fail);
    child.once("exit",code=>code===0?ok():fail(Error(command+" failed")));
  });
}
let server;
try {
  if(!existsSync(python))throw Error("Run pnpm bootstrap");
  mkdirSync(report,{recursive:true});
  await run(process.execPath,["web/node_modules/vite/bin/vite.js","build","web","--outDir",dist]);
  server=spawn(python,["scripts/serve-check.py",port,dist],{env,stdio:"inherit"});
  for(let i=0;i<60;i++){
    if(server.exitCode!==null)throw Error("Lighthouse API failed to start");
    try {if((await fetch(url+"/health",{signal:AbortSignal.timeout(1500)})).ok)break;}catch{}
    if(i===59)throw Error("Lighthouse API timeout");
    await delay(500);
  }
  const scores=[];
  for(let i=1;i<=3;i++){
    const file="artifacts/lighthouse/run-"+i+".json";
    await run("npm",["exec","--yes","--package=lighthouse@13.0.3","--","lighthouse",url+"/",
      "--chrome-flags=--headless","--only-categories=performance,accessibility","--output=json","--output-path="+file,"--quiet"]);
    const result=JSON.parse(readFileSync(file));
    if(result.runtimeError || !result.audits["document-title"] || result.finalDisplayedUrl!==url+"/")throw Error("Invalid audit page");
    const pair = ["performance","accessibility"].map(key=>Math.round(result.categories[key].score*100));
    console.log("Run "+i+" performance/accessibility "+pair.join("/"));
    scores.push(pair);
  }
  const median=[0,1].map(i=>scores.map(s=>s[i]).sort((a,b)=>a-b)[1]);
  if(!median.every(x=>x>=90)) throw Error("Median below 90: "+median.join("/"));
  console.log("PASS Lighthouse median "+median.join("/"));
} catch(error) {
  console.error("FAIL "+error.message);process.exitCode=1;
} finally {
  if(server && server.exitCode===null){
    const closed=new Promise(done=>server.once("exit",done));
    server.kill(); await closed;
  }
  rmSync(scratch,{recursive:true,force:true,maxRetries:3});
}
