let startup
async function initialize() {
  process.env.NODE_ENV = 'production'
  process.env.ALLOWED_ORIGINS ||= 'https://medexa-pi.vercel.app'
  process.env.ENABLE_EXTERNAL_AI ??= process.env.GEMINI_API_KEY ? 'true' : 'false'
  if (process.env.SMTP_USER && process.env.SMTP_PASS && process.env.SMTP_FROM) process.env.SMTP_HOST ||= 'smtp-relay.brevo.com'
  process.env.DEV_SHOW_OTP = 'false'
  process.env.TRUST_PROXY_HOPS = '1'
  const {default:app} = await import('../src/app.js')
  const {connect} = await import('../src/config/db.js')
  await connect()
  return app
}
export default async function handler(req,res) {
  res.setHeader('Cache-Control','no-store')
  try {
    if (!process.env.MONGODB_URI) throw Error('Database not configured')
    startup ||= initialize()
    const app = await startup
    return app(req,res)
  } catch {
    startup = undefined
    res.statusCode = 503
    res.setHeader('Content-Type','application/json')
    res.end(JSON.stringify({error:'The hosted API is not connected yet. Please use the local app for now.'}))
  }
}

