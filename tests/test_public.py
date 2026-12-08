import json, os, sys, unittest
from pathlib import Path
from unittest.mock import patch
os.environ.update(TABLE_NAME='test',SESSIONS_TABLE='test-sessions',AWS_DEFAULT_REGION='us-east-2',AWS_ACCESS_KEY_ID='test',AWS_SECRET_ACCESS_KEY='test',AWS_EC2_METADATA_DISABLED='true')
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'backend'))
import query_lambda as q
import session_lambda as s

class Public(unittest.TestCase):
    def test_query_without_auth(self):
        e={'requestContext':{'http':{'method':'GET'}},'queryStringParameters':{'kind':'TELEMETRIA','start_ms':'1796518348972','end_ms':'1796518408972'}}
        with patch.object(q,'REQUIRE_AUTH',False),patch.object(q,'read_page',return_value=([{'rpm':0,'gps_fix':False}],None)):
            r=q.lambda_handler(e,None);self.assertEqual(r['statusCode'],200);self.assertEqual(json.loads(r['body'])['count'],1)
            e['queryStringParameters']['limit']='501';self.assertEqual(q.lambda_handler(e,None)['statusCode'],400)
    def test_public_list(self):
        e={'routeKey':'GET /sessions','requestContext':{'http':{'method':'GET'}}}
        with patch.object(s,'REQUIRE_AUTH',False),patch.object(s,'list_sessions',return_value={'sessions':[]}):
            self.assertEqual(s.lambda_handler(e,None)['statusCode'],200)
    def test_public_write(self):
        e={'routeKey':'POST /sessions','requestContext':{'http':{'method':'POST'},'authorizer':{'jwt':{'claims':{'sub':'forged'}}}},'body':json.dumps({'name':'Teste'})}
        with patch.object(s,'REQUIRE_AUTH',False),patch.object(s,'start_session',return_value={'id':'test'}) as start:
            self.assertEqual(s.lambda_handler(e,None)['statusCode'],200);start.assert_called_once_with('Teste','public-prototype')
    def test_public_end(self):
        sid='SESSION#1796518348972#'+'a'*32
        e={'routeKey':'POST /sessions/end','requestContext':{'http':{'method':'POST'}},'body':json.dumps({'id':sid})}
        with patch.object(s,'REQUIRE_AUTH',False),patch.object(s,'end_session',return_value={'id':sid}) as end:
            self.assertEqual(s.lambda_handler(e,None)['statusCode'],200);end.assert_called_once_with(sid,'public-prototype')
    def test_auth_default_still_rejects(self):
        with patch.object(q,'REQUIRE_AUTH',True),patch.object(s,'REQUIRE_AUTH',True):
            self.assertEqual(q.lambda_handler({},None)['statusCode'],403);self.assertEqual(s.lambda_handler({},None)['statusCode'],403)
