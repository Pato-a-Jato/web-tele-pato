"""Optional GPS ingestion; does not change the existing CAN Lambda."""
import base64
import binascii
import logging
from datetime import datetime, timezone, timedelta
from decoder_gps import decode_gps
from storage import save_telemetry

logger = logging.getLogger()
logger.setLevel(logging.INFO)


def build_record(event):
    topic = event['topic'].split('/')
    if topic != ['LilyGo-A7670E','telemetria','gps']:
        raise ValueError('Tópico GPS inválido')
    ms = event['timestamp_ms']
    if type(ms) is not int or ms < 0:
        raise ValueError('Timestamp AWS inválido')
    data = base64.b64decode(event['data'], validate=True)
    iso = (datetime(1970,1,1,tzinfo=timezone.utc)+timedelta(milliseconds=ms)).isoformat(timespec='milliseconds')
    return {'device_id':topic[0], 'tipo':'GPS', 'protocolo':'PJGPSv1', 'timestamp_ms':ms,
            'timestamp_iso':iso, 'payload_hex':data.hex().upper(), **decode_gps(data)}


def lambda_handler(event, context):
    try:
        record = build_record(event)
    except (ValueError, KeyError, TypeError, AttributeError, OverflowError, binascii.Error) as e:
        logger.warning('Pacote GPS descartado: %s',e)
        return {'ok':False,'erro':str(e)}
    inserted = save_telemetry(record)
    return {'ok':True,'duplicado':not inserted,'sequence':record['sequence']}
