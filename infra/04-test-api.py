"""Real HTTP smoke tests: creates and closes one labeled test session."""
import json, sys, time, urllib.request, urllib.error, urllib.parse
base=sys.argv[1].rstrip('/')
def call(path, data=None):
    req=urllib.request.Request(base+path,data=None if data is None else json.dumps(data).encode(),headers={'Content-Type':'application/json'} if data is not None else {})
    try:
        with urllib.request.urlopen(req,timeout=25) as r: return r.status,json.load(r)
    except urllib.error.HTTPError as e:
        return e.code,json.load(e)
def check(label, path, expected=200, data=None):
    status,body=call(path,data);print(f'{label}: HTTP {status}',flush=True)
    if status!=expected: raise RuntimeError(f'{label}: {status} — {body.get("error","verifique logs")}')
    return body
q={'kind':'TELEMETRIA','start_ms':1796518348972,'end_ms':1796518408972,'limit':10}
p=check('Consulta sem login','/telemetry?'+urllib.parse.urlencode(q));assert p['count']==10 and p['next_cursor'];assert any(x['sequence']==8924 for x in p['items']);print('Primeira página:',p['count'],'registros')
p2=check('Paginação','/telemetry?'+urllib.parse.urlencode({**q,'cursor':p['next_cursor']}));assert p2['count']==2 and p2['next_cursor'] is None;assert not ({x['sk'] for x in p['items']}&{x['sk'] for x in p2['items']});print('Segunda página:',p2['count'],'registros')
initial=check('Listagem sem login','/sessions');assert not any(s['end'] is None for s in initial['sessions']), 'Sessão ativa existente; não alterada.'
sid=None
try:
    s=check('Início sem login','/sessions',data={'name':'[TESTE] API publica'})['session'];sid=s['id'];assert s['end'] is None
    time.sleep(2.2)
    check('Bloqueio de segunda sessão','/sessions',409,{'name':'[TESTE] conflito'})
    time.sleep(2.2)
    end=check('Encerramento sem login','/sessions/end',data={'id':sid})['session'];assert end['end'] is not None
    sid=None
finally:
    if sid:
        print('Tentando encerrar exclusivamente a sessão criada pelo teste:',sid)
        time.sleep(2.2)
        status,_=call('/sessions/end',{'id':sid});print('Encerramento de recuperação:',status)
final=check('Listagem final','/sessions');assert any(s['id']==end['id'] and s['end']==end['end'] for s in final['sessions']);print('TODOS OS TESTES HTTP APROVADOS')
