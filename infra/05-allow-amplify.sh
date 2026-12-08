#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
export AWS_DEFAULT_REGION=us-east-2 AWS_PAGER=""
source api-config.env
ORIGIN=${1%/}
CORS=$(python3 - "$ORIGIN" <<'PY'
import json,sys,re
origin=sys.argv[1]
assert re.fullmatch(r'https://[a-z0-9-]+\.[a-z0-9]+\.amplifyapp\.com',origin),'Informe a origem HTTPS do Amplify, sem caminhos.'
print(json.dumps({'AllowOrigins':['http://localhost:8000','http://127.0.0.1:8000',origin],'AllowMethods':['GET','POST','OPTIONS'],'AllowHeaders':['content-type'],'MaxAge':300}))
PY
)
aws apigatewayv2 update-api --api-id "$API_ID" --cors-configuration "$CORS" --query '{Name:Name,Cors:CorsConfiguration}'
