import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { statfsSync, mkdirSync, mkdtempSync, chmodSync, copyFileSync, rmSync, lstatSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { tmpdir } from "node:os";
import { resolve } from "node:path";

process.chdir(fileURLToPath(new URL("../", import.meta.url)));
const zap = process.argv.includes("--zap");
const id = "ledgercheck" + randomBytes(6).toString("hex");
const env = { ...process.env, LEDGER_DOMAIN:"localhost", GOOGLE_CLIENT_ID:"fixture",
  GOOGLE_CLIENT_SECRET:randomBytes(32).toString("hex"), AUTH_ALLOWED_EMAILS:"test@example.invalid",
  SESSION_SECRET:randomBytes(32).toString("hex"), VITE_SITE_ORIGIN:"https://localhost:8443" };
delete env.VITE_API_URL;
function run(cmd, args, timeout=900000) {
  const result = spawnSync(cmd,args,{env,encoding:"utf8",timeout,maxBuffer:16*1024*1024});
  if (result.status !== 0) {
    const disk = /no space left on device|disk full/i.test(result.stderr + result.stdout);
    throw new Error(disk ? "disk exhausted" : cmd+" "+args[0]+" exited "+(result.status ?? result.error?.code));
  }
  return result.stdout.trim();
}
const docker = (...args) => run("docker",args);
const compose = (...args) => docker("compose","-p",id,"-f","compose.yaml","-f","deploy/verify.yaml",...args);
function skip(reason) { console.log("SKIPPED "+reason); process.exitCode=77; }
function main(){
  let driver;
  try { driver = docker("info","--format","{{.Driver}}"); docker("compose","version"); }
  catch { return skip("Docker daemon or Compose unavailable"); }
  compose("config","-q");
  const {bavail,bsize} = statfsSync(".");
  const min = (driver==="vfs"?12:4)+(zap?5:0);
  if (bavail*bsize < min*2**30) return skip("requires "+min+" GiB free for "+driver+" build");
  const packageManager = process.platform==="win32" ? "cmd.exe" : "pnpm";
  run(packageManager,process.platform==="win32"?["/d","/c","pnpm -C web build"]:["-C","web","build"]);
  try {
    compose("build");
    for (const service of ["api","proxy"]) {
      const bytes = Number(docker("image","inspect",id+"-"+service,"--format","{{.Size}}"));
      console.log("IMAGE "+service+" "+(bytes/1048576).toFixed(1)+" MiB");
    }
    compose("up","--no-build","-d","--wait","--wait-timeout","120");
    for(const name of ["api","proxy"]){
      const container = compose("ps","-q",name);
      const raw = docker("inspect",container,"--format","{{.Config.User}} {{.HostConfig.ReadonlyRootfs}} {{json .HostConfig.CapDrop}} {{json .HostConfig.SecurityOpt}}");
      if(!raw.startsWith("10001:10001 true ") || !raw.includes('"ALL"') || !raw.includes("no-new-privileges")) throw Error(name+" privilege checks");
    }
    const networks = docker("inspect",compose("ps","-q","api"),"--format","{{range $k,$v := .NetworkSettings.Networks}}{{$k}} {{end}}");
    if(networks!==id+"_journal_private" || docker("network","inspect",networks,"--format","{{.Internal}}")!=="true") throw Error("network policy");
    console.log(compose("exec","-T","api","/app/.venv/bin/python","-c",`
import errno, os, socket, urllib.request, json
assert os.getuid()==10001
assert os.statvfs('/').f_flag & os.ST_RDONLY
assert int(next(s for s in open('/proc/self/status') if s.startswith('CapEff:')).split()[1],16)==0
for path in ('/health','/health/ready'):
    with urllib.request.urlopen('http://127.0.0.1:9000'+path, timeout=5) as response:
        assert response.status==200 and json.load(response)['status'] in ('ok','ready')
try:
    socket.create_connection(('1.1.1.1',443),timeout=4).close()
except OSError as error:
    if not isinstance(error,TimeoutError) and error.errno not in (errno.ENETUNREACH,errno.EHOSTUNREACH,errno.EACCES,errno.EPERM): raise
else:
    raise RuntimeError("API egress is open")
print("PASS liveness, readiness, privileges and blocked API outbound")
`));
    compose("exec","-T","proxy","wget","--no-check-certificate","-q","-O","/dev/null","https://localhost:8443/health/ready");
    if(zap) baseline(compose("ps","-q","proxy"));
    console.log("PASS "+(zap?"ZAP baseline":"deployment"));
  } finally { compose("down","--volumes","--remove-orphans","--rmi","local"); }
}
function baseline(proxy){
  const reports = resolve("artifacts", "zap");
  mkdirSync(reports,{recursive:true});
  const files = ["baseline.html", "baseline.json"];
  for (const file of files) rmSync(resolve(reports, file), { force: true });
  const name = id+"-zap";
  // The baseline spider and passive scanner are restricted to the disposable proxy.
  const image = "ghcr.io/zaproxy/zaproxy:stable";
  docker("pull",image);
  const parent=mkdtempSync(resolve(tmpdir(),"ledger-zap-"));
  const scratch=resolve(parent,"reports");
  try {
    mkdirSync(scratch);
    copyFileSync("deploy/zap-rules.tsv",resolve(scratch,"rules.tsv"));
    chmodSync(resolve(scratch,"rules.tsv"),0o644);
    chmodSync(scratch,0o777); // Disposable reports written by the container's zap user.
    docker("create","--name",name,"--network","container:"+proxy,
    "-v",scratch+":/zap/wrk:rw",image,
    "zap-baseline.py","-t","https://localhost:8443/","-m","1","-I",
    "-c","rules.tsv","-r","baseline.html","-J","baseline.json");
    try {
      docker("start", name);
      const status = docker("wait", name);
      spawnSync("docker", ["logs", name], { stdio: "inherit", timeout: 30000 });

      // /zap/wrk is bind-mounted. Read it on the host even after the container exits.
      const missing = [];
      for (const file of files) {
        const source = resolve(scratch, file);
        const info = lstatSync(source, { throwIfNoEntry: false });
        if (!info?.isFile() || !info.size) {
          missing.push(file);
          continue;
        }
        const destination = resolve(reports, file);
        copyFileSync(source, destination);
        chmodSync(destination, 0o644);
      }
      if (missing.length) throw Error("ZAP exit "+status+" (missing or empty: "+missing.join(", ")+")");
      if (status !== "0") throw Error("ZAP exit "+status+" (see artifacts/zap)");
    } finally { docker("rm", "-f", name); }
  } finally { rmSync(parent, { recursive: true, force: true }); }
}
try {main();} catch(error) {
  if(error.message==="disk exhausted") skip(error.message);
  else { console.error("FAIL "+error.message);process.exitCode=1; }
}
