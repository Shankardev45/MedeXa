import {cpSync, mkdirSync, readFileSync, writeFileSync} from "node:fs"
import {resolve} from "node:path"
const dest = resolve("deployment")
mkdirSync(dest,{recursive:true})
// Copy only the API runtime and frontend build. Never copy the backend directory wholesale.
for (const [input,output] of [
  ["backend/src","src"],["backend/package.json","package.json"],
  ["backend/package-lock.json","package-lock.json"],["frontend/dist","public"],
  ["hosting/api","api"],["hosting/status.js","public/status.js"],
  ["hosting/vercel.json","vercel.json"],["hosting/.vercelignore",".vercelignore"]
]) cpSync(input,resolve(dest,output),{recursive:true,filter: p=>!/[\\/](\.env|local\.json|node_modules|uploads|local-db)/.test(p)})
const file = resolve(dest,"public/index.html")
writeFileSync(file,readFileSync(file,"utf8").replace("</body>",'<script defer src="/status.js"></script></body>').replace("<title>HealthChain</title>","<title>MedeXa | HealthChain</title>"))

