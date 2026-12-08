"""Read-only HTTP API v2 for the unified PJv3 DynamoDB records."""
import base64
import binascii
import json
import logging
import os
import re
from datetime import datetime, timezone, timedelta
from decimal import Decimal

import boto3
from boto3.dynamodb.conditions import Key
from botocore.exceptions import ClientError

TABLE = boto3.resource('dynamodb').Table(os.environ['TABLE_NAME'])
DEVICE = os.environ.get('DEVICE_ID', 'LilyGo-A7670E')
SCOPE = os.environ.get('READ_SCOPE', 'telemetry/read')
# Fail closed unless explicitly configured for the public prototype.
REQUIRE_AUTH = os.environ.get('REQUIRE_AUTH', 'true').strip().lower() != 'false'
KIND = 'TELEMETRIA'
DAY_MS = 86_400_000
MAX_LIMIT = 500
logger = logging.getLogger(__name__)
logger.setLevel(logging.INFO)

FIELDS = (
    'pk', 'sk', 'device_id', 'tipo', 'protocolo', 'timestamp_ms',
    'timestamp_iso', 'boot_id', 'sequence', 'rpm', 'velocidade_kmh',
    'pressao_oleo_bar', 'temperatura_oleo_c', 'temperatura_motor_c',
    'pressao_combustivel_bar', 'tps_percent', 'map_bar', 'temperatura_ar_c',
    'temperatura_exaustao_c', 'lambda_raw', 'temperatura_combustivel_c',
    'marcha_raw', 'erro_ecu_raw', 'gps_fix', 'latitude', 'longitude',
    'altitude_m', 'velocidade_gps_kmh', 'satelites', 'gps_utc_epoch',
    'gps_timestamp_iso'
)
NAMES = {f'#f{i}': field for i, field in enumerate(FIELDS)}
PROJECTION = ','.join(NAMES)


def json_number(value):
    if isinstance(value, Decimal):
        return int(value) if value == value.to_integral_value() else float(value)
    raise TypeError(type(value).__name__)


def response(status, value):
    return {'statusCode': status,
            'headers': {'content-type': 'application/json', 'cache-control': 'no-store'},
            'body': json.dumps(value, default=json_number, allow_nan=False, separators=(',', ':'))}


def day(ms):
    return datetime.fromtimestamp(ms / 1000, tz=timezone.utc).date()


def partition(date):
    return f'{DEVICE}#{KIND}#{date.isoformat()}'


def encode_cursor(date, key, start, end):
    value = [DEVICE, KIND, date.isoformat(), key, start, end]
    return base64.urlsafe_b64encode(json.dumps(value, separators=(',', ':')).encode()).decode().rstrip('=')


def decode_cursor(token, start, end):
    if not isinstance(token, str) or len(token) > 512:
        raise ValueError('Cursor invalido')
    try:
        device, kind, ds, key, a, b = json.loads(base64.b64decode(token + '=' * (-len(token) % 4), altchars=b'-_', validate=True))
        date = datetime.strptime(ds, '%Y-%m-%d').date()
        if (device, kind, a, b) != (DEVICE, KIND, start, end) or not day(start) <= date <= day(end):
            raise ValueError()
        if key is not None and (not isinstance(key, str) or not re.fullmatch(r'\d{13}#[0-9A-F]{8}#\d{10}', key)
                                or not start <= int(key[:13]) <= end or day(int(key[:13])) != date):
            raise ValueError()
        return date, key
    except (ValueError, TypeError, OverflowError, UnicodeError, binascii.Error) as error:
        raise ValueError('Cursor invalido') from error


def read_page(start, end, limit, cursor=None):
    date, last = decode_cursor(cursor, start, end) if cursor else (day(end), None)
    items = []
    while date >= day(start):
        pk = partition(date)
        kwargs = dict(KeyConditionExpression=Key('pk').eq(pk) & Key('sk').between(f'{start:013d}#', f'{end:013d}#~'),
                      ScanIndexForward=False, Limit=limit-len(items),
                      ProjectionExpression=PROJECTION, ExpressionAttributeNames=NAMES,
                      ConsistentRead=False)
        if last is not None:
            kwargs['ExclusiveStartKey'] = {'pk': pk, 'sk': last}
        page = TABLE.query(**kwargs)
        items.extend(page.get('Items', []))
        lek = page.get('LastEvaluatedKey')
        if lek:
            return items, encode_cursor(date, lek['sk'], start, end)
        date -= timedelta(days=1)
        last = None
        if len(items) >= limit:
            return items, encode_cursor(date, None, start, end) if date >= day(start) else None
    return items, None


def lambda_handler(event, context):
    # API Gateway JWT authorizer must verify signature, issuer, audience, expiry and scope.
    # Console events mimic this context for internal testing only.
    request = event.get('requestContext') or {}
    claims = ((request.get('authorizer') or {}).get('jwt') or {}).get('claims') or {}
    if REQUIRE_AUTH and (claims.get('token_use') != 'access' or SCOPE not in str(claims.get('scope', '')).split()):
        return response(403, {'error': 'Acesso nao autorizado'})
    if (request.get('http') or {}).get('method') != 'GET':
        return response(405, {'error': 'Metodo nao permitido'})
    try:
        q = event.get('queryStringParameters') or {}
        if q.get('kind', KIND) != KIND:
            raise ValueError('kind deve ser TELEMETRIA')
        start, end = int(q['start_ms']), int(q['end_ms'])
        if not 1_000_000_000_000 <= start <= end <= 9_999_999_999_999 or end - start > DAY_MS:
            raise ValueError('Intervalo invalido (maximo 24 horas)')
        limit = int(q.get('limit', MAX_LIMIT))
        if not 1 <= limit <= MAX_LIMIT:
            raise ValueError('Limite invalido (1 a 500)')
        items, cursor = read_page(start, end, limit, q.get('cursor'))
    except (ValueError, KeyError, TypeError, OverflowError) as error:
        return response(400, {'error': str(error)})
    except ClientError:
        logger.exception('Falha na consulta ao DynamoDB')
        return response(502, {'error': 'Falha na consulta ao banco'})
    return response(200, {'device_id': DEVICE, 'kind': KIND, 'items': items,
                          'count': len(items), 'next_cursor': cursor})
