"""PJ GPS v1 (32 bytes), matches gpsMontarPacote in the isolated GNSS sketch."""
import struct

PACKET = struct.Struct('>IIIHiiiIBB')


def decode_gps(payload):
    if len(payload) != PACKET.size:
        raise ValueError('PJ GPS v1 requer 32 bytes')
    boot, seq, sec, ms, lat, lon, alt, vel, fix, sat = PACKET.unpack(payload)
    if fix != 3 or sec == 0 or ms > 999 or abs(lat) > 900000000 or abs(lon) > 1800000000:
        raise ValueError('Fix, coordenadas ou UTC inválidos')
    return {'boot_id':boot, 'sequence':seq, 'gps_timestamp_ms':sec*1000+ms,
            'latitude':lat/1e7, 'longitude':lon/1e7, 'altitude_m':alt/100,
            'velocidade_kmh':vel*0.036, 'fix':fix, 'satelites_usados':None if sat==255 else sat}
