#!/usr/bin/env bash
# =============================================================================
#  BarEscola – WildFly como serviço do macOS (LaunchAgent)
# -----------------------------------------------------------------------------
#  O WildFly passa a arrancar sozinho quando inicia sessão no Mac e volta a
#  arrancar se terminar com erro. A aplicação fica sempre em
#  http://localhost:8080/barescola
#
#  Uso:  bash scripts/servico-wildfly.sh <comando>
#
#    instalar    cria o serviço e liga-o já (e em cada início de sessão)
#    estado      mostra se o serviço e a aplicação estão a funcionar
#    reiniciar   reinicia o WildFly
#    parar       desliga até ao próximo início de sessão (ou até "iniciar")
#    iniciar     volta a ligar
#    logs        mostra o log do servidor em tempo real (Ctrl+C para sair)
#    remover     apaga o serviço (o WildFly deixa de arrancar sozinho)
# =============================================================================
set -euo pipefail

ETIQUETA="pt.escola.barescola.wildfly"
PLIST="$HOME/Library/LaunchAgents/$ETIQUETA.plist"
DOMINIO="gui/$(id -u)"
WILDFLY_HOME="${WILDFLY_HOME:-$HOME/Developer/wildfly}"
JAVA_HOME="${JAVA_HOME:-$HOME/Library/Java/JavaVirtualMachines/temurin-21.jdk/Contents/Home}"
LOG="$HOME/Developer/logs/wildfly.log"
URL_ESTADO="http://localhost:8080/barescola/api/estado"

verde()   { printf "\033[32m%s\033[0m\n" "$*"; }
amarelo() { printf "\033[33m%s\033[0m\n" "$*"; }
erro()    { printf "\033[31mERRO: %s\033[0m\n" "$*" >&2; exit 1; }

carregado()  { launchctl print "$DOMINIO/$ETIQUETA" >/dev/null 2>&1; }
app_ok()     { curl -s -m 3 "$URL_ESTADO" 2>/dev/null | grep -q '"OK"'; }
porta_ocupada() { curl -s -o /dev/null -m 2 http://localhost:8080; }

esperar_app() {
  printf "A aguardar a aplicação"
  for _ in $(seq 1 60); do
    if app_ok; then echo; verde "Aplicação disponível em http://localhost:8080/barescola"; return 0; fi
    printf "."; sleep 2
  done
  echo; amarelo "O servidor está a arrancar mas a aplicação ainda não respondeu. Veja: bash scripts/servico-wildfly.sh logs"
}

parar_wildfly_manual() {
  # Um WildFly arrancado à mão (Terminal / instalar-mac.sh) ocupa as portas: desliga-o primeiro.
  if porta_ocupada && ! carregado; then
    amarelo "Há um WildFly ligado fora do serviço – a desligá-lo..."
    "$WILDFLY_HOME/bin/jboss-cli.sh" --connect --command=":shutdown" >/dev/null 2>&1 || true
    for _ in $(seq 1 30); do porta_ocupada || break; sleep 1; done
  fi
}

instalar() {
  [[ -x "$WILDFLY_HOME/bin/standalone.sh" ]] || erro "WildFly não encontrado em $WILDFLY_HOME (corra scripts/instalar-mac.sh)"
  [[ -x "$JAVA_HOME/bin/java" ]] || erro "Java 21 não encontrado em $JAVA_HOME"
  mkdir -p "$HOME/Library/LaunchAgents" "$(dirname "$LOG")"
  carregado && launchctl bootout "$DOMINIO/$ETIQUETA" 2>/dev/null || true
  parar_wildfly_manual

  # caminhos reais (o launchd não segue variáveis nem "~")
  local wf; wf="$(cd "$WILDFLY_HOME" && pwd -P)"
  cat > "$PLIST" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>$ETIQUETA</string>
  <key>ProgramArguments</key>
  <array>
    <string>$wf/bin/standalone.sh</string>
    <string>-c</string>
    <string>standalone-full.xml</string>
  </array>
  <key>WorkingDirectory</key>
  <string>$wf</string>
  <key>EnvironmentVariables</key>
  <dict>
    <key>JAVA_HOME</key>
    <string>$JAVA_HOME</string>
    <key>JBOSS_HOME</key>
    <string>$wf</string>
    <key>PATH</key>
    <string>$JAVA_HOME/bin:/usr/bin:/bin:/usr/sbin:/sbin</string>
  </dict>
  <!-- arranca ao iniciar sessão -->
  <key>RunAtLoad</key>
  <true/>
  <!-- volta a arrancar só se terminar com erro (um "parar" normal não o reinicia) -->
  <key>KeepAlive</key>
  <dict>
    <key>SuccessfulExit</key>
    <false/>
  </dict>
  <key>ThrottleInterval</key>
  <integer>30</integer>
  <key>StandardOutPath</key>
  <string>$LOG</string>
  <key>StandardErrorPath</key>
  <string>$LOG</string>
</dict>
</plist>
EOF
  plutil -lint "$PLIST" >/dev/null || erro "plist inválido: $PLIST"
  launchctl bootstrap "$DOMINIO" "$PLIST"
  verde "Serviço instalado: $PLIST"
  echo "O macOS pode mostrar o aviso \"Item de segundo plano adicionado\" – é este serviço."
  esperar_app
}

estado() {
  if [[ -f "$PLIST" ]]; then verde "Serviço instalado ($ETIQUETA)"; else amarelo "Serviço não instalado – use: bash scripts/servico-wildfly.sh instalar"; fi
  if carregado; then
    local pid; pid="$(launchctl print "$DOMINIO/$ETIQUETA" 2>/dev/null | awk '/^\tpid = /{print $3}')"
    if [[ -n "$pid" ]]; then verde "WildFly a correr (PID $pid)"; else amarelo "Serviço carregado mas o WildFly não está a correr"; fi
  else
    amarelo "Serviço desligado"
  fi
  if app_ok; then verde "Aplicação OK: http://localhost:8080/barescola"; else amarelo "A aplicação não responde em $URL_ESTADO"; fi
}

iniciar() {
  [[ -f "$PLIST" ]] || erro "Serviço não instalado – use: bash scripts/servico-wildfly.sh instalar"
  if carregado; then launchctl kickstart "$DOMINIO/$ETIQUETA"; else parar_wildfly_manual; launchctl bootstrap "$DOMINIO" "$PLIST"; fi
  esperar_app
}

parar() {
  if carregado; then
    launchctl bootout "$DOMINIO/$ETIQUETA"
    verde "WildFly desligado. Volta a ligar no próximo início de sessão (ou com: iniciar)."
  else
    amarelo "O serviço já estava desligado."
  fi
}

reiniciar() {
  carregado || erro "O serviço não está ligado – use: iniciar"
  launchctl kickstart -k "$DOMINIO/$ETIQUETA"
  verde "A reiniciar..."
  sleep 3
  esperar_app
}

remover() {
  carregado && launchctl bootout "$DOMINIO/$ETIQUETA" 2>/dev/null || true
  rm -f "$PLIST"
  verde "Serviço removido. O WildFly deixa de arrancar sozinho."
}

case "${1:-}" in
  instalar)  instalar ;;
  estado)    estado ;;
  iniciar)   iniciar ;;
  parar)     parar ;;
  reiniciar) reiniciar ;;
  logs)      tail -n 50 -f "$LOG" ;;
  remover)   remover ;;
  *) sed -n '2,20p' "$0" | sed 's/^# \{0,1\}//'; exit 1 ;;
esac
