/**
 * Balcão – histórico de encomendas de um dia (entregues, em curso e canceladas).
 * Dados: GET /api/encomendas/historico?data=AAAA-MM-DD. No dia de hoje atualiza-se pelo WebSocket do balcão.
 */
import {
  NOMES_ESTADO, api, carregarUtilizador, esc, euros, hora, horaDe, ligarWebSocket, mostrarErro,
} from './common.js?v=3';

const $ = (id) => document.getElementById(id);
const METODOS = { SALDO: 'Cartão de estudante', MBWAY: 'MB WAY', PAYPAL: 'PayPal', CARTAO: 'Cartão bancário' };
const EM_CURSO = ['PAGA', 'EM_PREPARACAO', 'PRONTA'];
const hojeISO = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); };
const norm = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

let encomendas = [];
let filtro = 'todas';
let socket = false;

function tituloDia(iso) {
  const d = new Date(`${iso}T12:00:00`);
  const texto = d.toLocaleDateString('pt-PT', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  return iso === hojeISO() ? `Hoje, ${texto}` : texto.charAt(0).toUpperCase() + texto.slice(1);
}

async function carregar() {
  const dia = $('dia').value || hojeISO();
  $('tituloDia').textContent = tituloDia(dia);
  $('diaSeguinte').disabled = dia >= hojeISO();
  $('hoje').disabled = dia === hojeISO();
  $('ligacao').hidden = dia !== hojeISO() || !socket;
  try {
    encomendas = await api(`/encomendas/historico?data=${dia}`);
    desenhar();
  } catch (e) { mostrarErro(e); }
}

function visiveis() {
  const termo = norm($('procura').value.trim());
  const intervalo = $('intervalo').value;
  return encomendas.filter((e) => {
    if (intervalo && String(e.intervaloId) !== intervalo) return false;
    if (filtro === 'entregues' && e.estado !== 'ENTREGUE') return false;
    if (filtro === 'curso' && !EM_CURSO.includes(e.estado)) return false;
    if (filtro === 'canceladas' && e.estado !== 'CANCELADA') return false;
    if (!termo) return true;
    const campos = [e.id, e.alunoNome, e.turma, e.alunoNumero, ...e.linhas.map((l) => l.produto)];
    return campos.some((c) => norm(c).includes(termo));
  });
}

function linha(e) {
  const cancelada = e.estado === 'CANCELADA';
  const itens = e.linhas.reduce((s, l) => s + l.quantidade, 0);
  return `
    <tr class="h-linha est-${e.estado}">
      <td data-rot="Senha"><span class="h-senha">${e.id}</span></td>
      <td data-rot="Hora"><strong class="h-hora">${horaDe(e.dataHora)}</strong></td>
      <td data-rot="Aluno"><strong>${esc(e.alunoNome)}</strong><small>Turma ${esc(e.turma)}, cartão ${esc(e.alunoNumero)}</small></td>
      <td data-rot="Levantamento">${esc(e.intervalo)}<small>${hora(e.horaIntervalo)}</small></td>
      <td data-rot="Produtos" class="h-prod">
        <div class="h-itens">${e.linhas.map((l) => `<span class="h-item"><b>${l.quantidade}×</b> ${esc(l.produto)}</span>`).join('')}</div>
        <small>${itens} ${itens === 1 ? 'artigo' : 'artigos'}, ${esc(METODOS[e.metodoPagamento] ?? e.metodoPagamento ?? 'Cartão de estudante')}</small>
      </td>
      <td data-rot="Total" class="num"><strong class="h-total${cancelada ? ' riscado' : ''}">${euros(e.total)}</strong>${cancelada ? '<small>devolvido</small>' : ''}</td>
      <td data-rot="Estado"><span class="h-estado est-${e.estado}">${NOMES_ESTADO[e.estado] ?? e.estado}</span>${e.entregaAutomatica ? '<small>no fecho do dia</small>' : ''}</td>
    </tr>`;
}

function contarPor(lista, chave) {
  const m = new Map();
  for (const e of lista) m.set(chave(e), (m.get(chave(e)) ?? 0) + 1);
  return [...m].sort((a, b) => b[1] - a[1]);
}

function desenhar() {
  const validas = encomendas.filter((e) => e.estado !== 'CANCELADA');
  const entregues = encomendas.filter((e) => e.estado === 'ENTREGUE');
  const canceladas = encomendas.filter((e) => e.estado === 'CANCELADA');
  const curso = encomendas.filter((e) => EM_CURSO.includes(e.estado));
  const total = validas.reduce((s, e) => s + Number(e.total), 0);

  $('kEncomendas').textContent = validas.length;
  $('kEncomendasNota').textContent = curso.length ? `${curso.length} ainda em curso` : 'nenhuma em curso';
  $('kTotal').textContent = euros(total);
  $('kEntregues').textContent = entregues.length;
  $('kEntreguesNota').textContent = validas.length ? `${Math.round((entregues.length / validas.length) * 100)}% das encomendas` : '';
  $('kCanceladas').textContent = canceladas.length;
  $('kCanceladasNota').textContent = canceladas.length ? `${euros(canceladas.reduce((s, e) => s + Number(e.total), 0))} devolvidos` : 'nenhuma';
  $('nTodas').textContent = encomendas.length;
  $('nEntregues').textContent = entregues.length;
  $('nCurso').textContent = curso.length;
  $('nCanceladas').textContent = canceladas.length;

  const lista = visiveis();
  $('linhas').innerHTML = lista.map(linha).join('');
  const semNada = !encomendas.length;
  $('vazio').hidden = lista.length > 0;
  $('vazioTitulo').textContent = semNada ? 'Sem encomendas neste dia' : 'Nenhuma encomenda com estes filtros';
  $('vazioTexto').textContent = semNada ? 'Escolhe outro dia com as setas ou no calendário.' : 'Muda a procura, o intervalo ou o estado.';
  $('contagem').textContent = lista.length === encomendas.length ? '' : `A mostrar ${lista.length} de ${encomendas.length}`;

  // Mais pedidos (sem canceladas)
  const qtd = new Map();
  for (const e of validas) for (const l of e.linhas) qtd.set(l.produto, (qtd.get(l.produto) ?? 0) + l.quantidade);
  const top = [...qtd].sort((a, b) => b[1] - a[1]).slice(0, 6);
  const max = top[0]?.[1] ?? 1;
  $('maisPedidos').innerHTML = top.length
    ? top.map(([nome, n]) => `<li><span class="t-nome">${esc(nome)}</span><span class="t-n">${n}</span><span class="t-barra" style="--p:${Math.round((n / max) * 100)}%"></span></li>`).join('')
    : '<li class="t-vazio">Ainda nada vendido.</li>';
  const porIntervalo = contarPor(validas, (e) => `${e.intervalo}, ${hora(e.horaIntervalo)}`);
  $('porIntervalo').innerHTML = porIntervalo.length
    ? porIntervalo.map(([k, n]) => `<li><span>${esc(k)}</span><strong>${n}</strong></li>`).join('')
    : '<li class="t-vazio">–</li>';
  const porMetodo = contarPor(validas, (e) => METODOS[e.metodoPagamento] ?? 'Cartão de estudante');
  $('porMetodo').innerHTML = porMetodo.length
    ? porMetodo.map(([k, n]) => `<li><span>${esc(k)}</span><strong>${n}</strong></li>`).join('')
    : '<li class="t-vazio">–</li>';
}

function mudarDia(delta) {
  const d = new Date(`${$('dia').value || hojeISO()}T12:00:00`);
  d.setDate(d.getDate() + delta);
  const iso = d.toISOString().slice(0, 10);
  $('dia').value = iso > hojeISO() ? hojeISO() : iso;
  carregar();
}

async function carregarIntervalos() {
  const intervalos = await api('/intervalos');
  $('intervalo').insertAdjacentHTML('beforeend', intervalos.map((i) =>
    `<option value="${i.id}">${esc(i.nome)}, ${hora(i.horaInicio)}</option>`).join(''));
}

$('dia').value = hojeISO();
$('dia').max = hojeISO();
$('dia').addEventListener('change', carregar);
$('diaAnterior').addEventListener('click', () => mudarDia(-1));
$('diaSeguinte').addEventListener('click', () => mudarDia(1));
$('hoje').addEventListener('click', () => { $('dia').value = hojeISO(); carregar(); });
$('intervalo').addEventListener('change', desenhar);
$('procura').addEventListener('input', desenhar);
$('imprimir').addEventListener('click', () => window.print());
document.querySelector('.hist-filtros').addEventListener('click', (ev) => {
  const b = ev.target.closest('[data-filtro]');
  if (!b) return;
  filtro = b.dataset.filtro;
  document.querySelectorAll('.hist-filtros [data-filtro]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
  desenhar();
});

ligarWebSocket('/ws/balcao', () => { if ($('dia').value === hojeISO()) carregar(); }, (ligado) => {
  socket = ligado;
  $('ligacao').hidden = !ligado || $('dia').value !== hojeISO();
  $('ligacao').classList.toggle('ativa', ligado);
});
setInterval(() => { if ($('dia').value === hojeISO()) carregar(); }, 60000);

carregarUtilizador().catch(mostrarErro);
carregarIntervalos().catch(mostrarErro).finally(carregar);
