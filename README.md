# MedeXa

MedeXa runs the HealthChain React interface and an Express API backed by MongoDB. Use fictional data only. The hosted demo is for testing and has limited storage.

## Local development

Use Node.js 22.20 or newer in the 22.x line and npm. In the repository root run

    npm install
    npm run dev

Open http://127.0.0.1:5188 and leave the terminal open. Stop with Ctrl+C. The launcher starts a local replica set, seeds a new database once and builds the React client. The first run needs network access for MongoDB. The API health endpoint is /api/health.

The demo accounts are patient@example.test, doctor@example.test and admin@example.test. Find the generated local SEED_PASSWORD in backend/local.json. The hosted database has independent credentials. The initial sample consent lasts one day.

## Provider configuration

The local server reads two optional untracked files. Use backend/.env.brevo for SMTP_USER, SMTP_PASS and SMTP_FROM, one assignment per line. Use the Brevo SMTP login, an SMTP key and a verified sender. The local fallback prints codes only in an interactive development terminal. Production requires a mail provider for email signup and reset.

Use backend/.env.ai for GEMINI_API_KEY. The chat service can rephrase fixed app instructions for signed-in patients using Gemini. User messages, chat history and patient data stay out of the provider request. Chart summaries run locally. The chatbot falls back to local instructions if the key is missing or unavailable.

## Checks

    npm run lint
    npm test
    npm run dev -- --check

Stop the local demo before the last command. Tests use a separate temporary database.

## Vercel deployment

Run npm run prepare:vercel to assemble the deployment directory. Link that directory to the existing Vercel project using the Vercel CLI. Configure MONGODB_URI for a replica set and independent JWT_ACCESS_SECRET, JWT_REFRESH_SECRET and QR_SIGNING_SECRET values of at least 32 characters. Set ALLOWED_ORIGINS to the live HTTPS origin if using a different domain. Add SMTP_USER, SMTP_PASS, SMTP_FROM and GEMINI_API_KEY as production secrets. Set ENABLE_EXTERNAL_AI=false to disable external requests. Never publish private environment files, the local database or the deployment directory to Git.

Deploy the prepared directory with the Vercel CLI from the project owner's account. Check /api/health and confirm the database is connected. Reports up to 4 MB use Atlas when no S3 bucket is configured. The deployment does not seed accounts. An unclaimed temporary Atlas cluster expires, so claim it before using the demo beyond the trial.
