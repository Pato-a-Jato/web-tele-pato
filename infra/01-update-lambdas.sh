#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
export AWS_DEFAULT_REGION=us-east-2 AWS_PAGER=""
# Check both functions before making any changes; never touch ingest or IAM.
for f in patoajato-telemetria-query patoajato-sessions; do
  aws lambda get-function-configuration --function-name "$f" --query '{Name:FunctionName,Role:Role,State:State,Handler:Handler,Environment:Environment.Variables}'
 done
mkdir -p local-backup
for spec in 'patoajato-telemetria-query query-lambda.zip' 'patoajato-sessions sessions-lambda.zip'; do
  read -r f zip <<< "$spec"
  # Save original environment and revision; verify identity and table before update.
  aws lambda get-function-configuration --function-name "$f" > "local-backup/$f.json"
  python3 - "$f" <<'PY'
import json,sys
f=sys.argv[1]; c=json.load(open('local-backup/'+f+'.json')); e=c['Environment']['Variables']; q=f.endswith('-query')
assert c['FunctionName']==f and c['State']=='Active' and c['Role'].endswith('/'+f+'-role')
assert c['Handler']==('query_lambda.lambda_handler' if q else 'session_lambda.lambda_handler')
assert e['DEVICE_ID']=='LilyGo-A7670E' and e['TABLE_NAME' if q else 'SESSIONS_TABLE']==('patoajato-telemetria' if q else 'patoajato-sessoes')
assert c.get('LastUpdateStatus','Successful')=='Successful'
e['REQUIRE_AUTH']='false';json.dump({'Variables':e},open('local-backup/'+f+'-env-public.json','w'))
PY
  old_hash=$(python3 -c 'import json,sys;print(json.load(open(sys.argv[1]))["CodeSha256"])' "local-backup/$f.json")
  expected=$(openssl dgst -sha256 -binary "archive/rollback/$zip" | openssl base64 -A)
  if [[ "$old_hash" != "$expected" ]]; then
    echo "Código atual diferente do ZIP validado: $f. Interrompido para evitar sobrescrever alterações."
    exit 1
  fi
  rev=$(python3 -c 'import json,sys;print(json.load(open(sys.argv[1]))["RevisionId"])' "local-backup/$f.json")
  aws lambda update-function-code --function-name "$f" --revision-id "$rev" --zip-file "fileb://deploy/$zip" --query '{Function:FunctionName,Status:LastUpdateStatus}'
  aws lambda wait function-updated-v2 --function-name "$f"
  rev=$(aws lambda get-function-configuration --function-name "$f" --query RevisionId --output text)
  aws lambda update-function-configuration --function-name "$f" --revision-id "$rev" --environment "file://local-backup/$f-env-public.json" --query '{Function:FunctionName,Status:LastUpdateStatus}'
  aws lambda wait function-updated-v2 --function-name "$f"
  aws lambda get-function-configuration --function-name "$f" --query '{Name:FunctionName,Auth:Environment.Variables.REQUIRE_AUTH,Status:LastUpdateStatus}'
 done
