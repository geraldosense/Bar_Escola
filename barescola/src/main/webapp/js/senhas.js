/**
 * BarEscola – as senhas do aluno (US04).
 * Lista as encomendas reais, mostra em que passo estão, permite cancelar (RN4)
 * e atualiza-se sozinha com os avisos do bar por WebSocket (etapa 7).
 */
import { api, carregarUtilizador, esc, euros, hora, horaDe, ligarWebSocket } from './common.js?v=3';

const $ = (s) => document.querySelector(s);
const ATIVAS = ['PAGA', 'EM_PREPARACAO', 'PRONTA'];
const PASSOS = [
  { estado: 'PAGA', nome: 'Paga' },
  { estado: 'EM_PREPARACAO', nome: 'Em preparação' },
  { estado: 'PRONTA', nome: 'Pronta' },
  { estado: 'ENTREGUE', nome: 'Entregue' },
];
const ESTADOS = {
  PAGA: { cls: 'paga', txt: 'Paga, à espera do bar' },
  EM_PREPARACAO: { cls: 'prep', txt: 'Em preparação' },
  PRONTA: { cls: 'pronta', txt: 'Pronta no balcão' },
  ENTREGUE: { cls: 'levantada', txt: 'Entregue' },
  CANCELADA: { cls: 'cancelada', txt: 'Cancelada, valor devolvido' },
};

const METODOS = { SALDO: 'Cartão de estudante', MBWAY: 'MB WAY', PAYPAL: 'PayPal', CARTAO: 'Cartão bancário' };
let encomendas = [];
let destacar = null;

let avisoT;
function aviso(msg, ms = 2800) {
  const el = $('#toast');
  el.textContent = msg;
  el.classList.add('ver');
  clearTimeout(avisoT);
  avisoT = setTimeout(() => el.classList.remove('ver'), ms);
}
const mostrarErro = (e) => aviso(e.message, 6000);

/* Bolha do carrinho: o pedido fica guardado no browser pela página do menu */
function contarCarrinho() {
  let n = 0;
  try { n = Object.values(JSON.parse(localStorage.getItem('barescola.carrinho') ?? '{}')).reduce((a, b) => a + b, 0); } catch { /* vazio */ }
  const c = $('#cartCount');
  c.textContent = n;
  c.dataset.zero = String(n === 0);
  $('#cartBtn').title = n ? `O teu pedido: ${n} ${n === 1 ? 'artigo' : 'artigos'}` : 'O teu pedido';
}

function passos(estado) {
  if (estado === 'CANCELADA') return '';
  const i = PASSOS.findIndex((p) => p.estado === estado);
  return `<ol class="etapas" aria-label="Progresso da senha">${PASSOS.map((p, k) => `
    <li class="${k <= i ? 'feito' : ''} ${k === i ? 'atual' : ''}" ${k === i ? 'aria-current="step"' : ''}>${p.nome}</li>`).join('')}</ol>`;
}

function senha(e, grande) {
  const st = ESTADOS[e.estado] ?? { cls: '', txt: e.estado };
  const quando = e.dataHora ? new Date(e.dataHora) : null;
  const hoje = quando && quando.toDateString() === new Date().toDateString();
  const data = quando
    ? (hoje ? `Hoje às ${horaDe(e.dataHora)}` : quando.toLocaleDateString('pt-PT', { day: 'numeric', month: 'short' }) + ` às ${horaDe(e.dataHora)}`)
    : '';
  return `
    <article class="senha ${st.cls} ${e.id === destacar ? 'acabou' : ''}" id="senha-${e.id}">
      <div class="senha-canhoto">
        <small>Senha</small>
        <span class="senha-codigo">${e.id}</span>
        <small>${esc(e.intervalo)}<br>${hora(e.horaIntervalo)}</small>
      </div>
      <div class="senha-info">
        <span class="senha-estado ${st.cls}">${st.txt}</span>
        ${grande ? passos(e.estado) : ''}
        <ul>${e.linhas.map((l) => `<li><span>${l.quantidade} × ${esc(l.produto)}</span><span>${euros(l.subtotal)}</span></li>`).join('')}</ul>
        ${e.entregaAutomatica ? '<p class="nota">Fechada automaticamente no fim do dia.</p>' : ''}
        <div class="senha-pe"><span>${data}${e.metodoPagamento ? ` · ${METODOS[e.metodoPagamento] ?? e.metodoPagamento}` : ''}</span><strong>${euros(e.total)}</strong></div>
        ${e.podeCancelar ? `<div class="senha-acoes"><button type="button" class="btn-cancelar" data-cancelar="${e.id}">${e.metodoPagamento && e.metodoPagamento !== 'SALDO' ? 'Cancelar e reembolsar' : 'Cancelar e devolver'} ${euros(e.total)}</button></div>` : ''}
      </div>
    </article>`;
}

function desenhar() {
  const ativas = encomendas.filter((e) => ATIVAS.includes(e.estado))
    .sort((a, b) => (b.estado === 'PRONTA') - (a.estado === 'PRONTA') || a.id - b.id);
  const historico = encomendas.filter((e) => !ATIVAS.includes(e.estado));
  const prontas = ativas.filter((e) => e.estado === 'PRONTA').length;
  const hoje = new Date().toDateString();
  const gasto = encomendas
    .filter((e) => e.estado !== 'CANCELADA' && e.dataHora && new Date(e.dataHora).toDateString() === hoje)
    .reduce((s, e) => s + Number(e.total), 0);

  $('#nAtivas').textContent = ativas.length;
  $('#nProntas').textContent = prontas;
  $('#gastoHoje').textContent = euros(gasto);
  $('#resumo .destaque').classList.toggle('ativo', prontas > 0);
  $('#cAtivas').textContent = ativas.length ? `(${ativas.length})` : '';
  $('#cHistorico').textContent = historico.length ? `(${historico.length})` : '';

  const bolha = $('#senhasCount');
  bolha.textContent = ativas.length;
  bolha.hidden = !ativas.length;
  bolha.classList.toggle('alerta', prontas > 0);

  $('#listaAtivas').innerHTML = ativas.length
    ? ativas.map((e) => senha(e, true)).join('')
    : `<div class="vazio">
         <h3>Não tens senhas por levantar</h3>
         <p>Escolhe no menu, paga com o cartão e o número da tua senha aparece aqui.</p>
         <a class="btn btn-azul" href="menu.html">Abrir o menu</a>
       </div>`;
  $('#listaHistorico').innerHTML = historico.length
    ? historico.map((e) => senha(e, false)).join('')
    : '<p class="senhas-vazio">Ainda não tens senhas anteriores.</p>';
  document.title = prontas ? `(${prontas}) Senha pronta | BarEscola` : 'As tuas senhas | BarEscola';
}

async function carregar() {
  try {
    encomendas = await api('/encomendas/minhas');
    desenhar();
  } catch (e) { mostrarErro(e); }
}

async function cancelar(id) {
  if (!confirm(`Cancelar a senha ${id}? O valor volta para o teu cartão.`)) return;
  try {
    await api(`/encomendas/${id}/cancelar`, { method: 'POST' });
    aviso(`Senha ${id} cancelada. O valor voltou para o teu cartão.`);
    await carregar();
  } catch (e) { mostrarErro(e); await carregar(); }
}

function mostrarSeparador(qual) {
  const ativas = qual === 'ativas';
  $('#tabAtivas').setAttribute('aria-selected', String(ativas));
  $('#tabHistorico').setAttribute('aria-selected', String(!ativas));
  $('#painelAtivas').hidden = !ativas;
  $('#painelHistorico').hidden = ativas;
}

function aoReceberAviso(msg) {
  if (msg.tipo === 'PEDIDO_PRONTO') {
    destacar = msg.encomendaId;
    mostrarSeparador('ativas');
    aviso(msg.mensagem, 8000);
    navigator.vibrate?.([200, 100, 200]);
    if ('Notification' in window && Notification.permission === 'granted') new Notification('BarEscola', { body: msg.mensagem });
  } else if (msg.mensagem) {
    aviso(msg.mensagem);
  }
  carregar();
}

document.addEventListener('click', (ev) => {
  const t = ev.target;
  const canc = t.closest('[data-cancelar]');
  if (canc) { cancelar(Number(canc.dataset.cancelar)); return; }
  if (t.closest('#tabAtivas')) mostrarSeparador('ativas');
  else if (t.closest('#tabHistorico')) mostrarSeparador('historico');
  document.querySelectorAll('details.utilizador[open]').forEach((d) => { if (!d.contains(t)) d.removeAttribute('open'); });
});
document.addEventListener('keydown', (ev) => {
  if (ev.key === 'Escape') document.querySelectorAll('details.utilizador[open]').forEach((d) => d.removeAttribute('open'));
  if ((ev.key === 'ArrowRight' || ev.key === 'ArrowLeft') && ev.target.getAttribute('role') === 'tab') {
    const outro = ev.target.id === 'tabAtivas' ? $('#tabHistorico') : $('#tabAtivas');
    outro.click(); outro.focus();
  }
});
window.addEventListener('storage', (ev) => { if (ev.key === 'barescola.carrinho') contarCarrinho(); });
if ('Notification' in window && Notification.permission === 'default') {
  document.addEventListener('click', () => Notification.requestPermission(), { once: true });
}

$('#ano').textContent = new Date().getFullYear();
contarCarrinho();
carregarUtilizador().then((eu) => { $('#utilizadorEmail').textContent = eu.username; }).catch(mostrarErro);
carregar();
ligarWebSocket('/ws/aluno', aoReceberAviso, (ligado) => {
  $('#ligacao').textContent = ligado ? 'Avisos do bar ligados' : 'Sem ligação aos avisos, a tentar de novo…';
  $('#ligacao').classList.toggle('ativa', ligado);
});
