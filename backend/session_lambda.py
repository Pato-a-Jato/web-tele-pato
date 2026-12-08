"""Shared test sessions; telemetry remains in the existing immutable history."""
import json, os, time, uuid, logging
from decimal import Decimal
import boto3
from boto3.dynamodb.conditions import Key
from boto3.dynamodb.types import TypeSerializer
from botocore.exceptions import ClientError

NAME = os.environ['SESSIONS_TABLE']
DEVICE = os.environ.get('DEVICE_ID', 'LilyGo-A7670E')
READ = os.environ.get('READ_SCOPE', 'telemetry/read')
WRITE = os.environ.get('WRITE_SCOPE', 'telemetry/session-write')
REQUIRE_AUTH = os.environ.get('REQUIRE_AUTH', 'true').strip().lower() != 'false'
TABLE = boto3.resource('dynamodb').Table(NAME)
DB = boto3.client("dynamodb")
SER = TypeSerializer()
LOG = logging.getLogger(__name__)

def wire(item):
    return {k: SER.serialize(v) for k,v in item.items()}

def response(status, body):
    return {'statusCode':status,'headers':{'content-type':'application/json','cache-control':'no-store'},
            'body':json.dumps(body,default=lambda x: int(x) if isinstance(x,Decimal) else str(x),ensure_ascii=False)}

def now_ms():
    return time.time_ns() // 1_000_000

def public(row):
    return {k:row[k] for k in ('id','name','start','end')}

def active():
    return TABLE.get_item(Key={'pk':DEVICE,'sk':'ACTIVE'},ConsistentRead=True).get('Item')

def list_sessions():
    # Bounded recent list. No Scan; active is included even if older than the list.
    page=TABLE.query(KeyConditionExpression=Key('pk').eq(DEVICE)&Key('sk').begins_with('SESSION#'),
                     ScanIndexForward=False,ConsistentRead=True,Limit=100)
    rows=page.get('Items',[])
    lock=active()
    if lock and not any(x['id']==lock['id'] for x in rows):
        old=TABLE.get_item(Key={'pk':DEVICE,'sk':lock['id']},ConsistentRead=True).get('Item')
        if old: rows.insert(0,old)
    return {'sessions':[public(r) for r in rows], 'truncated':bool(page.get('LastEvaluatedKey')), 'server_ms':now_ms()}

def transact(actions):
    # Low-level API expects DynamoDB AttributeValue objects.
    for action in actions:
        body=next(iter(action.values()))
        for key in ("Item", "Key", "ExpressionAttributeValues"):
            if key in body: body[key]=wire(body[key])
    DB.transact_write_items(TransactItems=actions)

def start_session(name, sub):
    start=now_ms(); sid=f'SESSION#{start:013d}#{uuid.uuid4().hex}'
    row={'pk':DEVICE,'sk':sid,'id':sid,'name':name,'start':start,'end':None,'created_by':sub}
    lock={'pk':DEVICE,'sk':'ACTIVE','id':sid}
    transact([{'Put':{'TableName':NAME,'Item':lock,'ConditionExpression':'attribute_not_exists(pk)'}},
              {'Put':{'TableName':NAME,'Item':row,'ConditionExpression':'attribute_not_exists(pk)'}}])
    return public(row)

def end_session(sid, sub):
    row=TABLE.get_item(Key={'pk':DEVICE,'sk':sid},ConsistentRead=True).get('Item')
    if not row: return None
    if row['end'] is not None: return public(row) # idempotent close
    end=max(now_ms(),int(row['start']))
    transact([{'Update':{'TableName':NAME,'Key':{'pk':DEVICE,'sk':sid},
                         'UpdateExpression':'SET #e = :e, ended_by = :u',
                         'ConditionExpression':'attribute_exists(pk) AND #e = :null',
                         'ExpressionAttributeNames':{'#e':'end'},
                         'ExpressionAttributeValues':{':e':end,':u':sub,':null':None}}},
              {'Delete':{'TableName':NAME,'Key':{'pk':DEVICE,'sk':'ACTIVE'},
                         'ConditionExpression':'id = :id','ExpressionAttributeValues':{':id':sid}}}])
    row['end']=end
    return public(row)

def lambda_handler(event, context):
    claims=event.get('requestContext',{}).get('authorizer',{}).get('jwt',{}).get('claims',{})
    method=event.get('requestContext',{}).get('http',{}).get('method')
    route=event.get('routeKey','')
    scopes=str(claims.get('scope','')).split()
    if REQUIRE_AUTH and (claims.get('token_use')!='access' or READ not in scopes):
        return response(403,{'error':'Acesso não autorizado'})
    if method=='GET' and route=='GET /sessions': return response(200,list_sessions())
    if method!='POST' or route not in ('POST /sessions','POST /sessions/end'):
        return response(405,{'error':'Rota não permitida'})
    if REQUIRE_AUTH and (WRITE not in scopes or not claims.get('sub')):
        return response(403,{'error':'Permissão de gerenciamento de sessões necessária'})
    actor = claims['sub'] if REQUIRE_AUTH else 'public-prototype'
    try:
        if event.get('isBase64Encoded') or len(event.get('body') or '')>4096: raise ValueError('Corpo inválido')
        body=json.loads(event.get('body') or '{}')
        if not isinstance(body,dict): raise ValueError('Corpo inválido')
        if route=='POST /sessions':
            name=body.get('name')
            if not isinstance(name,str) or not name.strip() or len(name.strip())>80: raise ValueError('Nome deve conter 1 a 80 caracteres')
            row=start_session(name.strip(),actor)
        else:
            import re
            sid=body.get('id')
            if not isinstance(sid,str) or not re.fullmatch(r'SESSION#\d{13}#[0-9a-f]{32}',sid): raise ValueError('Identificador inválido')
            row=end_session(sid,actor)
            if row is None: return response(404,{'error':'Sessão não encontrada'})
        return response(200,{'session':row,'server_ms':now_ms()})
    except (ValueError,TypeError) as e:
        return response(400,{'error':str(e)})
    except ClientError as e:
        if e.response['Error']['Code']=='TransactionCanceledException':
            reasons=e.response.get('CancellationReasons',[])
            if any(r.get('Code') in ('ConditionalCheckFailed','TransactionConflict') for r in reasons):
                return response(409,{'error':'Sessão alterada por outro operador. Atualize a lista.'})
        LOG.exception('Falha na persistência de sessão')
        raise
