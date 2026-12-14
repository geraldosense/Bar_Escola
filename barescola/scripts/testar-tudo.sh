#!/usr/bin/env bash
# =====================================================================
#  BarEscola – testa no Terminal o JMS, o SOAP e a segurança
#
#  Uso (com o WildFly ligado, dentro da pasta barescola):
#     bash scripts/testar-tudo.sh                 # testa tudo
#     bash scripts/testar-tudo.sh --forca-bruta   # e também o bloqueio por palavras-passe erradas
#
#  Usa as contas de teste (aluno1, aluno2, gestor). Cria e cancela encomendas de teste
#  pagas por MB WAY (simulado, não mexe no saldo) e carrega 0,50 € no cartão 1002 pelo SOAP.
#  O teste de força bruta conta para o limite de 20 falhas por IP em 15 minutos:
#  não o corras mais de 3 vezes seguidas, senão o teu IP fica bloqueado 15 minutos.
# =====================================================================
set -u

BASE="${BASE:-http://localhost:8080}"
LOG="${LOG:-$HOME/Developer/logs/wildfly.log}"
FORCA_BRUTA=false
[[ "${1:-}" == "--forca-bruta" ]] && FORCA_BRUTA=true

TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

VERDE=$'\033[32m'; VERMELHO=$'\033[31m'; AMARELO=$'\033[33m'; NEGRITO=$'\033[1m'; FIM=$'\033[0m'
OK=0; FALHAS=0
ok()     { echo "  ${VERDE}✓${FIM} $1"; OK=$((OK + 1)); }
falha()  { echo "  ${VERMELHO}✗${FIM} $1"; FALHAS=$((FALHAS + 1)); }
info()   { echo "  ${AMARELO}•${FIM} $1"; }
titulo() { echo; echo "${NEGRITO}$1${FIM}"; }
verifica() { if [[ "$2" == "0" ]]; then ok "$1"; else falha "$1${3:+ – $3}"; fi; }

# Lê um valor de JSON (stdin) com uma expressão Python sobre "d"
json() { python3 -c 'import sys, json
try:
    d = json.load(sys.stdin); print(eval(sys.argv[1]))
except Exception:
    print("")' "$1"; }

codigo() { curl -s -o /dev/null -w '%{http_code}' "$@"; }

entrar() { # entrar EMAIL SENHA FICHEIRO_COOKIES
  curl -s -o /dev/null -D "$TMP/cab-entrada" -c "$3" -b "$3" \
       --data-urlencode "j_username=$1" --data-urlencode "j_password=$2" "$BASE/j_security_check"
  [[ "$(codigo -b "$3" "$BASE/api/me")" == "200" ]]
}

LINHA_INICIAL=0
[[ -f "$LOG" ]] && LINHA_INICIAL=$(wc -l < "$LOG" | tr -d " ")   # o wc do macOS põe espaços antes do número
no_log() { # espera até 15 s que o padrão apareça no log do WildFly
  [[ -f "$LOG" ]] || return 2
  for _ in $(seq 1 15); do
    tail -n +"$LINHA_INICIAL" "$LOG" | grep -q -- "$1" && return 0
    sleep 1
  done
  return 1
}

soap() { # soap URL CORPO [opções curl]
  local url="$1" corpo="$2"; shift 2
  curl -s -w '\n%{http_code}' -H 'Content-Type: text/xml;charset=UTF-8' "$@" --data-binary \
    "<soapenv:Envelope xmlns:soapenv=\"http://schemas.xmlsoap.org/soap/envelope/\" xmlns:b=\"http://soap.barescola.escola.pt/\"><soapenv:Body>$corpo</soapenv:Body></soapenv:Envelope>" "$url"
}

# ---------------------------------------------------------------------
echo "${NEGRITO}BarEscola – testes de JMS, SOAP e segurança${FIM}  ($BASE)"
if [[ "$(codigo "$BASE/api/estado")" != "200" ]]; then
  echo "${VERMELHO}O servidor não responde em $BASE. Liga o WildFly: bash scripts/servico-wildfly.sh iniciar${FIM}"
  exit 1
fi
command -v python3 >/dev/null || { echo "Falta o python3 (vem com as ferramentas de linha de comandos do Xcode)."; exit 1; }

A1="$TMP/aluno1"; A2="$TMP/aluno2"
entrar "aluno1@barescola.pt" "Aluno#2026" "$A1" || { echo "Não foi possível entrar como aluno1."; exit 1; }
entrar "aluno2@barescola.pt" "Aluno#2026" "$A2" || { echo "Não foi possível entrar como aluno2."; exit 1; }

# =====================================================================
titulo "1) Mensagens assíncronas com JMS"
if [[ -f "$LOG" ]] && tail -n 300 "$LOG" | grep -q "AMQ154003"; then
  falha "Os consumidores JMS não estão ligados (AMQ154003 no log). Reinicia: bash scripts/servico-wildfly.sh reiniciar"
else
  ok "Consumidores JMS ligados (sem erros AMQ154003 no log)"
fi

curl -s -b "$A1" "$BASE/api/intervalos" > "$TMP/intervalos.json"
curl -s -b "$A1" "$BASE/api/produtos?ativos=true" > "$TMP/produtos.json"
INTERVALO=$(json "next((i['id'] for i in d if i.get('aberto')), d[0]['id'] if d else '')" < "$TMP/intervalos.json")
ABERTO=$(json "any(i.get('aberto') for i in d)" < "$TMP/intervalos.json")
CAFE=$(json "next(p['id'] for p in d if p['nome'] == 'Café')" < "$TMP/produtos.json")
[[ "$ABERTO" != "True" ]] && info "Não há intervalos abertos a esta hora; o teste só passa no modo demonstração."

curl -s -b "$A1" -H 'Content-Type: application/json' -w '\n%{http_code}' \
     -d "{\"intervaloId\":$INTERVALO,\"linhas\":[{\"produtoId\":$CAFE,\"quantidade\":1}],\"metodoPagamento\":\"MBWAY\"}" \
     "$BASE/api/encomendas" > "$TMP/criar"
SENHA=$(head -n 1 "$TMP/criar" | json "d['encomenda']['id']")
if [[ "$(tail -n 1 "$TMP/criar")" == "201" && -n "$SENHA" ]]; then
  ok "Encomenda de teste criada (senha $SENHA, MB WAY simulado)"
  no_log "ENCOMENDA_CRIADA.*Senha $SENHA,"; verifica "Tópico EncomendasTopic → AuditoriaMDB registou ENCOMENDA_CRIADA" $? "não apareceu no log"

  R=$(curl -s -o /dev/null -w '%{http_code}' -b "$A1" -X PUT -H 'Content-Type: application/json' \
       -d "{\"intervaloId\":$INTERVALO,\"linhas\":[{\"produtoId\":$CAFE,\"quantidade\":2}]}" "$BASE/api/encomendas/$SENHA")
  [[ "$R" == "200" ]]; verifica "Editar o pedido (PUT /api/encomendas/$SENHA → 200)" $? "respondeu $R"
  no_log "ENCOMENDA_EDITADA.*Senha $SENHA,"; verifica "Tópico → ENCOMENDA_EDITADA registada" $? "não apareceu no log"
else
  falha "Não foi possível criar a encomenda de teste: $(head -n 1 "$TMP/criar" | json "d.get('mensagem')")"
fi

# Fila StockBaixoQueue: compra todo o stock do produto com menos unidades e cancela logo a seguir
read -r PROD NOME_PROD QTD < <(json "' '.join(map(str, min(((p['id'], p['nome'].replace(' ', '_'), p['stock']) for p in d if p['disponivel'] and 1 <= p['stock'] <= 20), key=lambda t: t[2])))" < "$TMP/produtos.json")
if [[ -n "${PROD:-}" ]]; then
  curl -s -b "$A1" -H 'Content-Type: application/json' -w '\n%{http_code}' \
       -d "{\"intervaloId\":$INTERVALO,\"linhas\":[{\"produtoId\":$PROD,\"quantidade\":$QTD}],\"metodoPagamento\":\"MBWAY\"}" \
       "$BASE/api/encomendas" > "$TMP/stock"
  SENHA2=$(head -n 1 "$TMP/stock" | json "d['encomenda']['id']")
  if [[ -n "$SENHA2" ]]; then
    no_log "ESGOTADO.*${NOME_PROD//_/ } esgotou"; verifica "Fila StockBaixoQueue → StockBaixoMDB avisou que \"${NOME_PROD//_/ }\" esgotou" $? "não apareceu no log"
    curl -s -o /dev/null -b "$A1" -X DELETE "$BASE/api/encomendas/$SENHA2"
    info "Senha $SENHA2 cancelada: o stock de \"${NOME_PROD//_/ }\" voltou a $QTD"
  else
    falha "Não foi possível comprar o stock de teste"
  fi
fi

if [[ -n "${SENHA:-}" ]]; then
  R=$(curl -s -b "$A1" -X DELETE "$BASE/api/encomendas/$SENHA" | json "d['estado']")
  [[ "$R" == "CANCELADA" ]]; verifica "Eliminar o pedido (DELETE /api/encomendas/$SENHA → CANCELADA)" $? "estado $R"
  no_log "ENCOMENDA_CANCELADA.*Senha $SENHA,"; verifica "Tópico → ENCOMENDA_CANCELADA registada" $? "não apareceu no log"
fi
info "A fila da cozinha (CozinhaQueue) recebe cada pedido à hora de fecho do intervalo: procura \"Cozinha recebeu\" no log"

# =====================================================================
titulo "2) Serviços SOAP com JAX-WS"
[[ "$(codigo "$BASE/MenuWS?wsdl")" == "200" ]]; verifica "WSDL do MenuWS publicado ($BASE/MenuWS?wsdl)" $?
R=$(soap "$BASE/MenuWS" "<b:menuDoDia/>")
[[ "$(tail -n 1 <<< "$R")" == "200" && "$R" == *"<produto>"* ]]; verifica "MenuWS.menuDoDia devolve os produtos" $?
if [[ -n "${SENHA:-}" ]]; then
  R=$(soap "$BASE/MenuWS" "<b:estadoSenha><senha>$SENHA</senha><numeroCartao>1001</numeroCartao></b:estadoSenha>")
  [[ "$R" == *"<estado>"* ]]; verifica "MenuWS.estadoSenha com o cartão do dono → mostra o estado" $?
  R=$(soap "$BASE/MenuWS" "<b:estadoSenha><senha>$SENHA</senha><numeroCartao>1002</numeroCartao></b:estadoSenha>")
  [[ "$R" == *"Fault"* ]]; verifica "MenuWS.estadoSenha com o cartão de outro aluno → SOAP Fault" $?
fi
PEDIDO="<b:carregarSaldo><numeroCartao>1002</numeroCartao><valor>0.50</valor><referencia>TESTE-TERMINAL</referencia></b:carregarSaldo>"
R=$(soap "$BASE/SecretariaWS" "$PEDIDO" | tail -n 1)
[[ "$R" == "401" ]]; verifica "SecretariaWS sem palavra-passe → 401" $? "respondeu $R"
R=$(soap "$BASE/SecretariaWS" "$PEDIDO" -u 'aluno1@barescola.pt:Aluno#2026' | tail -n 1)
[[ "$R" == "403" ]]; verifica "SecretariaWS com conta de aluno → 403" $? "respondeu $R"
R=$(soap "$BASE/SecretariaWS" "$PEDIDO" -u 'gestor@barescola.pt:Gestor#2026')
[[ "$(tail -n 1 <<< "$R")" == "200" && "$R" == *"<saldoAtual>"* ]]; verifica "SecretariaWS com conta de gestor → carregou 0,50 € no cartão 1002" $?
R=$(soap "$BASE/SecretariaWS" "${PEDIDO/0.50/500}" -u 'gestor@barescola.pt:Gestor#2026')
[[ "$R" == *"Fault"* && "$R" == *"entre 0,50"* ]]; verifica "SecretariaWS com valor 500 € → SOAP Fault (validação)" $?
no_log "SOAP SecretariaWS.carregarSaldo por gestor"; verifica "Handler JAX-WS registou as chamadas no log" $?

# =====================================================================
titulo "3) Segurança da aplicação web"
curl -s -D "$TMP/cab" -o /dev/null "$BASE/login.html"
grep -qi "^content-security-policy:" "$TMP/cab"; verifica "Cabeçalho Content-Security-Policy" $?
grep -qi "^x-frame-options: *DENY" "$TMP/cab"; verifica "Cabeçalho X-Frame-Options: DENY (clickjacking)" $?
grep -qi "^x-content-type-options: *nosniff" "$TMP/cab"; verifica "Cabeçalho X-Content-Type-Options: nosniff" $?
grep -qi "^permissions-policy:" "$TMP/cab"; verifica "Cabeçalho Permissions-Policy" $?

COOKIE="$TMP/cookie"; entrar "aluno1@barescola.pt" "Aluno#2026" "$COOKIE" >/dev/null
SC=$(grep -i "^set-cookie: *JSESSIONID" "$TMP/cab-entrada" | tail -n 1)
[[ "$SC" == *[Hh]ttp[Oo]nly* ]]; verifica "Cookie de sessão HttpOnly" $? "${SC:-sem Set-Cookie}"
[[ "$SC" == *[Ss]ame[Ss]ite=[Ll]ax* ]]; verifica "Cookie de sessão SameSite=Lax" $? "${SC:-sem Set-Cookie}"

R=$(curl -s -o /dev/null -w '%{http_code} %{redirect_url}' "$BASE/aluno/menu.html")
[[ "$R" == 302*login.html* ]]; verifica "Sem sessão, /aluno/menu.html manda para o login" $? "$R"
R=$(codigo -b "$A1" "$BASE/backoffice/produtos.xhtml")
[[ "$R" == "403" ]]; verifica "Aluno no backoffice → 403" $? "respondeu $R"
if [[ -n "${SENHA:-}" ]]; then
  R=$(codigo -b "$A2" "$BASE/api/encomendas/$SENHA")
  [[ "$R" == "403" ]]; verifica "Aluno2 a ler a senha do aluno1 → 403" $? "respondeu $R"
fi
R=$(curl -s -w ' %{http_code}' -X POST -H 'Origin: https://site-malicioso.example' -H 'Content-Type: application/json' -d '{}' "$BASE/api/registo")
[[ "$R" == *"ORIGEM_INVALIDA"*" 403" ]]; verifica "CSRF: POST vindo de outro site → 403" $? "$R"
R=$(curl -s -o /dev/null -w '%{redirect_url}' -X POST -H 'Origin: https://site-malicioso.example' \
     --data-urlencode 'j_username=aluno1@barescola.pt' --data-urlencode 'j_password=Aluno#2026' "$BASE/j_security_check")
[[ "$R" == *"erro=1"* ]]; verifica "CSRF: login enviado de outro site é recusado (mesmo com a palavra-passe certa)" $? "$R"

if $FORCA_BRUTA; then
  CONTA="teste-forca-$RANDOM@barescola.pt"
  for i in 1 2 3 4 5; do
    R=$(curl -s -o /dev/null -w '%{redirect_url}' --data-urlencode "j_username=$CONTA" \
         --data-urlencode "j_password=errada$i" "$BASE/j_security_check")
  done
  [[ "$R" == *"erro=bloqueado"* ]]; verifica "Força bruta: à 5.ª palavra-passe errada a conta fica bloqueada" $? "$R"
else
  info "Bloqueio por palavras-passe erradas não testado (usa --forca-bruta)"
fi
no_log "SEGURANCA.*PEDIDO_OUTRO_SITE"; verifica "Auditoria registou o pedido de outro site" $?

# =====================================================================
echo
if [[ $FALHAS -eq 0 ]]; then
  echo "${VERDE}${NEGRITO}Tudo certo: $OK verificações passaram.${FIM}"
else
  echo "${VERMELHO}${NEGRITO}$FALHAS falharam${FIM} e $OK passaram."
fi
echo "Os registos também aparecem no backoffice → Atividade (gestor@barescola.pt)."
[[ $FALHAS -eq 0 ]]
