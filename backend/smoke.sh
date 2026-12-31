#!/usr/bin/env bash
# Local demo only. Revokes one seeded grant and creates a replacement.
set -euo pipefail
API=http://127.0.0.1:8000/api
read -rsp "Demo password: " PASS
echo
login() {
  jq -nc --arg id "$1@example.test" --arg pw "$PASS" '{identifier:$id,password:$pw}' |
  curl -fsS "$API/auth/login/" -H 'Content-Type: application/json' -d @- | jq -er .access
}
P=$(login patient)
D=$(login doctor)
unset PASS
patient() { curl -fsS -H "Authorization: Bearer $P" "$@"; }
doctor() { curl -fsS -H "Authorization: Bearer $D" "$@"; }
H='Content-Type: application/json'
QR=$(patient "$API/generate-qr/" | jq -cer '{qr_value}')
RESULT=$(doctor "$API/lookup-qr/" -H "$H" -d "$QR")
echo "$RESULT" | jq -e '.has_consent == true'
ID=$(echo "$RESULT" | jq -er .patient.id)
doctor "$API/records/" -F "patient=$ID" -F type=Report -F title=Demo -F "file=@${1:?Pass a demo PDF path};type=application/pdf" | jq -e '{id,type}'
CID=$(patient "$API/consents/?status=approved" | jq -er '.results[0].id')
patient -X PATCH "$API/consents/$CID/update_status/" -H "$H" -d '{"status":"revoked"}' | jq -e .status
doctor "$API/lookup-qr/" -H "$H" -d "$QR" | jq -e '.has_consent == false and (.records|length)==0'
NEW=$(doctor "$API/consents/" -H "$H" -d "$(jq -nc --arg id "$ID" '{patient:$id,scope:"Full Records"}')" | jq -er .id)
patient -X PATCH "$API/consents/$NEW/update_status/" -H "$H" -d '{"status":"approved","expires_at":null}' | jq -e .status
