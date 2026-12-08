#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
export AWS_DEFAULT_REGION=us-east-2 AWS_PAGER=""
NAME=patoajato-telemetria-api
if [[ $(aws apigatewayv2 get-apis --query "length(Items[?Name=='$NAME'])" --output json) != 0 ]]; then
  echo 'API de mesmo nome já existe. Interrompido; confira os recursos antes de repetir.'; exit 1
fi
ACCOUNT=$(aws sts get-caller-identity --query Account --output text)
Q=patoajato-telemetria-query
S=patoajato-sessions
for f in "$Q" "$S"; do
  [[ $(aws lambda get-function-configuration --function-name "$f" --query Environment.Variables.REQUIRE_AUTH --output text) == false ]] || { echo "Modo público não confirmado em $f"; exit 1; }
done
API_ID=$(aws apigatewayv2 create-api --name "$NAME" --protocol-type HTTP --cors-configuration '{"AllowOrigins":["http://localhost:8000","http://127.0.0.1:8000"],"AllowMethods":["GET","POST","OPTIONS"],"AllowHeaders":["content-type"],"MaxAge":300}' --query ApiId --output text)
API_BASE=$(aws apigatewayv2 get-api --api-id "$API_ID" --query ApiEndpoint --output text)
printf 'API_ID=%s\nAPI_BASE=%s\n' "$API_ID" "$API_BASE" > api-config.env
cat api-config.env
Q_ARN=$(aws lambda get-function-configuration --function-name "$Q" --query FunctionArn --output text)
S_ARN=$(aws lambda get-function-configuration --function-name "$S" --query FunctionArn --output text)
QI=$(aws apigatewayv2 create-integration --api-id "$API_ID" --integration-type AWS_PROXY --integration-uri "$Q_ARN" --integration-method POST --payload-format-version 2.0 --query IntegrationId --output text)
SI=$(aws apigatewayv2 create-integration --api-id "$API_ID" --integration-type AWS_PROXY --integration-uri "$S_ARN" --integration-method POST --payload-format-version 2.0 --query IntegrationId --output text)
for spec in 'GET /telemetry' 'GET /sessions' 'POST /sessions' 'POST /sessions/end'; do
  method=${spec%% *}; path=${spec#* }; integration=$SI; f=$S
  [[ "$path" != /telemetry ]] || { integration=$QI; f=$Q; }
  aws apigatewayv2 create-route --api-id "$API_ID" --route-key "$spec" --authorization-type NONE --target "integrations/$integration" --query '{Route:RouteKey,Auth:AuthorizationType}'
  sid="pj-${API_ID}-${method}-${path//\//-}"
  aws lambda add-permission --function-name "$f" --statement-id "$sid" --action lambda:InvokeFunction --principal apigateway.amazonaws.com --source-account "$ACCOUNT" --source-arn "arn:aws:execute-api:us-east-2:$ACCOUNT:$API_ID/*/$method$path" --query Statement --output text
 done
# Create the stage last: no public endpoint until all routes and permissions exist.
aws apigatewayv2 create-stage --api-id "$API_ID" --stage-name '$default' --auto-deploy --default-route-settings 'ThrottlingBurstLimit=5,ThrottlingRateLimit=2' --route-settings '{"POST /sessions":{"ThrottlingBurstLimit":2,"ThrottlingRateLimit":0.5},"POST /sessions/end":{"ThrottlingBurstLimit":2,"ThrottlingRateLimit":0.5}}' --query '{Stage:StageName,AutoDeploy:AutoDeploy,Default:DefaultRouteSettings}'
aws apigatewayv2 get-routes --api-id "$API_ID" --query 'Items[].{Route:RouteKey,Auth:AuthorizationType}' --output table
printf '\nAPI: %s\n' "$API_BASE"
