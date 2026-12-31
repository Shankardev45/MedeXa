import { MongoMemoryReplSet } from 'mongodb-memory-server-core'
import { randomBytes } from 'node:crypto'
import { mkdirSync, existsSync, writeFileSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { execFileSync } from 'node:child_process'
import express from 'express'
import mongoose from 'mongoose'
import { once } from 'node:events'

import { parse } from 'dotenv'
const config = existsSync('.env.brevo') ? parse(readFileSync('.env.brevo')) : {}
const ai = existsSync('.env.ai') ? parse(readFileSync('.env.ai')) : {}
const geminiKey = ai.GEMINI_API_KEY?.trim() || process.env.GEMINI_API_KEY || ''
const mail = {
  SMTP_USER: config.SMTP_USER?.trim() || '',
  SMTP_PASS: config.SMTP_PASS?.trim() || '',
  SMTP_FROM: config.SMTP_FROM?.trim() || ''
}
const enabled = Object.values(mail).every(Boolean)
if (!enabled && Object.values(mail).some(Boolean)) {
  throw Error('Complete SMTP_USER, SMTP_PASS and SMTP_FROM in backend/.env.brevo before starting.')
}
if (enabled && !/^[^\s@,<>]+@[^\s@,<>]+\.[^\s@,<>]+$/.test(mail.SMTP_FROM)) {
  throw Error('SMTP_FROM must be your verified sender email address.')
}
console.log(enabled ? 'Email OTP configured for Brevo' : 'Demo OTP in terminal only. Configure backend/.env.brevo to enable email.')
// Explicit opt-in for SMS in the local demo.
const sms = process.env.HEALTHCHAIN_SMS === 'true'
if (sms && !['TWILIO_SID','TWILIO_TOKEN','TWILIO_FROM'].every(key=>process.env[key]?.trim())) {
  throw Error('SMS requires TWILIO_SID, TWILIO_TOKEN and TWILIO_FROM')
}
const dir = resolve('local-db')
mkdirSync(dir, {recursive:true})
const secret = () => randomBytes(32).toString('hex')
if (!existsSync('local.json')) writeFileSync('local.json', JSON.stringify({
  JWT_ACCESS_SECRET:secret(), JWT_REFRESH_SECRET:secret(), QR_SIGNING_SECRET:secret(),
  SEED_PASSWORD:randomBytes(15).toString('hex')
}, null, 2), {flag:'wx',mode:0o600})
const settings = JSON.parse(readFileSync('local.json','utf8'))
const url = 'http://127.0.0.1:5188'
const rs = await MongoMemoryReplSet.create({
  binary:{version:'8.3.16'}, instanceOpts:[{dbPath:dir,port:27183}],
  replSet:{count:1, name:'healthchain',storageEngine:'wiredTiger',ip:'127.0.0.1'}
})
let server, timer
async function stop(){
  clearInterval(timer)
  server?.close()
  await mongoose.disconnect()
  await rs.stop({doCleanup:false,force:false})
}
try {
  Object.assign(process.env,settings,{NODE_ENV:'development',DEV_SHOW_OTP:'true',
    MONGODB_URI:rs.getUri('healthchain'),ALLOWED_ORIGINS:url,GEMINI_API_KEY:geminiKey, ENABLE_EXTERNAL_AI:geminiKey ? 'true' : 'false',
    ...mail,SMTP_HOST:enabled ? 'smtp-relay.brevo.com' : '',SMTP_PORT:'587',TWILIO_SID:sms ? process.env.TWILIO_SID : '',S3_BUCKET:''})
  const {default:api} = await import('./src/app.js')
  const {connect} = await import('./src/config/db.js')
  const {expire} = await import('./src/services/consentService.js')
  await connect()
  if (!await mongoose.model('User').exists({})) {
    execFileSync(process.execPath,['src/seed.js'],{stdio:'inherit'})
  }
  const app = express()
  app.disable('x-powered-by')
  app.use(express.static('../frontend/dist'))
  app.use(api)
  server = app.listen(5188,'127.0.0.1')
  await once(server,'listening')
  timer = setInterval(()=>expire().catch(()=>console.error('Consent expiry failed')),60000)
  console.log('HealthChain local demo',url,'\nDemo password is in backend/local.json under SEED_PASSWORD. Ctrl+C to stop.')
  for (const signal of ['SIGINT','SIGTERM']) process.once(signal,stop)
  if(process.argv.includes('--check')){
    for(const path of ['/','/api/health']){
      const response=await fetch(url+path)
      if(!response.ok) throw Error(path+' failed')
      console.log(path,response.status)
    }
    await stop()
  }
} catch(error){await stop();throw error}

