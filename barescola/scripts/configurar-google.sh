#!/usr/bin/env bash
# Liga o "Continuar com Google" do BarEscola ao teu ID de cliente OAuth da Google Cloud.
# Uso:  bash scripts/configurar-google.sh 1234567890-abc123.apps.googleusercontent.com
# O ID fica guardado no WildFly (propriedade de sistema barescola.google.clientId) e
# começa a valer logo, sem reiniciar. Para desligar: bash scripts/configurar-google.sh --remover
set -euo pipefail

WILDFLY_HOME="${WILDFLY_HOME:-$HOME/Developer/wildfly}"
CLI="$WILDFLY_HOME/bin/jboss-cli.sh"
PROP="/system-property=barescola.google.clientId"

if [[ "${1:-}" == "--remover" ]]; then
  "$CLI" --connect --command="$PROP:remove" >/dev/null && echo "Continuar com Google desligado."
  exit 0
fi

ID="${1:-}"
if [[ ! "$ID" =~ ^[0-9]+-[A-Za-z0-9_]+\.apps\.googleusercontent\.com$ ]]; then
  echo "Indica o Client ID do Google (termina em .apps.googleusercontent.com)." >&2
  echo "Exemplo: bash scripts/configurar-google.sh 1234567890-abc123.apps.googleusercontent.com" >&2
  exit 1
fi

if "$CLI" --connect --command="$PROP:read-resource" >/dev/null 2>&1; then
  "$CLI" --connect --command="$PROP:write-attribute(name=value,value=\"$ID\")" >/dev/null
else
  "$CLI" --connect --command="$PROP:add(value=\"$ID\")" >/dev/null
fi
echo "Continuar com Google ligado. Abre http://localhost:8080/login.html e recarrega a página."
