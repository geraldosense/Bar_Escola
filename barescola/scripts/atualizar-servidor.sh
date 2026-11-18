#!/usr/bin/env bash
# =============================================================================
#  BarEscola – aplicar a configuração do WildFly e publicar a versão atual
# -----------------------------------------------------------------------------
#  1. desliga o WildFly (serviço ou arrancado à mão)
#  2. aplica scripts/configurar-wildfly.cli (datasource; aplicação na raiz "/")
#  3. compila o projeto (mvn package) e copia o .war para o WildFly
#  4. volta a ligar o WildFly e espera pela aplicação
#
#  Uso:  bash scripts/atualizar-servidor.sh
#  Use depois de alterações à configuração do servidor (ex.: mudar o endereço).
#  Para alterações só ao código basta: bash scripts/redeploy.sh
# =============================================================================
set -euo pipefail
cd "$(dirname "$0")/.."

WILDFLY_HOME="${WILDFLY_HOME:-$HOME/Developer/wildfly}"
export JAVA_HOME="${JAVA_HOME:-$HOME/Library/Java/JavaVirtualMachines/temurin-21.jdk/Contents/Home}"
export PATH="$JAVA_HOME/bin:${MAVEN_HOME:-$HOME/Developer/maven}/bin:$PATH"
ETIQUETA="pt.escola.barescola.wildfly"
PLIST="$HOME/Library/LaunchAgents/$ETIQUETA.plist"
DOMINIO="gui/$(id -u)"
LOGS="$HOME/Developer/logs"; mkdir -p "$LOGS"
DEPLOY="$WILDFLY_HOME/standalone/deployments"
URL="http://localhost:8080"

verde() { printf "\033[32m%s\033[0m\n" "$*"; }
azul()  { printf "\n\033[1;34m==> %s\033[0m\n" "$*"; }
porta_ocupada() { curl -s -o /dev/null -m 2 "$URL"; }

azul "1/4  Desligar o WildFly"
if launchctl print "$DOMINIO/$ETIQUETA" >/dev/null 2>&1; then
  launchctl bootout "$DOMINIO/$ETIQUETA" || true
elif porta_ocupada; then
  "$WILDFLY_HOME/bin/jboss-cli.sh" --connect --command=":shutdown" >/dev/null 2>&1 || true
fi
for _ in $(seq 1 40); do porta_ocupada || break; sleep 1; done
porta_ocupada && { echo "O WildFly não desligou. Feche-o (Ctrl+C na janela onde corre) e repita."; exit 1; }
verde "Desligado"

azul "2/4  Configurar o WildFly"
"$WILDFLY_HOME/bin/jboss-cli.sh" --file=scripts/configurar-wildfly.cli >/dev/null
verde "Configuração aplicada (aplicação na raiz: $URL/)"

azul "3/4  Compilar e copiar a aplicação"
mvn -q -B clean package
rm -f "$DEPLOY"/barescola.war.*
cp target/barescola.war "$DEPLOY/"
verde "target/barescola.war copiado para o WildFly"

azul "4/4  Ligar o WildFly"
if [[ -f "$PLIST" ]]; then
  launchctl bootstrap "$DOMINIO" "$PLIST"
else
  nohup "$WILDFLY_HOME/bin/standalone.sh" -c standalone-full.xml > "$LOGS/wildfly.log" 2>&1 &
fi
printf "A aguardar a aplicação"
for _ in $(seq 1 90); do
  if curl -s -m 3 "$URL/api/estado" | grep -q '"OK"'; then
    echo; verde "BarEscola disponível em $URL/"
    open "$URL/" 2>/dev/null || true
    exit 0
  fi
  [[ -f "$DEPLOY/barescola.war.failed" ]] && { echo; cat "$DEPLOY/barescola.war.failed"; exit 1; }
  printf "."; sleep 2
done
echo; echo "A aplicação não respondeu. Veja: tail -50 $LOGS/wildfly.log"; exit 1
