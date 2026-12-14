// Página de entrada: mensagens, mostrar/ocultar a palavra-passe, validação e "Continuar com Google".
// (Ficheiro próprio em vez de <script> inline, para a Content-Security-Policy não precisar de 'unsafe-inline'.)
const parametros = new URLSearchParams(location.search);
const caixaErro = document.getElementById('erro');
if (parametros.get('erro') === 'google') {
  caixaErro.textContent = 'Não foi possível entrar com o Google. Tenta outra vez ou entra com o email e a palavra-passe.';
  caixaErro.hidden = false;
} else if (parametros.get('erro') === 'bloqueado') {
  const min = Number(parametros.get('min')) || 15;
  caixaErro.textContent = `Por segurança, esta conta ficou bloqueada depois de várias palavras-passe erradas. Tenta outra vez daqui a ${min} ${min === 1 ? 'minuto' : 'minutos'}.`;
  caixaErro.hidden = false;
} else if (parametros.has('erro')) {
  const restam = Number(parametros.get('restam'));
  if (parametros.has('restam') && restam <= 2) {
    caixaErro.textContent = `Email ou palavra-passe incorretos. ${restam === 1 ? 'Resta 1 tentativa' : `Restam ${restam} tentativas`} antes de a conta ficar bloqueada durante 15 minutos.`;
  }
  caixaErro.hidden = false;
}
if (parametros.get('google') === 'pendente') {
  caixaErro.textContent = `O pedido de conta de ${parametros.get('email') || 'este email'} ainda aguarda a aprovação da direção. Depois de aprovado, já podes continuar com o Google.`;
  caixaErro.classList.add('alerta-info');
  caixaErro.hidden = false;
}
// Vindo da criação de conta ou de uma tentativa falhada: email já preenchido
const campoEmail = document.getElementById('utilizador');
const campoSenha = document.getElementById('senha');
if (parametros.get('email')) {
  campoEmail.value = parametros.get('email');
  campoSenha.focus();
}

// Mostrar / ocultar a palavra-passe
const botaoVer = document.getElementById('ver-senha');
botaoVer.addEventListener('click', () => {
  const mostrar = campoSenha.type === 'password';
  campoSenha.type = mostrar ? 'text' : 'password';
  const texto = mostrar ? 'Ocultar palavra-passe' : 'Mostrar palavra-passe';
  botaoVer.setAttribute('aria-pressed', String(mostrar));
  botaoVer.setAttribute('aria-label', texto);
  botaoVer.title = texto;
  campoSenha.focus();
});

// Verificação antes de enviar (o servidor volta a verificar tudo)
const erroCampos = document.getElementById('erro-campos');
const emailValido = (email) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
document.getElementById('form-entrar').addEventListener('submit', (ev) => {
  let mensagem = '';
  if (!campoEmail.value.trim() || !campoSenha.value) mensagem = 'Escreve o email e a palavra-passe.';
  else if (!emailValido(campoEmail.value.trim())) mensagem = 'Escreve um email válido, por exemplo nome@barescola.pt.';
  erroCampos.textContent = mensagem;
  erroCampos.hidden = !mensagem;
  campoEmail.setAttribute('aria-invalid', String(!!mensagem && !emailValido(campoEmail.value.trim())));
  if (mensagem) { ev.preventDefault(); (campoEmail.value.trim() && emailValido(campoEmail.value.trim()) ? campoSenha : campoEmail).focus(); return; }
  campoSenha.type = 'password';   // por segurança, volta a esconder antes de enviar
});

// Continuar com Google (Google Identity Services). O token é verificado no servidor.
(async () => {
  const area = document.getElementById('google-botao');
  const reserva = document.getElementById('google-indisponivel');
  const aviso = document.getElementById('google-aviso');
  let cfg = { ativo: false };
  try { cfg = await (await fetch('/entrar/google', { cache: 'no-store' })).json(); } catch { /* sem ligação */ }
  if (!cfg.ativo) {
    reserva.hidden = false;
    reserva.addEventListener('click', () => {
      aviso.textContent = 'Entrar com Google ainda não está configurado neste servidor (falta o Client ID do Google).';
      aviso.hidden = false;
    });
    return;
  }
  const s = document.createElement('script');
  s.src = 'https://accounts.google.com/gsi/client';
  s.async = true;
  s.onerror = () => { reserva.hidden = false; reserva.disabled = true; aviso.textContent = 'Sem ligação ao Google.'; aviso.hidden = false; };
  s.onload = () => {
    google.accounts.id.initialize({
      client_id: cfg.clientId,
      ux_mode: 'popup',
      context: 'signin',
      callback: (resposta) => {
        const f = document.createElement('form');
        f.method = 'post';
        f.action = '/entrar/google';
        const c = document.createElement('input');
        c.type = 'hidden'; c.name = 'credential'; c.value = resposta.credential;
        f.append(c);
        document.body.append(f);
        f.submit();
      },
    });
    google.accounts.id.renderButton(area, {
      type: 'standard', theme: 'filled_black', size: 'large', shape: 'pill',
      text: 'continue_with', logo_alignment: 'center', locale: 'pt-PT',
      width: Math.min(area.clientWidth || 316, 400),
    });
  };
  document.head.append(s);
})();
