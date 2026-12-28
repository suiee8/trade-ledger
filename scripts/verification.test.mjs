import test from "node:test";
import assert from "node:assert/strict";
import {checks,collect,eligible,updated} from "./verification.mjs";
import {testPorts} from "./test-ports.mjs";

test("release requires fresh complete evidence from this clean commit",()=>{
  const rows=Object.keys(checks).map(id=>({id,status:"PASS"}));
  const report={rows,head:"abc",time:new Date().toISOString()};
  assert.ok(eligible(report,"abc"));
  assert.ok(!eligible({...report,rows:rows.filter(row=>row.id!=="browserEdition")},"abc"));
  for(const head of ["","def"]) assert.ok(!eligible(report,head));
  for(const time of ["invalid",new Date(0).toISOString()]) assert.ok(!eligible({...report,time},"abc"));
  for(const status of ["FAIL","SKIPPED"]) assert.ok(!eligible({...report,rows:[...rows.slice(1),{...rows[0],status}]},"abc"));
  assert.ok(!eligible({...report,rows:rows.slice(1)},"abc"));
  assert.ok(!eligible({...report,rows:[...rows.slice(1),rows[1]]},"abc"));
  assert.ok(!eligible(undefined,"abc"));
});
test("failures do not short circuit or leak child output",async()=>{
  const rows=[];
  await collect({prerequisites(){throw Error("private");},ports:()=>({status:77}),
    secrets:()=>({status:0,stdout:"private"})},row=>rows.push(row));
  assert.equal(rows.length,Object.keys(checks).length);
  assert.equal(rows[0].status,"FAIL");
  assert.equal(rows[1].status,"SKIPPED");
  assert.equal(rows.at(-1).status,"PASS");
  assert.ok(!JSON.stringify(rows).includes("private"));
});
test("only the application lock entry changes and changelog keeps Unreleased",()=>{
  const other='name = "other"\nversion = "0.1.0"\n';
  const lock=other+'name = "trade-ledger-api"\nversion = "0.1.0"';
  assert.equal(updated("api/uv.lock",lock),other+'name = "trade-ledger-api"\nversion = "1.0.0"');
  assert.throws(()=>updated("api/uv.lock",other));
  assert.equal(updated("CHANGELOG.md","## [Unreleased]\n","2026-01-01"),"## [Unreleased]\n\n## [1.0.0] - 2026-01-01\n");
});
test("distinct free ports and explicit collisions",async()=>{
  const ports=await testPorts(["TEST_A","TEST_B","TEST_C"]);
  assert.equal(new Set(Object.values(ports)).size,3);
  process.env.TEST_A=process.env.TEST_B=ports.TEST_A;
  await assert.rejects(testPorts(["TEST_A","TEST_B"]),{code:"EADDRINUSE"});
});

test("missing tools still produce a complete, release-blocking report",async()=>{
  const {mkdtempSync,mkdirSync,readFileSync,rmSync}=await import("node:fs");
  const {tmpdir}=await import("node:os");
  const {join}=await import("node:path");
  const {fileURLToPath}=await import("node:url");
  const {spawnSync}=await import("node:child_process");
  const dir=mkdtempSync(join(tmpdir(),"ledger-negative-"));
  try {
    mkdirSync(join(dir,"docs"));
    const script=fileURLToPath(new URL("./verify-local.mjs",import.meta.url));
    const result=spawnSync(process.execPath,[script],{
      cwd:dir,env:{...process.env,PATH:dir},timeout:30000,encoding:"utf8"
    });
    assert.equal(result.status,1);
    const report=JSON.parse(readFileSync(join(dir,"artifacts/verification.json"),"utf8"));
    assert.deepEqual(report.rows.map(row=>row.id),Object.keys(checks));
    assert.equal(report.rows[0].status,"FAIL");
    assert.equal(report.head,"");
    assert.match(readFileSync(join(dir,"docs/verification-report.md"),"utf8"),/Install Gitleaks/);
  } finally {rmSync(dir,{recursive:true,force:true});}
});

test("resume keeps only recent passes on the same clean tree and runtime",async()=>{
  const {reusable,diagnostic}=await import("./verification.mjs");
  const report={head:"abc",runtime:"win",started:new Date().toISOString(),rows:[
    {id:"core",status:"PASS"},{id:"ports",status:"PASS"},{id:"windows",status:"FAIL"}]};
  assert.deepEqual(reusable(report,"abc","win"),[report.rows[0]]);
  for(const [head,runtime] of [["","win"],["def","win"],["abc","linux"]])
    assert.deepEqual(reusable(report,head,runtime),[]);
  assert.deepEqual(reusable(report,"abc","win",Date.now()+86400000),[]);
  assert.deepEqual(diagnostic({stderr:"private token Cannot secure journal folder. 3 errors"}),["journal ACL failure","3 errors"]);
});

test("redacted failures report the stage and incomplete runs cannot authorize release",async()=>{
  const {diagnostic}=await import("./verification.mjs");
  assert.deepEqual(diagnostic({stderr:"$ eslint .\n$ uv run --directory api pyright\nsecret"}),
    ["API types"]);
  const rows=Object.keys(checks).map(id=>({id,status:"PASS"}));
  const started=new Date().toISOString();
  assert.ok(!eligible({rows,head:"abc",started},"abc"));
  assert.ok(!eligible({rows,head:"abc",started:new Date(0).toISOString(),time:started},"abc"));
});
