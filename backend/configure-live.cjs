const { parse } = require("dotenv")
const fs = require("node:fs")
const {spawnSync} = require("node:child_process")
const folder = require("node:path").resolve(__dirname,"../deployment")
const project = JSON.parse(fs.readFileSync(folder+"/.vercel/project.json","utf8"))
if(project.projectName !== "medexa") throw Error("Check the linked Vercel project")
const settings = {}
for(const name of ['.env.brevo','.env.ai']){
  const path=__dirname+'/'+name
  if(fs.existsSync(path))Object.assign(settings,parse(fs.readFileSync(path)))
}
const smtp = ["SMTP_USER","SMTP_PASS","SMTP_FROM"]
if (smtp.some(k=>settings[k]) && !smtp.every(k=>settings[k])) throw Error("Fill in all three Brevo settings")
function run(args,input) {
 const result=spawnSync("cmd.exe",["/d","/c","npx.cmd","--offline","--yes","vercel@latest",...args],{input,encoding:"utf8",cwd:folder,env:{...process.env,NODE_USE_SYSTEM_CA:"1"}})
 if(result.status!==0)throw Error("Vercel command failed: "+args.slice(0,3).join(" "))
}
let changed=false
for(const name of [...smtp,"GEMINI_API_KEY"]){
 if(!settings[name]?.trim())continue
 run(["env","add",name,"--environment","production","--sensitive","--yes","--force","--confirm-name",name],settings[name].trim())
 changed=true
 console.log("Saved "+name)
}

console.log(changed?"Settings saved. Redeploy to apply changes.":"No settings provided. No changes made.")
