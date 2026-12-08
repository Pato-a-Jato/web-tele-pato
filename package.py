from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED
ROOT=Path(__file__).resolve().parent
OUT=ROOT/'deploy';OUT.mkdir(exist_ok=True)
for folder,name,pattern in [('site','site-amplify.zip','*'),('backend','query-lambda.zip','query_lambda.py'),('backend','sessions-lambda.zip','session_lambda.py')]:
    base=ROOT/folder
    with ZipFile(OUT/name,'w',ZIP_DEFLATED) as z:
        for p in sorted(base.rglob(pattern)):
            if p.is_file() and '__pycache__' not in p.parts:
                z.write(p,p.relative_to(base))
    print(OUT/name)
