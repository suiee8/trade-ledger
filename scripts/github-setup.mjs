import {spawnSync} from "node:child_process";
const gh=(args,input)=>spawnSync("gh",args,{encoding:"utf8",input:input && JSON.stringify(input)});
const info=gh(["repo","view","--json","nameWithOwner,visibility"]);
if(info.status!==0){console.error("SKIPPED install gh, run gh auth login and select the repository");process.exit(77);}
const {nameWithOwner,visibility}=JSON.parse(info.stdout);
const repo="repos/"+nameWithOwner;
console.log("Configuring "+nameWithOwner+" ("+visibility+")");
function apply(name,method,path,body){
  const result=gh(["api","--method",method,path,"--input","-"],body);
  if(result.status===0){console.log("PASS "+name);return;}
  const status=result.stderr.match(/HTTP \d+/)?.[0] ?? "gh error";
  console.log("FAIL "+name+" ("+status+"). Check admin permissions, plan and "+visibility+" repository feature availability.");
  process.exitCode=1;
}
const main=repo+"/branches/main/protection";
const current=gh(["api",main]);
const required=["validate","windows-worker","secret-scan","audit","antivirus","zap","deploy-smoke","lighthouse"];
if(current.status===0){
  const rules=JSON.parse(current.stdout);
  if (rules.required_pull_request_reviews && rules.required_linear_history?.enabled &&
      !rules.allow_force_pushes?.enabled && required.every(k=>rules.required_status_checks?.contexts?.includes(k))) {
    console.log("PASS existing main protection");
  } else {
    console.log("SKIPPED existing main protection needs manual review. Preserve existing rules and require PRs, linear history, no force pushes and "+required.join(", "));
    process.exitCode=1;
  }
} else if(current.stderr.includes("HTTP 404")){
  apply("main protection","PUT",main,{
    required_status_checks:{strict:true,contexts:required}, enforce_admins:true,
    required_pull_request_reviews:{required_approving_review_count:0},
    restrictions:null,required_linear_history:true,allow_force_pushes:false,allow_deletions:false
  });
} else {console.log("SKIPPED cannot inspect protection. Check repository permissions and plan.");process.exitCode=1;}
for(const key of ["secret_scanning","secret_scanning_push_protection"])
  apply(key,"PATCH",repo,{security_and_analysis:{[key]:{status:"enabled"}}});
apply("delete branch on merge","PATCH",repo,{delete_branch_on_merge:true});
