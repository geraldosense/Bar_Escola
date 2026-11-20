/**
 * BarEscola – área do aluno (menu, pedido, senhas e horário numa só página).
 * US01 menu do dia · US02 carrinho e intervalo · US03 pagar com o saldo · US04 aviso de pronto.
 * Os dados vêm da API REST (etapa 6) e os avisos chegam por WebSocket (etapa 7).
 */
import {
  api, atualizarSaldo, carregarUtilizador, esc, euros, hora, horaDe, ligarWebSocket,
} from './common.js?v=3';

/* =======================================================
   1. CONFIGURAÇÃO
   ======================================================= */
const HORARIO = { abre: '08:30', fecha: '17:30', dias: [1, 2, 3, 4, 5] }; // segunda a sexta; a saída é às 17:30 e o bar fecha à mesma hora
const FECHO_ANTES = 15;            // minutos (RN3): igual ao servidor
const MAX_POR_PRODUTO = 20;

/* =======================================================
   2. ESTADO
   ======================================================= */
const store = {
  get(k, d) { try { const v = localStorage.getItem('barescola.' + k); return v ? JSON.parse(v) : d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem('barescola.' + k, JSON.stringify(v)); } catch { /* sem armazenamento */ } },
};

const filtrosIniciais = () => ({
  texto: '', campo: 'todos', categoria: '', ordem: 'categoria', precoMax: null, soDisponiveis: false, soFavoritos: false,
});

const state = {
  eu: null,
  saldo: 0,
  produtos: [],
  categorias: [],
  intervalos: [],
  encomendas: [],
  filtros: filtrosIniciais(),
  carrinho: store.get('carrinho', {}),          // { produtoId: quantidade }
  favoritos: new Set(store.get('favoritos', [])),
  detalheQtd: 1,
  destacar: null,                                // senha que acabou de ficar pronta
};
const guardar = () => { store.set('carrinho', state.carrinho); store.set('favoritos', [...state.favoritos]); };

/* =======================================================
   3. UTILITÁRIOS
   ======================================================= */
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const norm = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const debounce = (fn, ms = 160) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
const p2 = (n) => String(n).padStart(2, '0');
const minutos = (hhmm) => { const [h, m] = hhmm.split(':').map(Number); return h * 60 + m; };
const hhmm = (min) => `${p2(Math.floor(min / 60))}:${p2(min % 60)}`;
const seg = (t) => minutos(t) * 60;
const segDoDia = (d) => d.getHours() * 3600 + d.getMinutes() * 60 + d.getSeconds();
const diaUtil = (d = new Date()) => HORARIO.dias.includes(d.getDay());
const dataComHora = (base, t, dias = 0) => { const [h, m] = t.split(':').map(Number); const d = new Date(base); d.setDate(d.getDate() + dias); d.setHours(h, m, 0, 0); return d; };
const diasAteProximoUtil = (base) => { let n = 0; const d = new Date(base); do { d.setDate(d.getDate() + 1); n++; } while (!diaUtil(d)); return n; };
const nomeDia = (n) => (n === 1 ? 'amanhã' : (() => { const d = new Date(); d.setDate(d.getDate() + n); return d.toLocaleDateString('pt-PT', { weekday: 'long' }).replace('-feira', ''); })());

const realcar = (texto, termo) => {
  if (!termo) return esc(texto);
  const i = norm(texto).indexOf(norm(termo));
  if (i < 0) return esc(texto);
  const t = String(texto), n = termo.length;
  return esc(t.slice(0, i)) + '<mark>' + esc(t.slice(i, i + n)) + '</mark>' + esc(t.slice(i + n));
};

const produto = (id) => state.produtos.find((p) => p.id === Number(id));
const noCarrinho = (id) => state.carrinho[id] || 0;
const disponivel = (p) => (p.disponivel ? p.stock : 0);

let avisoT;
function aviso(msg, ms = 2600) {
  const el = $('#toast');
  el.textContent = msg;
  el.classList.add('ver');
  clearTimeout(avisoT);
  avisoT = setTimeout(() => el.classList.remove('ver'), ms);
}
const mostrarErro = (e) => aviso(e.message + (e.detalhes?.length ? ` (${e.detalhes.join('; ')})` : ''), 6000);

/* Intervalos do servidor → { id, nome, inicio, fim, fecho, aberto } */
const intervalos = () => state.intervalos.map((i) => {
  const inicio = hora(i.horaInicio);
  const fim = i.horaFim ? hora(i.horaFim) : hhmm(minutos(inicio) + 15);
  return { id: i.id, nome: i.nome, inicio, fim, fecho: hora(i.horaFechoEncomendas), aberto: i.aberto };
});

/* =======================================================
   4. ÍCONES E FOTOGRAFIAS
   ======================================================= */
const ICONES = {
  bebidas: '<path d="M4 9h12v4.5a5.5 5.5 0 0 1-5.5 5.5h-1A5.5 5.5 0 0 1 4 13.5Z"/><path d="M16 10.5h1.5a2.5 2.5 0 0 1 0 5H16"/><path d="M8 3.5v2.5M12 3.5v2.5"/><path d="M3 21.5h14"/>',
  sandes: '<path d="M3 18.5h18L12 5Z"/><path d="M6.2 14.5h11.6"/><path d="M8.6 11h6.8"/>',
  fruta: '<path d="M12 8c-2-1.6-7.5-1.2-7.5 4.5 0 4.2 3 8.5 5 8.5 1 0 1.6-.5 2.5-.5s1.5.5 2.5.5c2 0 5-4.3 5-8.5C19.5 6.8 14 6.4 12 8Z"/><path d="M12 8c0-2.3 1.2-4.2 3.5-5"/>',
  bolos: '<path d="M3 15c2-5.5 5-8.5 9-8.5s7 3 9 8.5c-1.8 1-3.6 1-5 0-1.2 2-2.6 3-4 3s-2.8-1-4-3c-1.4 1-3.2 1-5 0Z"/><path d="M9.5 7.2 10.5 16M14.5 7.2 13.5 16"/>',
  outros: '<path d="M3 12.5h18a9 7 0 0 1-18 0Z"/><path d="M9 4.5c-1 1 1 2 0 3.5M13.5 4.5c-1 1 1 2 0 3.5"/><path d="M8 21h8"/>',
  todas: '<rect x="4" y="4" width="6.5" height="6.5" rx="1.5"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.5"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.5"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.5"/>',
};
const chaveCategoria = (nome) => (nome ? norm(nome).split(' ')[0] : 'todas');
const icone = (cat, cls = '') => `<svg class="ic ${cls}" viewBox="0 0 24 24" aria-hidden="true">${ICONES[chaveCategoria(cat)] || ICONES.outros}</svg>`;
const CORACAO = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20s-7.5-4.6-7.5-10A4.3 4.3 0 0 1 12 7.4 4.3 4.3 0 0 1 19.5 10c0 5.4-7.5 10-7.5 10Z"/></svg>';
const FECHAR = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>';

/* Fotografias reais (Wikimedia Commons – ver creditos.html): cópia local → original → ilustração SVG */
const PALAVRAS = [
  ['frango', 'frango'], ['pao de queijo', 'pao-queijo'], ['leite', 'leite-chocolate'], ['agua', 'agua'], ['sumo', 'sumo'],
  ['cafe', 'cafe'], ['tosta', 'tosta'], ['sandes', 'sandes'], ['maca', 'maca'], ['banana', 'banana'],
  ['croissant', 'croissant'], ['rissol', 'rissol'], ['salgad', 'rissol'],
];
const POR_CATEGORIA = { bebidas: 'bebida', sandes: 'sandes', fruta: 'maca', bolos: 'croissant' };
const FOTOS = {
  agua: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/5/5b/Evian_Label-Free_Bottle.jpg/500px-Evian_Label-Free_Bottle.jpg',
  sumo: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/6/67/Orange_juice_1_edit1.jpg/500px-Orange_juice_1_edit1.jpg',
  'leite-chocolate': 'https://thumb.wikimedia.org/wikipedia/commons/thumb/2/23/Chocolate_milk.JPG/500px-Chocolate_milk.JPG',
  cafe: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/3/39/Cup_of_espresso_02.jpg/500px-Cup_of_espresso_02.jpg',
  sandes: 'https://upload.wikimedia.org/wikipedia/commons/c/c6/Ham_sandwich.jpg',
  tosta: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/f/ff/Grilled_ham_and_cheese_sandwich.jpg/500px-Grilled_ham_and_cheese_sandwich.jpg',
  frango: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/0/0a/Chicken_sandwich.jpg/500px-Chicken_sandwich.jpg',
  maca: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/e/eb/Wet_apple_isolated_on_white.jpg/500px-Wet_apple_isolated_on_white.jpg',
  banana: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/1/10/Banana_isolated_on_white.jpg/500px-Banana_isolated_on_white.jpg',
  croissant: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/d/dc/Croissants_au_beurre_%2818953292873%29.jpg/500px-Croissants_au_beurre_%2818953292873%29.jpg',
  'pao-queijo': 'https://thumb.wikimedia.org/wikipedia/commons/thumb/a/aa/Pao_de_queijo_brasil.jpg/500px-Pao_de_queijo_brasil.jpg',
  rissol: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/a/a2/Risole2.jpg/500px-Risole2.jpg',
};
function foto(p) {
  const nome = norm(p.nome);
  const achada = PALAVRAS.find(([k]) => nome.includes(k));
  const chave = achada ? achada[1] : (POR_CATEGORIA[chaveCategoria(p.categoria)] ?? 'produto');
  const svg = `../img/produtos/${chave}.svg`;
  return FOTOS[chave]
    ? `<img src="../img/fotos/${chave}.jpg" data-alternativas="${FOTOS[chave]}|${svg}" alt="" loading="lazy" width="400" height="225">`
    : `<img src="${svg}" alt="" loading="lazy" width="400" height="225">`;
}
document.addEventListener('error', (ev) => {
  const img = ev.target;
  if (!(img instanceof HTMLImageElement) || !img.dataset.alternativas) return;
  const [seguinte, ...resto] = img.dataset.alternativas.split('|');
  img.dataset.alternativas = resto.join('|');
  img.src = seguinte;
}, true);

/* =======================================================
   5. TEMPO REAL: hero, régua do dia e horário
   ======================================================= */
const contagemUnidades = (ms) => {
  const t = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), s = t % 60;
  const u = (x) => `<span class="u">${x}</span>`;
  return h ? `${h}${u('h')}${p2(m)}${u('m')}${p2(s)}${u('s')}` : `${m}${u('m')}${p2(s)}${u('s')}`;
};
const contagemFalada = (ms) => {
  const t = Math.max(0, Math.round(ms / 60000));
  if (t < 1) return 'menos de um minuto';
  const h = Math.floor(t / 60), m = t % 60;
  return [h ? `${h} ${h === 1 ? 'hora' : 'horas'}` : '', m ? `${m} ${m === 1 ? 'minuto' : 'minutos'}` : ''].filter(Boolean).join(' e ');
};

function faseAtual(agora = new Date()) {
  const s = segDoDia(agora);
  const ivs = intervalos();
  if (!diaUtil(agora) || s >= seg(HORARIO.fecha)) {
    const n = diasAteProximoUtil(agora);
    return { tipo: 'fechado', chave: 'fechado', alvo: dataComHora(agora, HORARIO.abre, n), dias: n };
  }
  if (s < seg(HORARIO.abre)) return { tipo: 'antes', chave: 'antes', alvo: dataComHora(agora, HORARIO.abre) };
  const atual = ivs.find((i) => s >= seg(i.inicio) && s < seg(i.fim));
  if (atual) return { tipo: 'intervalo', chave: 'iv-' + atual.id, iv: atual, alvo: dataComHora(agora, atual.fim) };
  const prox = ivs.find((i) => seg(i.inicio) > s);
  if (prox) return { tipo: 'aula', chave: 'aula-' + prox.id, iv: prox, alvo: dataComHora(agora, prox.inicio) };
  return { tipo: 'fim', chave: 'fim', alvo: dataComHora(agora, HORARIO.fecha) };
}

let ultimaChave = '', ultimoMinuto = -1;
function tique() {
  const agora = new Date();
  if (state.intervalos.length) {
    const fase = faseAtual(agora);
    const minuto = Math.floor(agora.getTime() / 60000);
    renderRelogio(agora, fase);
    if (fase.chave !== ultimaChave || minuto !== ultimoMinuto) {
      const mudou = ultimaChave && fase.chave !== ultimaChave;
      ultimaChave = fase.chave; ultimoMinuto = minuto;
      renderHero(agora, fase);
      if (mudou) {
        if (fase.tipo === 'intervalo') aviso(`Tocou para o ${fase.iv.nome.toLowerCase()}.`);
        recarregarIntervalos();          // os intervalos abertos mudam com a hora (RN3)
      }
    }
  }
  setTimeout(tique, 1000 - (Date.now() % 1000) + 15);
}

function renderRelogio(agora, fase) {
  $('#relogio').textContent = `${p2(agora.getHours())}:${p2(agora.getMinutes())}:${p2(agora.getSeconds())}`;
  const falta = fase.alvo - agora;
  $('#heroHora').innerHTML = fase.tipo === 'fechado' ? HORARIO.abre : contagemUnidades(falta);
  $('#heroHora').classList.toggle('longa', fase.tipo !== 'fechado' && falta >= 3600000);
  const abre = seg(HORARIO.abre), fecha = seg(HORARIO.fecha), s = segDoDia(agora);
  const dentro = diaUtil(agora) && s >= abre && s < fecha;
  const pct = dentro ? ((s - abre) / (fecha - abre)) * 100 : (diaUtil(agora) && s >= fecha ? 100 : 0);
  const feito = $('#regua .regua-feito'), ponto = $('#regua .regua-agora');
  if (feito) feito.style.width = pct + '%';
  if (ponto) { ponto.style.left = pct + '%'; ponto.hidden = !dentro; }
}

function renderHero(agora = new Date(), fase = faseAtual(agora)) {
  const s = segDoDia(agora);
  const aberto = diaUtil(agora) && s >= seg(HORARIO.abre) && s < seg(HORARIO.fecha);
  const estado = $('#estado');
  estado.classList.toggle('aberto', aberto);
  estado.textContent = aberto ? `Bar aberto até às ${HORARIO.fecha}` : 'Bar fechado';
  $('#inicio').dataset.fase = fase.tipo;

  const ivs = intervalos();
  const rot = $('#heroRot'), sub = $('#heroSub');
  if (fase.tipo === 'aula') {
    rot.textContent = `Até ao ${fase.iv.nome.toLowerCase()}`;
    sub.textContent = fase.iv.aberto
      ? `Toca às ${fase.iv.inicio}. Encomenda até às ${fase.iv.fecho} e o pedido fica pronto no toque.`
      : `Toca às ${fase.iv.inicio}. As encomendas para este intervalo já fecharam; escolhe o seguinte.`;
  } else if (fase.tipo === 'intervalo') {
    rot.textContent = `${fase.iv.nome} a decorrer`;
    sub.textContent = `Acaba às ${fase.iv.fim}. Se já tens senha, levanta-a no balcão.`;
  } else if (fase.tipo === 'fim') {
    rot.textContent = 'Até à saída';
    sub.textContent = `Já não há mais intervalos hoje. A saída é às ${HORARIO.fecha} e o bar fecha à mesma hora.`;
  } else if (fase.tipo === 'antes') {
    rot.textContent = 'Até o bar abrir';
    sub.textContent = `Abre às ${HORARIO.abre}. O primeiro intervalo é às ${ivs[0]?.inicio ?? '--:--'}; já podes deixar a encomenda feita.`;
  } else {
    rot.textContent = `O bar abre ${nomeDia(fase.dias)} às`;
    sub.textContent = 'Volta nesse dia para encomendar para o intervalo.';
  }

  const abre = seg(HORARIO.abre), fecha = seg(HORARIO.fecha);
  const pos = (x) => ((x - abre) / (fecha - abre)) * 100;
  const util = diaUtil(agora);
  const blocos = ivs.map((i) => {
    const a = seg(i.inicio), b = seg(i.fim);
    const cls = !util ? '' : s >= b ? 'passou' : s >= a ? 'atual' : fase.iv && fase.iv.id === i.id ? 'proximo' : '';
    return `<div class="regua-iv ${cls}" style="left:${pos(a)}%;width:${pos(b) - pos(a)}%">
      <span class="regua-hora">${i.inicio}</span><span class="regua-bloco"></span><span class="regua-nome">${esc(/almo/i.test(i.nome) ? 'Almoço' : 'Intervalo')}</span></div>`;
  }).join('');
  $('#regua').innerHTML = `
    <div class="regua-linha"></div><div class="regua-feito"></div>
    <div class="regua-ponta regua-ini"><span class="regua-hora">${HORARIO.abre}</span><span class="regua-tique"></span><span class="regua-nome">Abre</span></div>
    ${blocos}
    <div class="regua-ponta regua-fim"><span class="regua-hora">${HORARIO.fecha}</span><span class="regua-tique"></span><span class="regua-nome">Saída</span></div>
    <span class="regua-agora" hidden></span>`;
  $('#regua').setAttribute('aria-label', `Dia escolar das ${HORARIO.abre} às ${HORARIO.fecha}. ${ivs.map((i) => `${i.nome} das ${i.inicio} às ${i.fim}`).join('; ')}.`);
  renderRelogio(agora, fase);
  renderSlots(agora, fase);
}

function renderSlots(agora, fase) {
  const s = segDoDia(agora), util = diaUtil(agora);
  $('#slotsLista').innerHTML = [
    `<li class="${util && s >= seg(HORARIO.abre) ? 'passou' : ''}"><span>Abertura</span><strong>${HORARIO.abre}</strong></li>`,
    ...intervalos().map((i) => {
      const a = seg(i.inicio), b = seg(i.fim);
      const cls = !util ? '' : s >= b ? 'passou' : s >= a ? 'atual' : fase.iv && fase.iv.id === i.id ? 'proximo' : '';
      const extra = cls === 'atual' ? ' <em>agora</em>' : cls === 'proximo' ? ` <em>daqui a ${contagemFalada(dataComHora(agora, i.inicio) - agora)}</em>` : '';
      return `<li class="${cls}"><span>${esc(i.nome)}${extra}</span><strong>${i.inicio} – ${i.fim}</strong></li>`;
    }),
    `<li class="${util && s >= seg(HORARIO.fecha) ? 'passou' : ''}"><span>Saída</span><strong>${HORARIO.fecha}</strong></li>`,
  ].join('');
}

/* Intervalos onde ainda se pode levantar (decidido pelo servidor: RN3) */
function renderLevantamento() {
  const sel = $('#levantamento');
  const atual = sel.value;
  const abertos = intervalos().filter((i) => i.aberto);
  sel.innerHTML = abertos.length
    ? abertos.map((i) => `<option value="${i.id}">${esc(i.nome)}, ${i.inicio} – ${i.fim} (encomendas até às ${i.fecho})</option>`).join('')
    : '<option value="">Hoje já não há intervalos abertos</option>';
  if ([...sel.options].some((o) => o.value === atual)) sel.value = atual;
}

/* =======================================================
   6. MENU
   ======================================================= */
function renderDestaque() {
  const lista = state.produtos.filter((p) => disponivel(p) > 0);
  const el = $('#destaque');
  if (!lista.length) { el.innerHTML = '<h3>Hoje o menu está vazio</h3>'; return; }
  const dia = Math.floor((Date.now() - new Date(new Date().getFullYear(), 0, 0)) / 864e5);
  const p = lista[dia % lista.length];
  el.innerHTML = `
    <span class="selo">Sugestão do dia</span>
    ${icone(p.categoria, 'ic-grande')}
    <h3>${esc(p.nome)}</h3>
    <p>${esc(p.categoria)}. ${disponivel(p) <= 3 ? `Restam só ${disponivel(p)}.` : 'Pronto para o próximo intervalo.'}</p>
    <div class="pd-pe">
      <span class="preco">${euros(p.preco)}</span>
      <button class="btn-add" data-add="${p.id}">Adicionar</button>
      <button type="button" class="btn-texto" data-open="${p.id}">Ver detalhes</button>
    </div>`;
}

function renderCategorias() {
  const conta = (c) => state.produtos.filter((p) => !c || p.categoria === c).length;
  const todas = [{ id: '', nome: 'Tudo' }, ...state.categorias.map((c) => ({ id: c, nome: c }))];
  $('#catLista').innerHTML = todas.map((c) => `
    <button type="button" class="cat-btn" data-cat="${esc(c.id)}" aria-pressed="${state.filtros.categoria === c.id}">
      ${icone(c.id)}<span>${esc(c.nome)}</span><span class="n">${conta(c.id)}</span>
    </button>`).join('');
  $('#catChips').innerHTML = todas.map((c) => `
    <button type="button" class="chip" data-cat="${esc(c.id)}" aria-pressed="${state.filtros.categoria === c.id}">
      ${icone(c.id)}${esc(c.nome)}
    </button>`).join('');
}

function produtosFiltrados() {
  const f = state.filtros;
  const q = norm(f.texto.trim());
  const lista = state.produtos.filter((p) => {
    if (f.categoria && p.categoria !== f.categoria) return false;
    if (f.precoMax != null && Number(p.preco) > f.precoMax + 1e-9) return false;
    if (f.soDisponiveis && !disponivel(p)) return false;
    if (f.soFavoritos && !state.favoritos.has(p.id)) return false;
    if (!q) return true;
    const alvo = { todos: [p.nome, p.categoria], nome: [p.nome], categoria: [p.categoria] }[f.campo];
    return alvo.some((x) => norm(x).includes(q));
  });
  const ord = {
    categoria: (a, b) => a.categoria.localeCompare(b.categoria, 'pt') || a.nome.localeCompare(b.nome, 'pt'),
    'preco-asc': (a, b) => a.preco - b.preco,
    'preco-desc': (a, b) => b.preco - a.preco,
    nome: (a, b) => a.nome.localeCompare(b.nome, 'pt'),
  }[f.ordem];
  lista.sort(ord);
  lista.sort((a, b) => (disponivel(b) > 0) - (disponivel(a) > 0)); // esgotados no fim
  return lista;
}

const nFiltrosAtivos = () => { const f = state.filtros; return (f.soDisponiveis ? 1 : 0) + (f.soFavoritos ? 1 : 0) + (f.precoMax != null ? 1 : 0); };

function cartao(p) {
  const s = disponivel(p);
  const q = noCarrinho(p.id);
  const fav = state.favoritos.has(p.id);
  const termo = state.filtros.texto.trim();
  const realNome = ['todos', 'nome'].includes(state.filtros.campo) ? termo : '';
  const realCat = ['todos', 'categoria'].includes(state.filtros.campo) ? termo : '';
  const stockTxt = s && s <= 3 ? `Restam ${s}` : '';
  const limite = Math.min(s, MAX_POR_PRODUTO);
  let acao;
  if (!s) acao = '<span class="esgotado-txt">Esgotado</span>';
  else if (q >= limite) acao = `<button class="btn-add" disabled>No pedido <span class="qtd">${q}</span></button>`;
  else acao = `<button class="btn-add" data-add="${p.id}" aria-label="Adicionar ${esc(p.nome)} ao pedido">Adicionar${q ? ` <span class="qtd">${q}</span>` : ''}</button>`;
  return `
    <article class="bilhete ${s ? '' : 'esgotado'}">
      <button type="button" class="bil-foto" data-open="${p.id}" tabindex="-1" aria-hidden="true">${foto(p)}</button>
      <div class="bil-corpo">
        <div class="bil-topo">
          <span class="bil-ic">${icone(p.categoria)}</span>
          ${stockTxt ? `<span class="bil-stock">${stockTxt}</span>` : ''}
          <button class="fav" data-fav="${p.id}" aria-pressed="${fav}" aria-label="${fav ? 'Tirar dos' : 'Pôr nos'} favoritos: ${esc(p.nome)}">${CORACAO}</button>
        </div>
        <h3 class="bil-nome"><button data-open="${p.id}">${realcar(p.nome, realNome)}</button></h3>
        <p class="bil-ing">${realcar(p.categoria, realCat)}</p>
        <ul class="bil-meta">
          <li>${s ? `${s} em stock` : 'Sem stock hoje'}</li>
        </ul>
      </div>
      <div class="bil-corte" aria-hidden="true"></div>
      <div class="bil-pe">
        <span class="preco">${euros(p.preco)}</span>
        ${acao}
      </div>
    </article>`;
}

function renderGrid() {
  const lista = produtosFiltrados();
  const grid = $('#grid');
  grid.innerHTML = lista.map(cartao).join('');
  grid.hidden = !lista.length;
  $('#empty').hidden = !!lista.length;
  const total = state.produtos.length;
  const cat = state.filtros.categoria;
  const termo = state.filtros.texto.trim();
  $('#resultInfo').textContent = lista.length === total
    ? `${total} produtos`
    : `${lista.length} ${lista.length === 1 ? 'produto' : 'produtos'}${cat ? ` em ${cat}` : ''}${termo ? ` para “${termo}”` : ''}`;
  $('#menuTitulo').textContent = cat || 'Menu de hoje';
  $$('[data-cat]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.cat === cat)));
  const n = nFiltrosAtivos();
  $('#nFiltros').textContent = n ? String(n) : '';
}

/* ---------- Detalhe ---------- */
function renderDetalhe(p) {
  const s = disponivel(p);
  const fav = state.favoritos.has(p.id);
  const livre = Math.max(0, Math.min(s, MAX_POR_PRODUTO) - noCarrinho(p.id));
  state.detalheQtd = Math.min(Math.max(1, state.detalheQtd), Math.max(1, livre));
  const parecidos = state.produtos.filter((x) => x.categoria === p.categoria && x.id !== p.id && disponivel(x)).slice(0, 3);
  let botao;
  if (!s) botao = '<button class="btn btn-azul" disabled>Esgotado</button>';
  else if (!livre) botao = '<button class="btn btn-azul" disabled>Já tens o máximo no pedido</button>';
  else botao = `<button class="btn btn-azul" id="detAdd" data-id="${p.id}">Adicionar ${state.detalheQtd > 1 ? `${state.detalheQtd} ` : ''}por ${euros(p.preco * state.detalheQtd)}</button>`;

  $('#detalheConteudo').innerHTML = `
    <div class="det">
      <div class="det-lado">
        <span class="det-cat">${esc(p.categoria)}</span>
        ${icone(p.categoria, 'ic-enorme')}
        <span class="det-preco">${euros(p.preco)}</span>
        <button class="btn-icone det-fechar" data-fechar aria-label="Fechar">${FECHAR}</button>
      </div>
      <div class="det-corpo">
        <div>
          <h2 id="detNome">${esc(p.nome)}</h2>
          <div class="det-etq">
            ${s === 0 ? '<span class="etq alerta">Esgotado</span>' : s <= 3 ? `<span class="etq alerta">Restam ${s}</span>` : `<span class="etq verde">${s} em stock</span>`}
            <span class="etq">Máximo ${MAX_POR_PRODUTO} por encomenda</span>
          </div>
        </div>
        <div class="bil-foto" style="border-radius:var(--r)">${foto(p)}</div>
        <div class="det-compra">
          <div class="passo" role="group" aria-label="Quantidade">
            <button type="button" data-passo="-1" aria-label="Menos um" ${state.detalheQtd <= 1 ? 'disabled' : ''}>−</button>
            <output id="detQtd">${state.detalheQtd}</output>
            <button type="button" data-passo="1" aria-label="Mais um" ${state.detalheQtd >= livre ? 'disabled' : ''}>+</button>
          </div>
          ${botao}
          <button class="fav" data-fav="${p.id}" aria-pressed="${fav}" aria-label="${fav ? 'Tirar dos' : 'Pôr nos'} favoritos">${CORACAO}</button>
        </div>
        ${parecidos.length ? `
        <div class="det-bloco">
          <h3>Também em ${esc(p.categoria.toLowerCase())}</h3>
          <div class="parecidos">${parecidos.map((r) => `
            <button class="parecido" data-ir="${r.id}">${icone(r.categoria)}<span>${esc(r.nome)}</span><strong>${euros(r.preco)}</strong></button>`).join('')}
          </div>
        </div>` : ''}
      </div>
    </div>`;
}

let focoAntes = null, detalheId = null;
function abrirDetalhe(id) {
  const p = produto(id);
  const dlg = $('#detalhe');
  if (!p) { fecharDetalhe(); return; }
  if (!dlg.open) { focoAntes = document.activeElement; state.detalheQtd = 1; }
  detalheId = p.id;
  renderDetalhe(p);
  if (!dlg.open) dlg.showModal();
  dlg.scrollTop = 0;
}
function fecharDetalhe() {
  const dlg = $('#detalhe');
  if (dlg.open) dlg.close();
  detalheId = null;
  if (focoAntes && document.contains(focoAntes)) focoAntes.focus({ preventScroll: true });
}

/* =======================================================
   7. PEDIDO (gaveta)
   ======================================================= */
const totalPedido = () => Object.entries(state.carrinho).reduce((s, [id, q]) => { const p = produto(id); return p ? s + Number(p.preco) * q : s; }, 0);
const artigos = () => Object.values(state.carrinho).reduce((a, b) => a + b, 0);

function renderContador() {
  const n = artigos();
  const c = $('#cartCount');
  c.textContent = n;
  c.dataset.zero = String(n === 0);
  $('#cartBtn').setAttribute('aria-label', `Abrir pedido, ${n} ${n === 1 ? 'artigo' : 'artigos'}`);
}

function renderPedido() {
  renderContador();
  const linhas = Object.entries(state.carrinho).map(([id, q]) => ({ p: produto(id), q })).filter((x) => x.p);
  const corpo = $('#cartItems');
  const pe = $('#cartFoot');
  if (!linhas.length) {
    corpo.innerHTML = `
      <div class="pedido-vazio">
        <h3>Ainda não escolheste nada</h3>
        <p>Adiciona produtos a partir do menu e paga aqui com o cartão de estudante.</p>
        <a href="#menu" class="btn btn-azul" data-fechar-pedido>Ir para o menu</a>
      </div>`;
    pe.hidden = true;
    return;
  }
  pe.hidden = false;
  corpo.innerHTML = linhas.map(({ p, q }) => `
    <div class="linha">
      <span class="ic-tile">${icone(p.categoria)}</span>
      <div><div class="linha-nome">${esc(p.nome)}</div><div class="linha-sub">${euros(p.preco)} cada</div></div>
      <div class="linha-dir">
        <span class="linha-preco">${euros(p.preco * q)}</span>
        <div class="passo" role="group" aria-label="Quantidade de ${esc(p.nome)}">
          <button type="button" data-qtd="-1" data-id="${p.id}" aria-label="${q === 1 ? 'Remover' : 'Menos um'}">−</button>
          <output>${q}</output>
          <button type="button" data-qtd="1" data-id="${p.id}" aria-label="Mais um" ${q >= Math.min(disponivel(p), MAX_POR_PRODUTO) ? 'disabled' : ''}>+</button>
        </div>
      </div>
    </div>`).join('');

  const total = totalPedido();
  const fica = state.saldo - total;
  $('#saldoAtual').textContent = euros(state.saldo);
  $('#total').textContent = euros(total);
  const apos = $('#saldoApos');
  apos.textContent = euros(fica);
  apos.classList.toggle('negativo', fica < 0);
  const erro = $('#cartErro');
  const semIntervalo = !$('#levantamento').value;
  erro.hidden = fica >= 0 && !semIntervalo;
  if (fica < 0) erro.textContent = `Faltam ${euros(-fica)} no cartão. Carrega-o na secretaria ou tira alguns produtos.`;
  else if (semIntervalo) erro.textContent = 'Hoje já não há intervalos abertos para encomendar.';
  const btn = $('#confirmar');
  if (btn.dataset.aPagar !== 'sim') {
    btn.disabled = fica < 0 || semIntervalo;
    btn.textContent = `Pagar ${euros(total)} com o cartão`;
  }
}

function adicionar(id, qtd = 1) {
  const p = produto(id);
  if (!p) return;
  const max = Math.min(disponivel(p), MAX_POR_PRODUTO);
  if (noCarrinho(p.id) + qtd > max) { aviso(disponivel(p) ? `Só podes levar ${max}.` : `${p.nome} esgotou.`); return; }
  state.carrinho[p.id] = noCarrinho(p.id) + qtd;
  guardar();
  renderPedido();
  renderGrid();
  const b = $('#cartBtn');
  b.classList.remove('mexeu'); void b.offsetWidth; b.classList.add('mexeu');
  aviso(`${qtd > 1 ? `${qtd} × ` : ''}${p.nome} adicionado ao pedido`);
}

function mudarQtd(id, d) {
  const nova = noCarrinho(id) + d;
  if (nova <= 0) delete state.carrinho[id];
  else if (nova <= Math.min(disponivel(produto(id)), MAX_POR_PRODUTO)) state.carrinho[id] = nova;
  guardar();
  renderPedido();
  renderGrid();
}

const gaveta = () => $('#cartDrawer');
function abrirPedido() {
  renderLevantamento();
  renderPedido();
  gaveta().classList.add('aberta');
  gaveta().setAttribute('aria-hidden', 'false');
  $('#backdrop').hidden = false;
  $('#cartBtn').setAttribute('aria-expanded', 'true');
  document.body.classList.add('sem-scroll');
  setTimeout(() => gaveta().focus(), 60);
}
function fecharPedido() {
  if (!gaveta().classList.contains('aberta')) return;
  gaveta().classList.remove('aberta');
  gaveta().setAttribute('aria-hidden', 'true');
  $('#backdrop').hidden = true;
  $('#cartBtn').setAttribute('aria-expanded', 'false');
  document.body.classList.remove('sem-scroll');
  $('#cartBtn').focus({ preventScroll: true });
}

async function pagar() {
  const total = totalPedido();
  const intervaloId = Number($('#levantamento').value);
  if (!total || !intervaloId || total > state.saldo) return;
  const btn = $('#confirmar');
  btn.dataset.aPagar = 'sim';
  btn.disabled = true;
  btn.textContent = 'A pagar…';
  const linhas = Object.entries(state.carrinho).map(([id, q]) => ({ produtoId: Number(id), quantidade: q }));
  try {
    const { encomenda: enc, saldoRestante } = await api('/encomendas', { method: 'POST', body: { intervaloId, linhas } });
    state.saldo = Number(saldoRestante);
    atualizarSaldo(state.saldo);
    state.carrinho = {};
    guardar();
    $('#cartFoot').hidden = true;
    $('#cartItems').innerHTML = `
      <div class="sucesso">
        <div class="senha">
          <div class="senha-canhoto">
            <small>Senha</small>
            <span class="senha-codigo">${enc.id}</span>
            <small>${esc(enc.intervalo)}, ${hora(enc.horaIntervalo)}</small>
          </div>
          <div class="senha-info">
            <ul>${enc.linhas.map((l) => `<li>${l.quantidade} × ${esc(l.produto)}</li>`).join('')}</ul>
            <div class="senha-pe"><span>Pago com o cartão</span><strong>${euros(enc.total)}</strong></div>
          </div>
        </div>
        <p>Diz o número ${enc.id} ao balcão. No cartão ficaram ${euros(state.saldo)}.</p>
        <a href="#encomendas" class="btn btn-azul" data-fechar-pedido>Ver as minhas senhas</a>
      </div>`;
    renderContador();
    aviso(`Pago. A tua senha é a ${enc.id}.`);
    await Promise.all([recarregarProdutos(), carregarEncomendas()]);
  } catch (e) {
    mostrarErro(e);
    await recarregarProdutos();
  } finally {
    delete btn.dataset.aPagar;
    if (!$('#cartFoot').hidden) renderPedido();
  }
}

/* =======================================================
   8. SENHAS (encomendas reais + avisos em tempo real)
   ======================================================= */
const ESTADOS = {
  PAGA: { cls: 'paga', txt: 'Paga, à espera do bar' },
  EM_PREPARACAO: { cls: 'prep', txt: 'Em preparação' },
  PRONTA: { cls: 'pronta', txt: 'Pronta no balcão' },
  ENTREGUE: { cls: 'levantada', txt: 'Entregue' },
  CANCELADA: { cls: 'cancelada', txt: 'Cancelada, valor devolvido' },
};

function renderEncomendas() {
  const el = $('#listaEncomendas');
  if (!state.encomendas.length) {
    el.innerHTML = '<p class="senhas-vazio">Ainda não tens senhas. Quando pagares um pedido, o número aparece aqui e no ecrã do balcão.</p>';
    return;
  }
  el.innerHTML = state.encomendas.map((e) => {
    const st = ESTADOS[e.estado] ?? { cls: '', txt: e.estado };
    return `
      <article class="senha ${st.cls} ${e.id === state.destacar ? 'acabou' : ''}" id="senha-${e.id}">
        <div class="senha-canhoto">
          <small>Senha</small>
          <span class="senha-codigo">${e.id}</span>
          <small>${esc(e.intervalo)}, ${hora(e.horaIntervalo)}</small>
        </div>
        <div class="senha-info">
          <span class="senha-estado ${st.cls}">${st.txt}</span>
          <ul>${e.linhas.map((l) => `<li>${l.quantidade} × ${esc(l.produto)}</li>`).join('')}</ul>
          ${e.entregaAutomatica ? '<p class="nota">Fechada automaticamente no fim do dia.</p>' : ''}
          <div class="senha-pe"><span>${e.dataHora ? `Pedida às ${horaDe(e.dataHora)}` : ''}</span><strong>${euros(e.total)}</strong></div>
          ${e.podeCancelar ? `<div class="senha-acoes"><button type="button" class="btn-cancelar" data-cancelar="${e.id}">Cancelar e devolver saldo</button></div>` : ''}
        </div>
      </article>`;
  }).join('');
}

async function carregarEncomendas() {
  try {
    state.encomendas = await api('/encomendas/minhas');
    renderEncomendas();
  } catch (e) { mostrarErro(e); }
}

async function cancelar(id) {
  if (!confirm(`Cancelar a senha ${id}? O valor volta para o teu cartão.`)) return;
  try {
    await api(`/encomendas/${id}/cancelar`, { method: 'POST' });
    aviso(`Senha ${id} cancelada. O valor voltou para o teu cartão.`);
    await Promise.all([carregarEncomendas(), atualizarEu(), recarregarProdutos()]);
  } catch (e) { mostrarErro(e); }
}

function aoReceberAviso(msg) {
  if (msg.tipo === 'PEDIDO_PRONTO') {
    state.destacar = msg.encomendaId;
    aviso(msg.mensagem, 8000);
    navigator.vibrate?.([200, 100, 200]);
    if ('Notification' in window && Notification.permission === 'granted') new Notification('BarEscola', { body: msg.mensagem });
  } else if (msg.estado === 'EM_PREPARACAO') {
    aviso(msg.mensagem);
  }
  carregarEncomendas();
}

/* =======================================================
   9. DADOS
   ======================================================= */
async function atualizarEu() {
  state.eu = await carregarUtilizador();
  state.saldo = Number(state.eu.aluno?.saldo ?? 0);
  $('#utilizadorEmail').textContent = state.eu.username;
  if (!$('#cartFoot').hidden) renderPedido();
}

async function recarregarProdutos() {
  state.produtos = await api('/produtos?ativos=true');
  state.categorias = [...new Set(state.produtos.map((p) => p.categoria))].sort((a, b) => a.localeCompare(b, 'pt'));
  for (const id of Object.keys(state.carrinho)) {
    const p = produto(id);
    if (!p || !disponivel(p)) delete state.carrinho[id];
    else if (state.carrinho[id] > disponivel(p)) state.carrinho[id] = disponivel(p);
  }
  guardar();
  renderCategorias();
  renderGrid();
  renderDestaque();
  renderContador();
}

async function recarregarIntervalos() {
  try {
    state.intervalos = await api('/intervalos');
    renderLevantamento();
    renderHero();
    if (gaveta().classList.contains('aberta')) renderPedido();
  } catch (e) { mostrarErro(e); }
}

/* =======================================================
   10. EVENTOS
   ======================================================= */
function sincronizarControlos() {
  const f = state.filtros;
  $('#pesquisa').value = f.texto;
  $('#campoPesquisa').value = f.campo;
  $('#ordem').value = f.ordem;
  $('#soDisponiveis').checked = f.soDisponiveis;
  $('#soFavoritos').checked = f.soFavoritos;
  const r = $('#precoMax');
  r.value = f.precoMax ?? r.max;
  $('#precoMaxOut').textContent = f.precoMax == null ? 'qualquer preço' : euros(f.precoMax);
}
function limparFiltros() { state.filtros = filtrosIniciais(); sincronizarControlos(); renderGrid(); }

function alternarFav(id) {
  id = Number(id);
  const p = produto(id);
  if (state.favoritos.has(id)) { state.favoritos.delete(id); aviso(`${p.nome} saiu dos favoritos`); }
  else { state.favoritos.add(id); aviso(`${p.nome} está nos favoritos`); }
  guardar();
  renderGrid();
  if ($('#detalhe').open) renderDetalhe(p);
}

function ligarEventos() {
  $('#pesquisa').addEventListener('input', debounce((e) => { state.filtros.texto = e.target.value; renderGrid(); }));
  $('#campoPesquisa').addEventListener('change', (e) => { state.filtros.campo = e.target.value; renderGrid(); });
  $('#ordem').addEventListener('change', (e) => { state.filtros.ordem = e.target.value; renderGrid(); });
  $('#precoMax').addEventListener('input', (e) => {
    const v = Number(e.target.value);
    state.filtros.precoMax = v >= Number(e.target.max) ? null : v;
    $('#precoMaxOut').textContent = state.filtros.precoMax == null ? 'qualquer preço' : euros(v);
    renderGrid();
  });
  $('#soDisponiveis').addEventListener('change', (e) => { state.filtros.soDisponiveis = e.target.checked; renderGrid(); });
  $('#soFavoritos').addEventListener('change', (e) => { state.filtros.soFavoritos = e.target.checked; renderGrid(); });
  $('#limparFiltros').addEventListener('click', limparFiltros);
  $('#emptyReset').addEventListener('click', limparFiltros);

  document.addEventListener('click', (e) => {
    const t = e.target;
    const cat = t.closest('[data-cat]');
    if (cat) {
      state.filtros.categoria = cat.dataset.cat;
      renderGrid();
      if (cat.classList.contains('chip')) cat.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' });
      return;
    }
    const fav = t.closest('[data-fav]');
    if (fav) { e.preventDefault(); alternarFav(fav.dataset.fav); return; }
    const add = t.closest('[data-add]');
    if (add) { e.preventDefault(); adicionar(add.dataset.add); return; }
    const open = t.closest('[data-open]');
    if (open) { abrirDetalhe(open.dataset.open); return; }
    const ir = t.closest('[data-ir]');
    if (ir) { state.detalheQtd = 1; abrirDetalhe(ir.dataset.ir); return; }
    const canc = t.closest('[data-cancelar]');
    if (canc) { cancelar(Number(canc.dataset.cancelar)); return; }
    if (t.closest('[data-fechar-pedido]')) fecharPedido();
    // fecha o menu da conta ao clicar fora
    $$('details.utilizador[open]').forEach((d) => { if (!d.contains(t)) d.removeAttribute('open'); });
  });

  const dlg = $('#detalhe');
  dlg.addEventListener('click', (e) => {
    if (e.target === dlg || e.target.closest('[data-fechar]')) { fecharDetalhe(); return; }
    const passo = e.target.closest('[data-passo]');
    if (passo) {
      state.detalheQtd += Number(passo.dataset.passo);
      renderDetalhe(produto(detalheId));
      const alvo = $(`[data-passo="${passo.dataset.passo}"]`, dlg);
      if (alvo && !alvo.disabled) alvo.focus(); else $('#detAdd')?.focus();
      return;
    }
    const add = e.target.closest('#detAdd');
    if (add) { adicionar(add.dataset.id, state.detalheQtd); fecharDetalhe(); }
  });
  dlg.addEventListener('cancel', (e) => { e.preventDefault(); fecharDetalhe(); });

  $('#cartBtn').addEventListener('click', abrirPedido);
  $('#cartClose').addEventListener('click', fecharPedido);
  $('#backdrop').addEventListener('click', fecharPedido);
  $('#cartItems').addEventListener('click', (e) => {
    const b = e.target.closest('[data-qtd]');
    if (b) mudarQtd(Number(b.dataset.id), Number(b.dataset.qtd));
  });
  $('#levantamento').addEventListener('change', renderPedido);
  $('#confirmar').addEventListener('click', pagar);
  $('#esvaziar').addEventListener('click', () => { state.carrinho = {}; guardar(); renderPedido(); renderGrid(); aviso('Pedido esvaziado'); });

  const toggle = $('#navToggle'), nav = $('#mainNav');
  toggle.addEventListener('click', () => {
    const aberto = toggle.getAttribute('aria-expanded') === 'true';
    toggle.setAttribute('aria-expanded', String(!aberto));
    nav.classList.toggle('aberto', !aberto);
  });
  nav.addEventListener('click', (e) => {
    if (e.target.closest('a')) { toggle.setAttribute('aria-expanded', 'false'); nav.classList.remove('aberto'); }
  });

  if ('IntersectionObserver' in window) {
    const links = $$('#mainNav a');
    const io = new IntersectionObserver((ents) => ents.forEach((en) => {
      if (en.isIntersecting) links.forEach((a) => a.classList.toggle('ativo', a.getAttribute('href') === '#' + en.target.id));
    }), { rootMargin: '-40% 0px -55% 0px' });
    ['inicio', 'menu', 'encomendas', 'horario'].forEach((id) => io.observe(document.getElementById(id)));
  }

  document.addEventListener('keydown', (e) => {
    if (e.key === '/' && !/input|textarea|select/i.test(document.activeElement.tagName)) { e.preventDefault(); $('#pesquisa').focus(); }
    if (e.key === 'Escape') { fecharPedido(); $$('details.utilizador[open]').forEach((d) => d.removeAttribute('open')); }
  });

  const mq = matchMedia('(max-width: 959px)');
  const ajustar = () => { $('#filtrosBox').open = !mq.matches; };
  ajustar();
  mq.addEventListener?.('change', ajustar);

  if ('Notification' in window && Notification.permission === 'default') {
    document.addEventListener('click', () => Notification.requestPermission(), { once: true });
  }
}

async function iniciar() {
  $('#ano').textContent = new Date().getFullYear();
  $('#grid').innerHTML = Array.from({ length: 6 }, () => '<div class="esqueleto" aria-hidden="true"></div>').join('');
  ligarEventos();
  try {
    const [, , ints] = await Promise.all([atualizarEu(), recarregarProdutos(), api('/intervalos')]);
    state.intervalos = ints;
    $('#precoMax').max = Math.ceil(Math.max(...state.produtos.map((p) => Number(p.preco)), 1));
    sincronizarControlos();
    renderLevantamento();
    renderHero();
    renderPedido();
    tique();
    await carregarEncomendas();
    if (location.hash === '#encomendas') $('#encomendas').scrollIntoView();
  } catch (err) {
    console.error(err);
    $('#grid').innerHTML = '<p>Não foi possível carregar o menu. Recarrega a página; se continuar, avisa o bar.</p>';
  }
  ligarWebSocket('/ws/aluno', aoReceberAviso, (ligado) => {
    $('#ligacao').textContent = ligado ? 'Avisos ligados' : 'Sem ligação, a tentar de novo';
    $('#ligacao').classList.toggle('ativa', ligado);
  });
}

iniciar();
