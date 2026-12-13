import test from "node:test";
import assert from "node:assert/strict";
import {checks,collect,eligible,updated} from "./verification.mjs";
import {testPorts} from "./test-ports.mjs";

test("release requires fresh complete evidence from this clean commit",()=>{
  const rows=Object.keys(checks).map(id=>({id,status:"PASS"}));
  const report={rows,head:"abc",time:new Date().toISOString()};
  assert.ok(eligible(report,"abc"));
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
