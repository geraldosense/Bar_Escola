/**
 * BarEscola – as senhas do aluno (US04).
 * Lista as encomendas reais, mostra em que passo estão, permite editar e eliminar (CRUD; RN4)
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
const LAPIS = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16Z"/><path d="m13.5 6.5 4 4"/></svg>';
const LIXO = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 12.5A1.5 1.5 0 0 0 8.5 21h7a1.5 1.5 0 0 0 1.5-1.5L18 7M9 7V4.5h6V7"/></svg>';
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
        ${e.podeCancelar ? `<div class="senha-acoes">
          <button type="button" class="btn-editar" data-editar="${e.id}">${LAPIS}Editar pedido</button>
          <button type="button" class="btn-cancelar" data-cancelar="${e.id}">${LIXO}Eliminar</button>
        </div>
        <p class="senha-dica">Podes alterar ou eliminar até o bar começar a preparar, 15 minutos antes do intervalo.</p>` : ''}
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

/* =======================================================
   CRUD do pedido: editar (PUT /encomendas/{id}) e eliminar (DELETE /encomendas/{id})
   ======================================================= */
let produtos = [];
let intervalosLista = [];
const ed = { id: null, original: null, linhas: [], intervaloId: null };
const precoDe = (id) => Number(produtos.find((p) => p.id === id)?.preco ?? 0);

/* Eliminar: o pedido fica registado como cancelado e o dinheiro e o stock voltam (RN4) */
function pedirEliminar(id) {
  const e = encomendas.find((x) => x.id === id);
  if (!e) return;
  const saldo = !e.metodoPagamento || e.metodoPagamento === 'SALDO';
  $('#elimTitulo').textContent = `Eliminar a senha ${id}?`;
  $('#elimTexto').textContent = saldo
    ? `Os ${euros(e.total)} voltam já para o teu cartão de estudante e os produtos voltam ao stock.`
    : `Os ${euros(e.total)} são devolvidos por ${METODOS[e.metodoPagamento] ?? e.metodoPagamento} e os produtos voltam ao stock.`;
  $('#elimConfirmar').dataset.id = id;
  $('#dlgEliminar').showModal();
}

async function eliminar(id) {
  const btn = $('#elimConfirmar');
  btn.disabled = true;
  try {
    await api(`/encomendas/${id}`, { method: 'DELETE' });
    $('#dlgEliminar').close();
    aviso(`Senha ${id} eliminada. O valor foi devolvido.`);
    await carregar();
  } catch (e) { $('#dlgEliminar').close(); mostrarErro(e); await carregar(); }
  finally { btn.disabled = false; }
}

/* Editar */
async function abrirEditar(id) {
  const e = encomendas.find((x) => x.id === id);
  if (!e) return;
  try {
    [produtos, intervalosLista] = await Promise.all([api('/produtos?ativos=true'), api('/intervalos')]);
  } catch (err) { mostrarErro(err); return; }
  ed.id = id;
  ed.original = e;
  ed.intervaloId = e.intervaloId;
  ed.linhas = e.linhas.map((l) => ({ produtoId: l.produtoId, nome: l.produto, quantidade: l.quantidade, preco: Number(l.precoUnitario) }));
  $('#edTitulo').textContent = `Editar a senha ${id}`;
  $('#edIntervalo').innerHTML = intervalosLista.map((i) => {
    const atual = i.id === e.intervaloId;
    const fechado = !i.aberto && !atual;
    return `<option value="${i.id}" ${atual ? 'selected' : ''} ${fechado ? 'disabled' : ''}>${esc(i.nome)} (${hora(i.horaInicio)})${fechado ? ' – fechado' : ''}</option>`;
  }).join('');
  $('#edErro').hidden = true;
  desenharEditar();
  $('#dlgEditar').showModal();
}

function stockLivre(produtoId) {
  const p = produtos.find((x) => x.id === produtoId);
  const jaTinha = ed.original.linhas.find((l) => l.produtoId === produtoId)?.quantidade ?? 0;
  return p ? (p.disponivel === false ? 0 : Number(p.stock)) + jaTinha : jaTinha;
}

function desenharEditar() {
  const total = ed.linhas.reduce((s, l) => s + l.preco * l.quantidade, 0);
  const antes = Number(ed.original.total);
  const dif = Math.round((total - antes) * 100) / 100;
  $('#edLinhas').innerHTML = ed.linhas.length ? ed.linhas.map((l, i) => `
    <li class="ed-linha">
      <div class="ed-prod"><strong>${esc(l.nome)}</strong><small>${euros(l.preco)} cada</small></div>
      <div class="ed-qtd" role="group" aria-label="Quantidade de ${esc(l.nome)}">
        <button type="button" data-menos="${i}" aria-label="Menos um" ${l.quantidade <= 1 ? 'disabled' : ''}>−</button>
        <output>${l.quantidade}</output>
        <button type="button" data-mais="${i}" aria-label="Mais um" ${l.quantidade >= Math.min(20, stockLivre(l.produtoId)) ? 'disabled' : ''}>+</button>
      </div>
      <span class="ed-sub">${euros(l.preco * l.quantidade)}</span>
      <button type="button" class="ed-tirar" data-tirar="${i}" aria-label="Tirar ${esc(l.nome)} do pedido">${LIXO}</button>
    </li>`).join('')
    : '<li class="ed-vazio">O pedido ficou sem produtos. Junta um produto ou, se já não o queres, elimina o pedido.</li>';

  const livres = produtos.filter((p) => p.disponivel !== false && Number(p.stock) > 0 && !ed.linhas.some((l) => l.produtoId === p.id));
  const porCat = {};
  livres.forEach((p) => { (porCat[p.categoria] ??= []).push(p); });
  $('#edJuntar').innerHTML = '<option value="">Escolhe um produto…</option>' + Object.keys(porCat).sort((a, b) => a.localeCompare(b, 'pt'))
    .map((c) => `<optgroup label="${esc(c)}">${porCat[c].map((p) => `<option value="${p.id}">${esc(p.nome)} – ${euros(p.preco)}</option>`).join('')}</optgroup>`).join('');

  $('#edAntes').textContent = euros(antes);
  $('#edDepois').textContent = euros(total);
  const saldo = !ed.original.metodoPagamento || ed.original.metodoPagamento === 'SALDO';
  const via = saldo ? 'no cartão de estudante' : `por ${METODOS[ed.original.metodoPagamento] ?? ed.original.metodoPagamento}`;
  const difEl = $('#edDiferenca');
  difEl.className = 'ed-dif ' + (dif > 0 ? 'paga' : dif < 0 ? 'recebe' : '');
  difEl.textContent = dif > 0 ? `Pagas mais ${euros(dif)} ${via}.` : dif < 0 ? `Recebes ${euros(-dif)} de volta ${via}.` : 'O total não muda.';

  const mudou = ed.intervaloId !== ed.original.intervaloId
    || ed.linhas.length !== ed.original.linhas.length
    || ed.linhas.some((l) => ed.original.linhas.find((o) => o.produtoId === l.produtoId)?.quantidade !== l.quantidade);
  $('#edGuardar').disabled = !mudou || !ed.linhas.length;
}

async function guardarEditar() {
  const btn = $('#edGuardar');
  btn.disabled = true;
  $('#edErro').hidden = true;
  try {
    const r = await api(`/encomendas/${ed.id}`, {
      method: 'PUT',
      body: { intervaloId: ed.intervaloId, linhas: ed.linhas.map((l) => ({ produtoId: l.produtoId, quantidade: l.quantidade })) },
    });
    $('#dlgEditar').close();
    aviso(`Senha ${ed.id} atualizada. Saldo do cartão: ${euros(r.saldoRestante)}.`);
    await carregar();
  } catch (e) {
    $('#edErro').textContent = e.message.replace('e a encomenda custa', 'e a diferença a pagar é');
    $('#edErro').hidden = false;
    btn.disabled = false;
  }
}

$('#dlgEditar').addEventListener('click', (ev) => {
  const t = ev.target;
  if (t === ev.currentTarget || t.closest('[data-fechar]')) { $('#dlgEditar').close(); return; }
  const menos = t.closest('[data-menos]'); const mais = t.closest('[data-mais]'); const tirar = t.closest('[data-tirar]');
  if (menos) ed.linhas[menos.dataset.menos].quantidade--;
  else if (mais) ed.linhas[mais.dataset.mais].quantidade++;
  else if (tirar) ed.linhas.splice(Number(tirar.dataset.tirar), 1);
  else return;
  desenharEditar();
});
$('#edIntervalo').addEventListener('change', (ev) => { ed.intervaloId = Number(ev.target.value); desenharEditar(); });
$('#edJuntar').addEventListener('change', (ev) => {
  const p = produtos.find((x) => x.id === Number(ev.target.value));
  if (!p) return;
  ed.linhas.push({ produtoId: p.id, nome: p.nome, quantidade: 1, preco: Number(p.preco) });
  desenharEditar();
});
$('#edGuardar').addEventListener('click', guardarEditar);
$('#dlgEliminar').addEventListener('click', (ev) => {
  if (ev.target === ev.currentTarget || ev.target.closest('[data-fechar]')) $('#dlgEliminar').close();
});
$('#elimConfirmar').addEventListener('click', (ev) => eliminar(Number(ev.currentTarget.dataset.id)));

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
  if (canc) { pedirEliminar(Number(canc.dataset.cancelar)); return; }
  const edt = t.closest('[data-editar]');
  if (edt) { abrirEditar(Number(edt.dataset.editar)); return; }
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
