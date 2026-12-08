#!/usr/bin/env bash
# Emergency shutdown of ONLY the new public API stage; no data or Lambda deleted.
set -euo pipefail
cd "$(dirname "$0")/.."
export AWS_DEFAULT_REGION=us-east-2 AWS_PAGER=""
source api-config.env
[[ $(aws apigatewayv2 get-api --api-id "$API_ID" --query Name --output text) == patoajato-telemetria-api ]]
aws apigatewayv2 delete-stage --api-id "$API_ID" --stage-name '$default'
echo 'Stage público removido. Ingestão e tabelas preservadas. Para reabrir, crie o stage com limites; não repita create-api.'
