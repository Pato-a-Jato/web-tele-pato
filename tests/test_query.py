import os, json, unittest, sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'backend'))
from datetime import datetime, timezone
from decimal import Decimal
from unittest.mock import patch
from botocore.exceptions import ClientError
os.environ.update(TABLE_NAME='test', AWS_DEFAULT_REGION='us-east-2', AWS_ACCESS_KEY_ID='test', AWS_SECRET_ACCESS_KEY='test', AWS_EC2_METADATA_DISABLED='true')
import query_lambda as q

T = int(datetime(2026, 12, 6, tzinfo=timezone.utc).timestamp()*1000)

def event(start=T, end=T+5000, **extra):
    return {'requestContext': {'http': {'method': 'GET'}, 'authorizer': {'jwt': {'claims': {'token_use': 'access', 'scope': 'openid telemetry/read'}}}}, 'queryStringParameters': {'start_ms': str(start), 'end_ms': str(end), **extra}}

def item(t=T, **extra):
    return {'pk': q.partition(q.day(t)), 'sk': f'{t:013d}#12345678#0000000001', 'timestamp_ms': Decimal(t), 'gps_fix': False, 'rpm': Decimal(0), **extra}

class Tests(unittest.TestCase):
    def test_auth(self):
        self.assertEqual(q.lambda_handler({}, None)['statusCode'], 403)
        e=event();e['requestContext']['authorizer']['jwt']['claims']['token_use']='id'
        self.assertEqual(q.lambda_handler(e,None)['statusCode'],403)
    def test_method(self):
        e=event();e['requestContext']['http']['method']='POST'
        self.assertEqual(q.lambda_handler(e,None)['statusCode'],405)
    def test_range_kind_limit(self):
        for e in (event(T,T+q.DAY_MS+1),event(T+1,T),event(kind='CAN'),event(limit='0'),event(limit='501')):
            self.assertEqual(q.lambda_handler(e,None)['statusCode'],400)
    def test_valid_fix_and_zero(self):
        a=item(gps_fix=True, latitude=Decimal('-25.1234567'), longitude=Decimal('-52.1234567'), velocidade_gps_kmh=Decimal('0.0'), velocidade_kmh=Decimal('2.5'), satelites=Decimal(8), gps_utc_epoch=Decimal(1796515200))
        with patch.object(q,'TABLE') as t:
            t.query.return_value={'Items':[a]}
            r=q.lambda_handler(event(),None);b=json.loads(r['body'])
            self.assertEqual(r['statusCode'],200);self.assertEqual(b['kind'],'TELEMETRIA');self.assertEqual(b['count'],1)
            self.assertIs(b['items'][0]['gps_fix'],True);self.assertEqual(b['items'][0]['rpm'],0)
            self.assertEqual(b['items'][0]['latitude'],-25.1234567);self.assertEqual(b['items'][0]['velocidade_gps_kmh'],0);self.assertEqual(b['items'][0]['velocidade_kmh'],2.5)
            self.assertFalse(t.query.call_args.kwargs['ScanIndexForward'])
    def test_no_fix(self):
        with patch.object(q,'TABLE') as t:
            t.query.return_value={'Items':[item()]}
            b=json.loads(q.lambda_handler(event(),None)['body'])['items'][0]
            self.assertIs(b['gps_fix'],False);self.assertNotIn('latitude',b);self.assertEqual(b['rpm'],0)
    def test_cross_midnight(self):
        with patch.object(q,'TABLE') as t:
            t.query.side_effect=[{'Items':[item(T+1)]},{'Items':[item(T-1)]}]
            rows,cur=q.read_page(T-1000,T+1000,10)
            self.assertEqual([int(i['timestamp_ms']) for i in rows],[T+1,T-1]);self.assertIsNone(cur)
            self.assertEqual(t.query.call_count,2)
            for call, date in zip(t.query.call_args_list, [q.day(T),q.day(T-1)]):
                condition=call.kwargs['KeyConditionExpression'].get_expression()['values'][0]
                self.assertEqual(condition.get_expression()['values'][1],q.partition(date))
    def test_pagination(self):
        a=item();key={'pk':a['pk'],'sk':a['sk']}
        with patch.object(q,'TABLE') as t:
            t.query.side_effect=[{'Items':[a],'LastEvaluatedKey':key},{'Items':[]}]
            rows,cur=q.read_page(T,T+1000,1);self.assertTrue(cur)
            self.assertEqual(q.decode_cursor(cur,T,T+1000)[1],a['sk'])
            q.read_page(T,T+1000,1,cur);self.assertEqual(t.query.call_args.kwargs['ExclusiveStartKey'],key)
            with self.assertRaises(ValueError):q.decode_cursor(cur,T,T+2000)
    def test_page_boundary(self):
        with patch.object(q,'TABLE') as t:
            t.query.return_value={'Items':[item(T)]}
            rows,cur=q.read_page(T-1000,T+1000,1)
            self.assertEqual(q.decode_cursor(cur,T-1000,T+1000),(q.day(T-1),None))
    def test_empty(self):
        with patch.object(q,'TABLE') as t:
            t.query.return_value={'Items':[]}
            b=json.loads(q.lambda_handler(event(),None)['body']);self.assertEqual(b['items'],[]);self.assertIsNone(b['next_cursor'])
    def test_bad_cursor(self):
        self.assertEqual(q.lambda_handler(event(cursor='!!!'),None)['statusCode'],400)
    def test_denied(self):
        with patch.object(q,'TABLE') as t, patch.object(q.logger,'exception'):
            t.query.side_effect=ClientError({'Error':{'Code':'AccessDeniedException','Message':'denied'}},'Query')
            self.assertEqual(q.lambda_handler(event(),None)['statusCode'],502)

if __name__=='__main__':unittest.main()
