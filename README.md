# HealthChain local demo

Use Windows PowerShell and Node.js 22.20.0 (tested) with npm. Extract the ZIP to a writable directory. In the HealthChain folder containing this README, run

    npm.cmd install
    npm.cmd run dev

Setup installs both locked dependency trees. Internet access is needed for installation and the first MongoDB 8.3.16 binary download unless cached. No separate database service or Atlas account is needed. On subsequent launches just run npm.cmd run dev. This rebuilds React and starts Express with a private local development replica set. Leave the terminal open. Press Ctrl+C to stop.

Open http://127.0.0.1:5188 and check http://127.0.0.1:5188/api/health if needed. Use the exact address shown. Allow ports 5188 and 27183 on loopback. If a port is busy, stop your previous demo instance before retrying.

## Accounts

Select Patient, Doctor or Admin (under More if hidden). Sign in using patient@example.test, doctor@example.test or admin@example.test. All three use the SEED_PASSWORD value generated on first launch in backend/local.json. To display only that password from another PowerShell in this folder, run

    (Get-Content .\backend\local.json -Raw | ConvertFrom-Json).SEED_PASSWORD

Keep local.json private. The first run seeds synthetic users, a visit, a vital and a 24-hour consent. After expiry request new consent as the doctor and approve it as the patient. Development OTP codes appear in the interactive server terminal. SMS, email, cloud storage and external AI are disabled in local mode. Uploads stay in backend/uploads. The local health ID is a demo identifier.

## Checks

    npm.cmd run lint
    npm.cmd test
    npm.cmd run dev -- --check

The last command checks the home page and API then exits. Stop any running copy first. Tests create an isolated temporary database.

## Scope

Use synthetic data only. Local MongoDB uses loopback without database authentication. This is a development launcher, unsuitable for production or real medical data. No existing database or .env is imported. Keep backend/local-db, backend/local.json and backend/uploads together and private. The original backend deployment files are separate from the local launcher. The root commands are the supported local workflow.


For optional real SMS, set HEALTHCHAIN_SMS=true and TWILIO_SID, TWILIO_TOKEN and TWILIO_FROM in the server shell before starting. Use a configured SMS sender. Charges may apply. Keep credentials private and out of frontend files.

## Email verification for new patients and providers

Verify a sender in Brevo. In backend/.env.brevo, enter the SMTP login as SMTP_USER, a new SMTP key as SMTP_PASS, and the verified sender email address as SMTP_FROM. Keep this file private. Do not put credentials in frontend code. The server uses smtp-relay.brevo.com on port 587 with STARTTLS.

Restart npm run dev. With all three settings blank, local codes appear in the interactive server terminal only. With all three filled, email codes go through Brevo. Check the inbox and spam folder. Codes expire after five minutes. Wait one minute before requesting another. The verified email is the login ID. Existing phone accounts retain their original login.
