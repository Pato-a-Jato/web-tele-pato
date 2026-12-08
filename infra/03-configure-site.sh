#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
source api-config.env
python3 - "$API_BASE" <<'PY'
from pathlib import Path
import sys,re
url=sys.argv[1]
assert re.fullmatch(r'https://[a-z0-9]+\.execute-api\.us-east-2\.amazonaws\.com',url),url
p=Path('site/config.js');s=p.read_text();s,n=re.subn(r"apiBase: '[^']*'", "apiBase: '"+url+"'",s,count=1);assert n==1;p.write_text(s)
PY
python3 package.py
unzip -t deploy/site-amplify.zip | tail -n 1
