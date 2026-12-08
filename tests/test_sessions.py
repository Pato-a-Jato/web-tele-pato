import os,sys,json,unittest
from pathlib import Path
from unittest.mock import patch
from botocore.exceptions import ClientError
os.environ.update(SESSIONS_TABLE='test-sessions',AWS_DEFAULT_REGION='us-east-2',AWS_ACCESS_KEY_ID='test',AWS_SECRET_ACCESS_KEY='test',AWS_EC2_METADATA_DISABLED='true')
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'backend'))
import session_lambda as s

def event(route='GET /sessions',scope='telemetry/read',body=None):
    return {'routeKey':route,'requestContext':{'http':{'method':route.split()[0]},'authorizer':{'jwt':{'claims':{'token_use':'access','scope':scope,'sub':'user'}}}},'body':json.dumps(body or {})}

class Sessions(unittest.TestCase):
    def test_scope(self):
        self.assertEqual(s.lambda_handler({},None)['statusCode'],403)
        self.assertEqual(s.lambda_handler(event('POST /sessions',body={'name':'Teste 1'}),None)['statusCode'],403)
        self.assertEqual(s.lambda_handler(event('POST /sessions','telemetry/read telemetry/session-write',{'name':' '}),None)['statusCode'],400)
    def test_start_transaction(self):
        with patch.object(s,'DB') as db,patch.object(s,'now_ms',return_value=1796572800000):
            r=s.lambda_handler(event('POST /sessions','telemetry/read telemetry/session-write',{'name':'Teste 1'}),None)
            self.assertEqual(r['statusCode'],200);row=json.loads(r['body'])['session'];self.assertIsNone(row['end'])
            tx=db.transact_write_items.call_args.kwargs['TransactItems'];self.assertEqual(len(tx),2)
            self.assertEqual(tx[0]['Put']['Item']['sk'],{'S':'ACTIVE'})
            self.assertEqual(tx[1]['Put']['Item']['end'],{'NULL':True})
            self.assertEqual(tx[0]['Put']['ConditionExpression'],'attribute_not_exists(pk)')
    def test_conflict(self):
        err=ClientError({'Error':{'Code':'TransactionCanceledException'},'CancellationReasons':[{'Code':'ConditionalCheckFailed'}]},'TransactWriteItems')
        with patch.object(s,'DB') as db:
            db.transact_write_items.side_effect=err
            self.assertEqual(s.lambda_handler(event('POST /sessions','telemetry/read telemetry/session-write',{'name':'Teste 2'}),None)['statusCode'],409)
    def test_end_and_retry(self):
        sid='SESSION#1796572800000#'+'a'*32
        row={'id':sid,'name':'Teste 1','start':1796572800000,'end':None}
        with patch.object(s,'TABLE') as table,patch.object(s,'DB') as db,patch.object(s,'now_ms',return_value=1796572805000):
            table.get_item.return_value={'Item':row}
            r=s.lambda_handler(event('POST /sessions/end','telemetry/read telemetry/session-write',{'id':sid}),None)
            self.assertEqual(json.loads(r['body'])['session']['end'],1796572805000)
            tx=db.transact_write_items.call_args.kwargs['TransactItems'];self.assertEqual(tx[1]['Delete']['ExpressionAttributeValues'][':id'],{'S':sid})
            s.lambda_handler(event('POST /sessions/end','telemetry/read telemetry/session-write',{'id':sid}),None)
            self.assertEqual(db.transact_write_items.call_count,1)
    def test_list(self):
        row={'id':'abc','name':'Teste','start':1796572800000,'end':None,'created_by':'not exposed'}
        with patch.object(s,'TABLE') as table:
            table.query.return_value={'Items':[row]};table.get_item.return_value={'Item':{'id':'abc'}}
            r=json.loads(s.lambda_handler(event(),None)['body']);self.assertEqual(len(r['sessions']),1);self.assertNotIn('created_by',r['sessions'][0])
if __name__=='__main__': unittest.main()
