"""Generate browser-visible configuration in the Amplify build, not in Git."""
import json
import os
import re
import shutil
from pathlib import Path
from urllib.parse import urlsplit

api = os.environ.get('PJ_API_BASE', '').strip().rstrip('/')
key = os.environ.get('PJ_GOOGLE_MAPS_KEY', '').strip()
url = urlsplit(api)
if not api or url.scheme != 'https' or not url.hostname or url.username or url.password or url.query or url.fragment:
    raise SystemExit('Configure PJ_API_BASE com o endpoint HTTPS da API Gateway.')
if key and not re.fullmatch(r'[A-Za-z0-9_-]+', key):
    raise SystemExit('PJ_GOOGLE_MAPS_KEY tem formato inválido.')
config = {'apiBase': api, 'googleMapsKey': key, 'device': 'LilyGo-A7670E', 'pollMs': 1000}
root = Path(__file__).resolve().parents[1]
dist = root / 'dist'
if dist.exists():
    shutil.rmtree(dist)
shutil.copytree(root / 'site', dist)
path = dist / 'config.js'
path.write_text('// Gerado no build Amplify. Valores públicos, nunca segredos.\nexport const CONFIG = ' + json.dumps(config, ensure_ascii=False, indent=2) + ';\n', encoding='utf-8')
print('Configuração gerada; Google Maps ' + ('configurado' if key else 'não configurado (OpenStreetMap)'))
