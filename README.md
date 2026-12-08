# Pato a Jato — Telemetria v1.0.1 (PJ v3)

Frontend oficial de monitoramento, ainda conectado à API pública de testes existente. **Não é uma implantação autenticada de produção.** Esta atualização não modifica o firmware, ingestão, tabelas, permissões IAM nem as Lambdas.

## Correções v1.0.1

- Painel GNSS sem encolhimento e recorte de conteúdo.
- Marcador maior com halo contrastante nos dois mapas; ponto amarelo quando não há rumo confiável.
- Configuração padrão sem chaves; build e intervalo de 1 s preservados.

## Alterações v1.0

- Cabeçalho compacto, controles de sessão lado a lado em telas largas, mapa com 55% da área principal e maior largura útil. Layout responsivo.
- Consulta ao endpoint existente a cada 1 s, medida entre inícios de consultas quando a resposta é rápida. Nunca sobrepõe consultas automáticas. Em caso de falha, espera progressiva de 2, 4, 8, 16 e até 30 s. Ao voltar à aba visível, retoma a consulta. Histórico fixo não consulta automaticamente.
- Primeira leitura do intervalo completo, depois consultas incrementais com 15 s de sobreposição, deduplicadas pela chave `sk`. Não redesenha indicadores/gráficos/mapa se o conjunto de dados for idêntico; também trata amostras que expiram da janela móvel. O mapa conserva as polilinhas e atualiza suas coordenadas.
- Google Maps JavaScript API, com alternativa Leaflet/OpenStreetMap. A chave do navegador é pública e precisa de restrição por origem e API.
- Deploy GitHub → Amplify Hosting, sem dependências npm.

## Testar no computador

Edite `site/config.js` **localmente** para preencher `apiBase` com o endpoint existente da HTTP API (sem `/telemetry`) e `googleMapsKey` se disponível. Deixe ambos vazios para a demonstração local. Não coloque senhas, chaves AWS ou certificados em arquivos do site.

```bash
python3 -m http.server 8000 --bind 127.0.0.1 --directory site
```

Abra http://localhost:8000. Para conferir 1 Hz, abra DevTools → Network → Fetch/XHR, filtre por `telemetry` e observe a distância entre os inícios das consultas. Um registro pode aparecer depois do próximo ciclo por causa de latência, consistência eventual e horários. A sobreposição recupera atrasos dentro de sua janela; não garante recuperação ilimitada. Um evento por insert em tempo real exigiria push separado (DynamoDB Streams → Lambda → WebSocket, por exemplo).

## Google Maps

No Google Cloud Console, com o projeto da equipe e faturamento habilitado por seu responsável, habilite somente Maps JavaScript API. Crie uma chave de navegador, restrinja a Websites e à Maps JavaScript API. Autorize `http://localhost:8000/*`, `http://127.0.0.1:8000/*` e a URL HTTPS específica da branch Amplify com `/*`. Não use `*.amplifyapp.com`. Configure quotas, alertas de custo e uma chave separada de teste, se possível. A chave é visível no navegador mesmo quando definida no Amplify.

Documentação: https://developers.google.com/maps/documentation/javascript/get-api-key?hl=pt-BR

## GitHub e Amplify Hosting (Ohio / us-east-2)

1. Crie um repositório GitHub privado da equipe, vazio. Na raiz deste projeto (a pasta que contém `amplify.yml`):

```bash
git init -b main
git add .
git commit -m "Telemetria web v1.0"
git remote add origin https://github.com/ORGANIZACAO/REPOSITORIO.git
git push -u origin main
```

Confirme antes de `git add` que `site/config.js` não tem chaves ou credenciais reais e que não há arquivos secretos. O `.gitignore` já exclui `dist/`, `.env`, chaves, certificados PEM e ZIPs de deploy.

2. No Amplify Hosting, crie uma nova aplicação conectada a GitHub, autorize somente o repositório necessário, selecione `main`. Preserve o deploy manual anterior até validar o novo. Use `amplify.yml` da raiz (gera `dist/`, sem npm).
3. Em Hosting → Environment variables (ou Advanced settings do primeiro build), defina `PJ_API_BASE` = URL HTTPS existente do API Gateway, sem rota, e `PJ_GOOGLE_MAPS_KEY` = chave de navegador restrita (opcional). Se `PJ_API_BASE` faltar, o build falha deliberadamente para evitar publicar uma demonstração por engano. Se não houver chave, o mapa usa OpenStreetMap. Faça novo deploy após alterar variáveis.
4. Autorize a origem exata do novo Amplify no CORS da HTTP API, mantendo origens que ainda usa. O script antigo `infra/05-allow-amplify.sh` substitui a lista, por isso não execute se precisar preservar o endereço antigo ou outros domínios. Adicione também o novo domínio à restrição de referenciador da chave Google Maps.
5. Valide CAN, GNSS, histórico, sessões, exportação, atualização e mapa. Não execute `infra/01-update-lambdas.sh` nem `infra/02-create-api.sh` para esta atualização de frontend; esses scripts são históricos e não são necessários.

Para simular o build local:

```bash
PJ_API_BASE=https://EXEMPLO.execute-api.us-east-2.amazonaws.com python3 scripts/configure_build.py
python3 -m http.server 8000 --bind 127.0.0.1 --directory dist
```

## Custos e segurança antes da publicação

Uma aba ativa a 1 Hz pode gerar cerca de 3.600 consultas/hora (mais paginação e lista de sessões). A configuração anterior da HTTP API prevê 2 req/s por rota padrão, burst 5. Várias abas podem disputar esse limite e receber HTTP 429; confirme as configurações e custos com o responsável AWS. A API é pública, inclusive os endpoints de criar/encerrar sessão. CORS e um repositório privado não protegem o backend. Para produção pública, autentique as rotas (especialmente escritas) e restrinja acesso a dados reais de localização; não exponha trajetos de pessoas nem dados privados. Não há alteração de autenticação neste pacote.

## Validação desta versão

21 testes Python e 93 verificações JS passaram, incluindo 9 novas verificações de merge e cadência. Sintaxe JS validada. O teste Chromium não pôde navegar no ambiente de execução (ERR_BLOCKED_BY_ADMINISTRATOR). Testes com AWS, chave Google real e validação visual em navegador permanecem pendentes.

---

## Referência histórica da v0.8 (backend e implantação manual)

Aplicação estática HTML/CSS/JS. Sem npm, SSR ou Cognito. Preserva cartões, mapa, reprodução temporal, sessões e exportação. A ingestão PJ v3 de 62 bytes já implantada não é alterada. A Query consulta `LilyGo-A7670E#TELEMETRIA#YYYY-MM-DD` e a interface separa os valores CAN e GPS para reutilizar as visualizações. `gps_fix` booleano significa fix válido, não fix 3D. Cada pacote gera um registro CAN e um registro GNSS para visualização/exportação, inclusive quando não há fix; neste caso coordenadas e demais campos GNSS não são inventados. A hora de referência é a recepção AWS. `gps_utc_epoch` é convertido em milissegundos para exibição. A direção do carro continua estimada por deslocamento entre pontos válidos. O gráfico e o exportador continuam na arquitetura v0.7.

## Atenção: versão pública de testes

Sem autenticação, qualquer pessoa com o endereço pode ler dados e criar/encerrar sessões. Não exponha trajetos ou dados de localização associados a pessoas, residências ou outras informações privadas; use apenas dados de bancada/ensaios cuja divulgação a equipe autorizou. Não publique chaves, certificados, senhas ou segredos. CORS não restringe clientes fora do navegador; throttling é melhor esforço e não é teto financeiro. Use por período limitado e acompanhe AWS Budgets. Não há comandos para o veículo. `REQUIRE_AUTH` mantém o padrão seguro `true`; o script muda explicitamente para `false` somente nas Lambdas Query e Sessions. O registro de autoria anônima usa `public-prototype`, não identidade declarada pelo cliente.

## Implantação por etapas no CloudShell (Ohio)

1. Faça upload do ZIP completo `patoajato-web-v0.8-public.zip` no CloudShell e extraia com `unzip`. Não sobrescreva a versão anterior. Entre na pasta `patoajato-web-v08`.
2. `bash infra/01-update-lambdas.sh` — verifica as funções/roles existentes e os hashes dos ZIPs anteriores (os mesmos dos logs de criação). Atualiza somente código e variável de ambiente das duas Lambdas. Salva configuração anterior em `local-backup/` (não publicar). Se houver qualquer erro, pare; não repita cegamente. Código antigo está em `archive/rollback/`.
3. `bash infra/02-create-api.sh` — verifica ausência de API homônima, cria HTTP API `patoajato-telemetria-api`, duas integrações Lambda proxy v2.0, quatro rotas públicas, permissões de invocação restritas a essa API e rotas, e stage `$default` com limites. Salva `api-config.env`. Não altera IAM/IoT/ingestão. Rotas GET `/telemetry`, GET `/sessions`, POST `/sessions`, POST `/sessions/end`. Rate 2 req/s e burst 5 por rota padrão; rotas de escrita 0,5 req/s, burst 2. Limites de melhor esforço, não garantem teto de gastos. Se a criação falhar, não repetir; verificar recursos parcialmente criados com o ID salvo.
4. `source api-config.env` e `python3 infra/04-test-api.py "$API_BASE"` — testes HTTP reais com os 12 registros históricos de 06/12/2026 UTC e uma nova sessão de teste. O script não imprime coordenadas. Se os registros mudarem, o teste de contagem poderá falhar; investigar antes de avançar. Cria e encerra uma sessão marcada `[TESTE] API publica`; se já houver sessão ativa, não a encerra. Pode ser necessário aguardar propagação do stage e CORS. Não repita caso uma sessão tenha permanecido aberta.
5. `bash infra/03-configure-site.sh` — preenche `site/config.js` com o endpoint real (sem segredos), recria `deploy/site-amplify.zip` com `index.html` na raiz. Baixe o ZIP pelo CloudShell (Actions → Download file, caminho absoluto com `realpath deploy/site-amplify.zip`).
6. No Amplify Hosting (Ohio), crie aplicação `patoajato-telemetria-web` com deploy manual sem Git, branch `main`, envie o ZIP gerado. Após obter a URL HTTPS, execute `bash infra/05-allow-amplify.sh 'https://main.SEUID.amplifyapp.com'`, substituindo pelo endereço real do Amplify. CORS permite também localhost:8000 e 127.0.0.1:8000. Não use `*` como mecanismo de segurança. O site abre diretamente no modo real se `apiBase` estiver configurado. Sem API configurada, abre demonstração.
7. No site selecione Intervalo manual. Para os registros já verificados em 06/12/2026 00:52–00:54 UTC, se o computador estiver em Brasília (UTC−3), informe 05/12/2026 21:52:00 a 21:54:00. Aplicar. Veja CAN, mapa, gráficos, sessões e exportação. O modo ao vivo só mostra registros recentes. Mapa usa Leaflet/OSM se não houver chave Google Maps; depende de internet e política de uso dos tiles. 
8. Para desativar o protótipo público rapidamente: `bash infra/06-close-public-api.sh`. Remove apenas o stage público. Não apaga dados e não desliga a ingestão. Se quiser restaurar a autenticação, faça isso com configuração das duas Lambdas e JWT authorizer antes de reabrir o stage.

## Teste local

Configure `apiBase` em `site/config.js` (ou deixe vazio para simulação). Windows: `py -m http.server 8000 --bind 127.0.0.1 --directory site`; Linux: `python3 -m http.server 8000 --bind 127.0.0.1 --directory site`. Abra http://localhost:8000. Para usar os testes Python locais instale boto3 no ambiente de desenvolvimento, nunca no navegador: `python -m unittest discover -s tests -p 'test_*.py'`. Node 22 para testes JS apenas: `for f in tests/*.mjs; do node "$f"; done` (Bash). `python3 package.py` recria ZIPs.

## Limitações

API até 24 h por intervalo, 500 itens por página, 10.000 itens de cada fonte na interface. Lista de sessões recentes até 100, incluindo trava ativa se necessário. O modo sem autenticação é temporário: não há controle por usuário, proteção contra abuso ou garantia de confidencialidade. O estado de comunicação é inferido pela recepção, não pelo modem. Dados GNSS podem estar repetidos de uma publicação para a seguinte. Arquivos exportados podem conter coordenadas se selecionadas. Não há validação de escala de lambda/MAP ou correção de sensores nesta etapa. O pacote não cria Cognito nem modifica as roles existentes; a ingestão antiga separada em `archive/legacy-gps-ingest/` é arquivo histórico, não implantar. Para futura autenticação, reativar `REQUIRE_AUTH=true`, restaurar login/PKCE e configurar o authorizer JWT real antes de abrir rotas. Não reusar `archive/auth-v07.js` sem integrar ao frontend atualizado.

## Validação

21 testes Python com mocks; 84 verificações JavaScript (21 PJv3, 20 gráfico, 11 exportação, 8 rumo, 8 organização, 8 reprodução, 8 estado). Sintaxe JavaScript e Bash verificada. Não foram executados comandos na conta AWS; testes reais e interface integrada no navegador precisam ser validados pelo operador. O site e as funções são empacotados separadamente.
