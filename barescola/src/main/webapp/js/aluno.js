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
  destacar: null,
  verTudo: false,                                // "Ver o menu completo": mostra a lista sem escolher um tipo                                // senha que acabou de ficar pronta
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
  cafetaria: '<path d="M5 9.5h11v4A5.5 5.5 0 0 1 10.5 19h0A5.5 5.5 0 0 1 5 13.5Z"/><path d="M16 11h1.5a2.5 2.5 0 0 1 0 5h-2"/><path d="M3 21.5h15"/><path d="M8.5 3c-.9 1 .9 2 0 3.3M12.5 3c-.9 1 .9 2 0 3.3"/>',
  refrigerantes: '<path d="M7.5 6.5c0-1.1.9-2 2-2h5c1.1 0 2 .9 2 2v13c0 1.1-.9 2-2 2h-5a2 2 0 0 1-2-2Z"/><path d="M9.5 4.5V3h5v1.5"/><path d="M7.5 9h9M7.5 17h9"/><path d="M11 13h2"/>',
  sumos: '<path d="M5.5 8h13l-1.6 12.2a1.5 1.5 0 0 1-1.5 1.3H8.6a1.5 1.5 0 0 1-1.5-1.3Z"/><path d="M13 8l2.6-5.5H18"/><path d="M6.2 13h11.6"/>',
  lacteos: '<path d="M7 9 9 4.5h6L17 9v11.5a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1Z"/><path d="M7 9h10"/><path d="M9 4.5 10.6 9"/><rect x="9.8" y="13" width="4.4" height="4.5" rx=".6"/>',
  salgados: '<path d="M3.5 16a8.5 8.5 0 0 1 17 0Z"/><path d="M6.5 16c.4-1.3 1-1.9 1.8-1.9M10.8 16c.4-1.3 1-1.9 1.8-1.9M15 16c.4-1.3 1-1.9 1.8-1.9"/><path d="M5 19.5h14"/>',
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
  ['empada', 'produto'], ['galao', 'cafe'], ['meia de leite', 'cafe'], ['leite simples', 'produto'], ['frango', 'frango'], ['pao de queijo', 'pao-queijo'], ['leite', 'leite-chocolate'], ['agua', 'agua'], ['sumo', 'sumo'],
  ['cafe', 'cafe'], ['tosta', 'tosta'], ['sandes', 'sandes'], ['maca', 'maca'], ['banana', 'banana'],
  ['croissant', 'croissant'], ['rissol', 'rissol'], ['salgad', 'rissol'],
];
const POR_CATEGORIA = { bebidas: 'bebida', sumos: 'bebida', refrigerantes: 'bebida', sandes: 'sandes' };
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
/* Fotografias escolhidas para produtos concretos (nome exato → img/fotos/<ficheiro>.jpg) */
const FOTO_EXATA = {
  'bolo de arroz': 'bolo-arroz', 'croissant simples': 'croissant', 'pastel de nata': 'pastel-nata', queque: 'queque',
  'cha de limao': 'cha-limao', 'chocolate quente': 'chocolate-quente', galao: 'galao', 'meia de leite': 'meia-de-leite',
  banana: 'banana', laranja: 'laranja', pera: 'pera', 'salada de fruta': 'salada-fruta', 'agua 50 cl': 'agua-luso',
  croquete: 'croquete', 'empada de frango': 'empada', 'folhado misto': 'folhado-misto', 'pao de queijo': 'pao-queijo-2',
  'rissol de carne': 'rissol-2', 'pao com manteiga': 'pao-manteiga', 'sandes de queijo': 'sandes-queijo', 'tosta mista': 'tosta-mista',
  'ice tea de pessego 33 cl': 'ice-tea', 'refrigerante de cola 33 cl': 'cola', 'refrigerante de laranja 33 cl': 'laranja-lata',
  'agua com sabor a limao': 'agua-limao', 'agua com gas 25 cl': 'agua-gas', 'sumo de laranja natural': 'sumo-laranja',
  'nectar de pessego 20 cl': 'nectar-pessego', 'iogurte liquido de morango': 'iogurte-morango', 'iogurte natural': 'iogurte-natural',
  'leite simples': 'leite-simples', 'sandes mista': 'sandes-mista', 'sandes de fiambre': 'sandes-fiambre', cafe: 'cafe-chavena',
};
function foto(p) {
  const nome = norm(p.nome);
  if (FOTO_EXATA[nome]) return `<img src="../img/fotos/${FOTO_EXATA[nome]}.jpg?v=2" alt="" loading="lazy" width="400" height="225">`;
  const achada = PALAVRAS.find(([k]) => nome.includes(k));
  const chave = achada ? achada[1] : (POR_CATEGORIA[chaveCategoria(p.categoria)] ?? 'produto');
  const svg = `../img/produtos/${chave}.svg`;
  return FOTOS[chave]
    ? `<img src="../img/fotos/${chave}.jpg" data-alternativas="${FOTOS[chave]}|${svg}" alt="" loading="lazy" width="400" height="225">`
    : `<img src="${svg}" alt="" loading="lazy" width="400" height="225">`;
}
/* Logótipos oficiais dos métodos de pagamento (img/pagamentos/): tenta .svg, depois .png;
   se não existirem, fica o ícone desenhado por baixo. */
document.addEventListener('error', (ev) => {
  const img = ev.target;
  if (!(img instanceof HTMLImageElement) || !img.classList.contains('logo-oficial')) return;
  if (img.dataset.alt) { const alt = img.dataset.alt; delete img.dataset.alt; img.src = alt; return; }
  img.hidden = true;
  img.closest('.metodo-ic, .rede-logo')?.classList.add('sem-logo');
}, true);
/* As imagens do HTML podem carregar (ou falhar) antes deste módulo correr: confirma o estado de cada uma */
function verificarLogos() {
  $$('img.logo-oficial').forEach((img) => {
    if (!img.complete) return;
    if (img.naturalWidth > 0) img.closest('.metodo-ic, .rede-logo')?.classList.add('com-logo');
    else img.dispatchEvent(new Event('error'));
  });
}
document.addEventListener('load', (ev) => {
  const img = ev.target;
  if (img instanceof HTMLImageElement && img.classList.contains('logo-oficial')) {
    img.closest('.metodo-ic, .rede-logo')?.classList.add('com-logo');
  }
}, true);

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
    if (minuto !== ultimoMinuto && ultimoMinuto !== -1) {
      const s = segDoDia(agora);
      if (intervalos().some((i) => i.aberto && s >= seg(i.fecho))) recarregarIntervalos();   // RN3: fechou agora
    }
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
    const seguinteAberto = ivs.find((i) => i.aberto && seg(i.inicio) > seg(fase.iv.inicio));
    sub.textContent = fase.iv.aberto
      ? `Toca às ${fase.iv.inicio}. Encomenda até às ${fase.iv.fecho} e o pedido fica pronto no toque.`
      : seguinteAberto
        ? `Toca às ${fase.iv.inicio}. As encomendas para este intervalo fecharam às ${fase.iv.fecho}; podes encomendar para o ${seguinteAberto.nome.toLowerCase()} (${seguinteAberto.inicio}).`
        : `Toca às ${fase.iv.inicio}. As encomendas fecharam às ${fase.iv.fecho} (15 minutos antes do toque) e hoje já não há mais intervalos para encomendar.`;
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
  const el = $('#destaque');
  if (!el) return;                       // a sugestão do dia saiu do hero
  const lista = state.produtos.filter((p) => disponivel(p) > 0);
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

/* ---------- Tipos de produto (cartões a seguir ao hero) ---------- */
const TIPOS = {
  cafetaria: 'Café, galão e outras bebidas quentes.',
  refrigerantes: 'Latas frescas, ice tea e água com gás.',
  sumos: 'Água, sumo natural e néctares.',
  lacteos: 'Leite, leite com chocolate e iogurtes.',
  sandes: 'Sandes feitas no dia e tostas quentes.',
  salgados: 'Rissóis, croquetes, empadas e folhados.',
  bolos: 'Croissants, pastéis de nata e queques.',
  fruta: 'Fruta da época e salada de fruta.',
};
const ORDEM_TIPOS = Object.keys(TIPOS);

function renderTipos() {
  const el = $('#tiposGrelha');
  if (!el) return;
  const pos = (c) => { const i = ORDEM_TIPOS.indexOf(chaveCategoria(c)); return i < 0 ? 99 : i; };
  const cats = [...state.categorias].sort((a, b) => pos(a) - pos(b) || a.localeCompare(b, 'pt'));
  el.innerHTML = cats.map((c) => {
    const k = chaveCategoria(c);
    const lista = state.produtos.filter((p) => p.categoria === c);
    const ha = lista.filter((p) => disponivel(p) > 0);
    const desde = ha.length ? Math.min(...ha.map((p) => Number(p.preco))) : null;
    const quantos = ha.length === lista.length
      ? `${lista.length} ${lista.length === 1 ? 'produto' : 'produtos'}`
      : `${ha.length} de ${lista.length} disponíveis`;
    return `
    <button type="button" class="tipo tipo-${TIPOS[k] ? k : 'outros'}" data-cat="${esc(c)}" aria-pressed="${state.filtros.categoria === c}">
      <span class="tipo-img">
        ${TIPOS[k] ? `<img src="../img/tipos/${k}.jpg?v=2" alt="" width="800" height="500" loading="lazy">` : `<span class="tipo-ic">${icone(c)}</span>`}
        ${desde != null ? `<span class="tipo-preco">desde <strong>${euros(desde)}</strong></span>` : '<span class="tipo-preco esgotado">Esgotado</span>'}
      </span>
      <span class="tipo-texto">
        <strong class="tipo-nome">${esc(c)}</strong>
        <span class="tipo-desc">${esc(TIPOS[k] || 'Outros produtos do bar.')}</span>
        <span class="tipo-qtd">${ha.length ? quantos : 'Esgotado por agora'}</span>
      </span>
    </button>`;
  }).join('');
}

function renderCategorias() {
  const conta = (c) => state.produtos.filter((p) => !c || p.categoria === c).length;
  const todas = [{ id: '', nome: 'Tudo' }, ...state.categorias.map((c) => ({ id: c, nome: c }))];
  $('#catLista').innerHTML = todas.map((c) => `
    <button type="button" class="cat-btn" data-cat="${esc(c.id)}" aria-pressed="${state.filtros.categoria === c.id}">
      ${icone(c.id)}<span>${esc(c.nome)}</span><span class="n">${conta(c.id)}</span>
    </button>`).join('');
  if ($('#catChips')) $('#catChips').innerHTML = todas.map((c) => `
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

/* A lista de produtos só aparece depois de escolher um tipo, pesquisar, filtrar ou pedir o menu completo. */
const mostrarLista = () => Boolean(state.filtros.categoria || state.filtros.texto.trim() || state.verTudo || nFiltrosAtivos());
const nFiltrosAtivos = () => { const f = state.filtros; return (f.soDisponiveis ? 1 : 0) + (f.soFavoritos ? 1 : 0) + (f.precoMax != null ? 1 : 0); };

function cartao(p) {
  const s = disponivel(p);
  const q = noCarrinho(p.id);
  const fav = state.favoritos.has(p.id);
  const termo = state.filtros.texto.trim();
  const realNome = ['todos', 'nome'].includes(state.filtros.campo) ? termo : '';
  const realCat = ['todos', 'categoria'].includes(state.filtros.campo) ? termo : '';
  const limite = Math.min(s, MAX_POR_PRODUTO);
  const k = chaveCategoria(p.categoria);
  const MAIS = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>';
  const VISTO = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>';
  let acao = '';
  if (s && q >= limite) {
    acao = `<button class="prod-add cheio" disabled aria-label="Já tens o máximo de ${esc(p.nome)} no pedido">${VISTO}<span class="prod-n">${q}</span></button>`;
  } else if (s) {
    acao = `<button class="prod-add${q ? ' tem' : ''}" data-add="${p.id}" aria-label="Adicionar ${esc(p.nome)} ao pedido${q ? ` (já tens ${q})` : ''}">${MAIS}${q ? `<span class="prod-n">${q}</span>` : ''}</button>`;
  }
  const selo = !s ? '<span class="bil-selo bil-selo-esgotado">Esgotado</span>'
    : s <= 3 ? `<span class="bil-selo">${s === 1 ? 'Só resta 1' : `Restam ${s}`}</span>` : '';
  const disp = !s ? ['nao', 'Sem stock hoje'] : s <= 3 ? ['pouco', 'Últimas unidades'] : ['', `${s} disponíveis`];
  return `
    <article class="bilhete prod tipo-${TIPOS[k] ? k : 'outros'} ${s ? '' : 'esgotado'}">
      <div class="bil-media">
        <button type="button" class="bil-foto" data-open="${p.id}" tabindex="-1" aria-hidden="true">${foto(p)}</button>
        ${selo}
        <button class="fav" data-fav="${p.id}" aria-pressed="${fav}" aria-label="${fav ? 'Tirar dos' : 'Pôr nos'} favoritos: ${esc(p.nome)}">${CORACAO}</button>
        ${acao}
      </div>
      <div class="prod-texto">
        <p class="bil-cat">${realcar(p.categoria, realCat)}</p>
        <div class="prod-titulo">
          <h3 class="bil-nome"><button data-open="${p.id}">${realcar(p.nome, realNome)}</button></h3>
          <span class="preco">${euros(p.preco)}</span>
        </div>
        <p class="bil-disp ${disp[0]}">${disp[1]}</p>
      </div>
    </article>`;
}

function renderGrid() {
  const lista = produtosFiltrados();
  $('#menu').hidden = !mostrarLista();
  document.body.classList.toggle('vista-lista', mostrarLista());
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
  const k = chaveCategoria(p.categoria);
  let botao;
  if (!s) botao = '<button class="btn btn-azul" disabled>Esgotado</button>';
  else if (!livre) botao = '<button class="btn btn-azul" disabled>Já tens o máximo no pedido</button>';
  else botao = `<button class="btn btn-azul" id="detAdd" data-id="${p.id}">Adicionar ${state.detalheQtd > 1 ? `${state.detalheQtd} ` : ''}por ${euros(p.preco * state.detalheQtd)}</button>`;
  const selo = !s ? '<span class="det2-selo esgotado">Esgotado</span>'
    : s <= 3 ? `<span class="det2-selo">${s === 1 ? 'Só resta 1' : `Restam ${s}`}</span>` : '';
  const ic = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
  const fotoFundo = foto(p).replace('<img ', '<img class="det2-fundo" aria-hidden="true" ');

  $('#detalheConteudo').innerHTML = `
    <div class="det2 tipo-${TIPOS[k] ? k : 'outros'}">
      <div class="det2-foto">
        ${fotoFundo}
        <div class="det2-moldura">${foto(p)}</div>
        <div class="det2-selos">
          <span class="det2-cat">${icone(p.categoria)}${esc(p.categoria)}</span>
          ${selo}
        </div>
      </div>
      <div class="det2-corpo">
        <h2 id="detNome">${esc(p.nome)}</h2>
        <p class="det2-preco"><span>${euros(p.preco)}</span><small>por unidade</small></p>
        <ul class="det2-info">
          <li>
            <span class="det2-ic">${ic('<path d="M3.5 7.5 12 3l8.5 4.5v9L12 21l-8.5-4.5Z"/><path d="M3.5 7.5 12 12l8.5-4.5M12 12v9"/>')}</span>
            <span><strong>${s ? `${s} em stock` : 'Sem stock hoje'}</strong><small>Máximo ${MAX_POR_PRODUTO} por encomenda</small></span>
          </li>
          <li>
            <span class="det2-ic">${ic('<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>')}</span>
            <span><strong>Levantas no intervalo</strong><small>Escolhes qual no teu pedido; fica pronto no toque</small></span>
          </li>
          <li>
            <span class="det2-ic">${ic('<rect x="3" y="6" width="18" height="13" rx="2.5"/><path d="M3 10.5h18M7 15h4"/>')}</span>
            <span><strong>Pagas como preferires</strong><small>Cartão de estudante, MB WAY, PayPal ou cartão bancário</small></span>
          </li>
        </ul>
        <div class="det2-compra">
          <div class="passo" role="group" aria-label="Quantidade">
            <button type="button" data-passo="-1" aria-label="Menos um" ${state.detalheQtd <= 1 ? 'disabled' : ''}>−</button>
            <output id="detQtd">${state.detalheQtd}</output>
            <button type="button" data-passo="1" aria-label="Mais um" ${state.detalheQtd >= livre ? 'disabled' : ''}>+</button>
          </div>
          ${botao}
          <button class="fav" data-fav="${p.id}" aria-pressed="${fav}" aria-label="${fav ? 'Tirar dos' : 'Pôr nos'} favoritos">${CORACAO}</button>
        </div>
        ${parecidos.length ? `
        <div class="det2-mais">
          <h3>Também em ${esc(p.categoria.toLowerCase())}</h3>
          <div class="det2-lista">${parecidos.map((r) => `
            <button class="det2-item" data-ir="${r.id}">
              <span class="det2-mini">${foto(r)}</span>
              <span class="det2-nome">${esc(r.nome)}</span>
              <strong>${euros(r.preco)}</strong>
            </button>`).join('')}
          </div>
        </div>` : ''}
      </div>
      <button class="det2-fechar" data-fechar aria-label="Fechar">${FECHAR}</button>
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
  $('#cartBtn').setAttribute('aria-label', `Abrir o pedido, ${n} ${n === 1 ? 'artigo' : 'artigos'}`);
  $('#cartBtn').title = n ? `O teu pedido: ${n} ${n === 1 ? 'artigo' : 'artigos'}` : 'O teu pedido';
}

/* ---------- Pagamento: método escolhido e passos da gaveta ---------- */
const METODOS = {
  SALDO: { nome: 'Cartão de estudante', curto: 'o cartão de estudante' },
  MBWAY: { nome: 'MB WAY', curto: 'MB WAY' },
  PAYPAL: { nome: 'PayPal', curto: 'PayPal' },
  CARTAO: { nome: 'Cartão bancário', curto: 'cartão' },
};
const pag = { passo: 'pedido', metodo: store.get('metodo', 'SALDO') };
if (!METODOS[pag.metodo]) pag.metodo = 'SALDO';

const soDigitos = (s) => String(s ?? '').replace(/\D/g, '');
/* Algoritmo de Luhn: valida o número do cartão sem o enviar a lado nenhum */
function luhnValido(numero) {
  const d = soDigitos(numero);
  if (d.length < 13 || d.length > 19) return false;
  let soma = 0;
  for (let i = 0; i < d.length; i++) {
    let n = Number(d[d.length - 1 - i]);
    if (i % 2) { n *= 2; if (n > 9) n -= 9; }
    soma += n;
  }
  return soma % 10 === 0;
}
const redeCartao = (numero) => {
  const d = soDigitos(numero);
  if (/^4/.test(d)) return 'Visa';
  if (/^(5[1-5]|2[2-7])/.test(d)) return 'Mastercard';
  if (/^3[47]/.test(d)) return 'American Express';
  return '';
};

function irParaPasso(passo) {
  if (passo === 'pagamento' && ($('#continuar').disabled)) return;
  pag.passo = passo;
  renderPedido();
  const alvo = passo === 'pagamento' ? $(`input[name="metodo"][value="${pag.metodo}"]`) : $('#continuar');
  alvo?.focus({ preventScroll: true });
}

function escolherMetodo(metodo) {
  pag.metodo = metodo;
  store.set('metodo', metodo);
  desenharDetalheMetodo();
  renderPedido();
}

/* Campos de cada método (os dados ficam só no browser e são apagados depois de pagar) */
function desenharDetalheMetodo() {
  const el = $('#metodoDetalhe');
  const m = pag.metodo;
  el.dataset.metodo = m;
  if (m === 'SALDO') {
    el.innerHTML = `
      <dl class="contas">
        <div><dt>Saldo do cartão</dt><dd id="saldoAtual">${euros(state.saldo)}</dd></div>
        <div><dt>Fica com</dt><dd id="saldoApos">${euros(state.saldo - totalPedido())}</dd></div>
      </dl>`;
  } else if (m === 'MBWAY') {
    el.innerHTML = `
      <label class="campo">
        <span>Número de telemóvel associado ao MB WAY</span>
        <span class="campo-prefixo"><b>+351</b><input id="mbwayTel" type="tel" inputmode="numeric" autocomplete="tel-national" placeholder="912 345 678" maxlength="11"></span>
      </label>
      <p class="metodo-ajuda">Vais receber um pedido de pagamento na app MB WAY. Tens 4 minutos para o aceitar.</p>`;
  } else if (m === 'PAYPAL') {
    el.innerHTML = `
      <label class="campo">
        <span>Email da conta PayPal</span>
        <input id="paypalEmail" type="email" autocomplete="email" placeholder="nome@exemplo.pt">
      </label>
      <p class="metodo-ajuda">Abre-se a janela do PayPal para confirmares o pagamento com a tua palavra-passe.</p>`;
  } else {
    el.innerHTML = `
      <label class="campo">
        <span>Nome no cartão</span>
        <input id="cartaoNome" type="text" autocomplete="cc-name" placeholder="Como aparece no cartão">
      </label>
      <label class="campo">
        <span>Número do cartão <em class="rede" id="cartaoRede"></em></span>
        <input id="cartaoNumero" type="text" inputmode="numeric" autocomplete="cc-number" placeholder="0000 0000 0000 0000" maxlength="23">
      </label>
      <div class="campos-lado">
        <label class="campo">
          <span>Validade</span>
          <input id="cartaoValidade" type="text" inputmode="numeric" autocomplete="cc-exp" placeholder="MM/AA" maxlength="5">
        </label>
        <label class="campo">
          <span>CVV</span>
          <input id="cartaoCvv" type="password" inputmode="numeric" autocomplete="cc-csc" placeholder="123" maxlength="4">
        </label>
      </div>`;
  }
}

/* Formata enquanto se escreve: 912 345 678 · 4242 4242 4242 4242 · 12/27 */
function formatarCampoPagamento(ev) {
  const el = ev.target;
  if (el.id === 'mbwayTel') {
    const d = soDigitos(el.value).slice(0, 9);
    el.value = d.replace(/(\d{3})(?=\d)/g, '$1 ').trim();
  } else if (el.id === 'cartaoNumero') {
    const d = soDigitos(el.value).slice(0, 19);
    el.value = d.replace(/(\d{4})(?=\d)/g, '$1 ').trim();
    const rede = redeCartao(d);
    const ficheiro = { Visa: 'visa', Mastercard: 'mastercard' }[rede];
    const comLogo = ficheiro && document.querySelector(`.rede-logo.com-logo img[src*="${ficheiro}"]`);
    $('#cartaoRede').innerHTML = comLogo ? `<img src="${comLogo.getAttribute('src')}" alt="${rede}">` : esc(rede);
  } else if (el.id === 'cartaoValidade') {
    const d = soDigitos(el.value).slice(0, 4);
    el.value = d.length > 2 ? `${d.slice(0, 2)}/${d.slice(2)}` : d;
  } else if (el.id === 'cartaoCvv') {
    el.value = soDigitos(el.value).slice(0, 4);
  }
  $('#pagErro').hidden = true;
  el.removeAttribute('aria-invalid');
}

/* Valida os campos do método escolhido; devolve a mensagem de erro ou '' */
function validarMetodo() {
  const marcar = (id) => { const c = $('#' + id); c?.setAttribute('aria-invalid', 'true'); c?.focus(); };
  if (pag.metodo === 'SALDO') {
    return state.saldo < totalPedido() ? `Faltam ${euros(totalPedido() - state.saldo)} no cartão de estudante. Escolhe outro método ou tira alguns produtos.` : '';
  }
  if (pag.metodo === 'MBWAY') {
    const d = soDigitos($('#mbwayTel').value);
    if (!/^9[1236]\d{7}$/.test(d)) { marcar('mbwayTel'); return 'Escreve um número de telemóvel português com 9 algarismos (começa por 91, 92, 93 ou 96).'; }
    return '';
  }
  if (pag.metodo === 'PAYPAL') {
    const email = $('#paypalEmail').value.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) { marcar('paypalEmail'); return 'Escreve o email da tua conta PayPal.'; }
    return '';
  }
  if ($('#cartaoNome').value.trim().length < 3) { marcar('cartaoNome'); return 'Escreve o nome como aparece no cartão.'; }
  if (!luhnValido($('#cartaoNumero').value)) { marcar('cartaoNumero'); return 'O número do cartão não é válido. Confirma os algarismos.'; }
  const [mm, aa] = $('#cartaoValidade').value.split('/').map(Number);
  const agora = new Date();
  const fimValidade = new Date(2000 + (aa || 0), mm || 0, 1);   // primeiro dia do mês seguinte
  if (!mm || mm > 12 || !aa || fimValidade <= agora) { marcar('cartaoValidade'); return 'A validade não é válida ou o cartão já expirou (formato MM/AA).'; }
  if (!/^\d{3,4}$/.test($('#cartaoCvv').value)) { marcar('cartaoCvv'); return 'O CVV são os 3 algarismos no verso do cartão.'; }
  return '';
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
        <p>Adiciona produtos a partir do menu e escolhe aqui como queres pagar.</p>
        <a href="#menu" class="btn btn-azul" data-fechar-pedido>Ir para o menu</a>
      </div>`;
    pe.hidden = true;
    pag.passo = 'pedido';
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
          <button type="button" data-qtd="-1" data-id="${p.id}" aria-label="${q === 1 ? 'Remover' : 'Menos um'}" ${pag.passo === 'pagamento' ? 'disabled' : ''}>−</button>
          <output>${q}</output>
          <button type="button" data-qtd="1" data-id="${p.id}" aria-label="Mais um" ${pag.passo === 'pagamento' || q >= Math.min(disponivel(p), MAX_POR_PRODUTO) ? 'disabled' : ''}>+</button>
        </div>
      </div>
    </div>`).join('');

  const total = totalPedido();
  const semIntervalo = !$('#levantamento').value;
  $('#total').textContent = euros(total);
  $('#totalPagar').textContent = euros(total);

  // Passo 1
  const erro = $('#cartErro');
  erro.hidden = !semIntervalo;
  if (semIntervalo) {
    const ultimo = intervalos().at(-1);
    erro.textContent = ultimo
      ? `As encomendas de hoje fecharam às ${ultimo.fecho} (15 minutos antes do ${ultimo.nome.toLowerCase()}). Amanhã já podes encomendar.`
      : 'Hoje já não há intervalos abertos para encomendar.';
  }
  $('#continuar').disabled = semIntervalo;

  // Passos visíveis
  const noPagamento = pag.passo === 'pagamento';
  $('#passoPedido').hidden = noPagamento;
  $('#passoPagamento').hidden = !noPagamento;
  if (noPagamento) { $('#pp1').removeAttribute('aria-current'); $('#pp2').setAttribute('aria-current', 'step'); }
  else { $('#pp2').removeAttribute('aria-current'); $('#pp1').setAttribute('aria-current', 'step'); }
  $('#pp1').classList.toggle('feito', noPagamento);

  // Passo 2
  $$('input[name="metodo"]').forEach((r) => { r.checked = r.value === pag.metodo; });
  $('#metodoSaldoInfo').textContent = `Saldo: ${euros(state.saldo)}${state.saldo < total ? ' (não chega)' : ''}`;
  if ($('#metodoDetalhe').dataset.metodo !== pag.metodo) desenharDetalheMetodo();
  if (pag.metodo === 'SALDO') {
    const apos = $('#saldoApos');
    if (apos) {
      $('#saldoAtual').textContent = euros(state.saldo);
      apos.textContent = euros(state.saldo - total);
      apos.classList.toggle('negativo', state.saldo < total);
    }
  }
  $('#notaSeguro').textContent = pag.metodo === 'SALDO'
    ? 'O valor sai logo do saldo do teu cartão de estudante.'
    : 'Pagamento de demonstração: não é cobrado nenhum valor e os dados não saem do teu browser.';
  const btn = $('#confirmar');
  if (btn.dataset.aPagar !== 'sim') {
    btn.disabled = semIntervalo;
    btn.textContent = `Pagar ${euros(total)} com ${METODOS[pag.metodo].curto}`;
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
  recarregarIntervalos();
  renderLevantamento();
  pag.passo = 'pedido';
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

/* Ecrã de espera enquanto o "banco" confirma (MB WAY, PayPal, cartão – simulado) */
function esperarConfirmacao(metodo, total) {
  const textos = {
    MBWAY: { titulo: 'Confirma no telemóvel', txt: `Abre a app MB WAY e aceita o pagamento de ${euros(total)} para BarEscola.` },
    PAYPAL: { titulo: 'A ligar ao PayPal', txt: `A confirmar o pagamento de ${euros(total)} na tua conta PayPal.` },
    CARTAO: { titulo: 'A confirmar com o banco', txt: `Verificação de segurança 3-D Secure para ${euros(total)}.` },
  }[metodo];
  const duracao = metodo === 'MBWAY' ? 4000 : 2400;
  $('#cartFoot').hidden = true;
  $('#cartItems').innerHTML = `
    <div class="a-confirmar" role="status" aria-live="polite">
      <span class="anel" style="--dur:${duracao}ms" aria-hidden="true"></span>
      <h3>${textos.titulo}</h3>
      <p>${textos.txt}</p>
      <small>Pagamento de demonstração: não é cobrado nenhum valor.</small>
    </div>`;
  return new Promise((r) => setTimeout(r, duracao));
}

async function pagar() {
  const total = totalPedido();
  const intervaloId = Number($('#levantamento').value);
  if (!total || !intervaloId) return;
  const problema = validarMetodo();
  const erro = $('#pagErro');
  erro.hidden = !problema;
  erro.textContent = problema;
  if (problema) return;

  const metodo = pag.metodo;
  const btn = $('#confirmar');
  btn.dataset.aPagar = 'sim';
  btn.disabled = true;
  btn.textContent = 'A pagar…';
  const linhas = Object.entries(state.carrinho).map(([id, q]) => ({ produtoId: Number(id), quantidade: q }));
  try {
    if (metodo !== 'SALDO') await esperarConfirmacao(metodo, total);
    // Só se envia o método: os dados do cartão, do telemóvel ou do PayPal nunca vão para o servidor
    const { encomenda: enc, saldoRestante } = await api('/encomendas', {
      method: 'POST', body: { intervaloId, linhas, metodoPagamento: metodo },
    });
    state.saldo = Number(saldoRestante);
    atualizarSaldo(state.saldo);
    state.carrinho = {};
    guardar();
    $('#metodoDetalhe').dataset.metodo = '';          // apaga os campos preenchidos
    pag.passo = 'pedido';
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
            <div class="senha-pe"><span>Pago com ${esc(METODOS[metodo].nome)}</span><strong>${euros(enc.total)}</strong></div>
          </div>
        </div>
        <p>Diz o número ${enc.id} ao balcão.${metodo === 'SALDO' ? ` No cartão de estudante ficaram ${euros(state.saldo)}.` : ''}</p>
        <a href="senhas.html" class="btn btn-azul">Ver as minhas senhas</a>
      </div>`;
    renderContador();
    aviso(`Pago com ${METODOS[metodo].nome}. A tua senha é a ${enc.id}.`);
    await Promise.all([recarregarProdutos(), carregarEncomendas()]);
  } catch (e) {
    mostrarErro(e);
    if (e.codigo === 'ENCOMENDAS_FECHADAS') { await recarregarIntervalos(); pag.passo = 'pedido'; }
    else pag.passo = 'pagamento';
    $('#cartFoot').hidden = false;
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

/* Bolha no ícone das senhas: quantas estão por levantar (amarela quando há uma pronta). */
function renderSenhasTopo() {
  const ativas = state.encomendas.filter((e) => ['PAGA', 'EM_PREPARACAO', 'PRONTA'].includes(e.estado));
  const prontas = ativas.filter((e) => e.estado === 'PRONTA').length;
  const bolha = $('#senhasCount'), btn = $('#senhasBtn');
  bolha.textContent = ativas.length;
  bolha.hidden = !ativas.length;
  bolha.classList.toggle('alerta', prontas > 0);
  const txt = !ativas.length ? 'As minhas senhas'
    : prontas ? `As minhas senhas: ${prontas} ${prontas === 1 ? 'pronta' : 'prontas'} para levantar`
      : `As minhas senhas: ${ativas.length} por levantar`;
  btn.setAttribute('aria-label', txt);
  btn.title = txt;
}

function renderEncomendas() {
  renderSenhasTopo();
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
  const pos = (c) => { const i = ORDEM_TIPOS.indexOf(chaveCategoria(c)); return i < 0 ? 99 : i; };
  state.categorias = [...new Set(state.produtos.map((p) => p.categoria))].sort((a, b) => pos(a) - pos(b) || a.localeCompare(b, 'pt'));
  for (const id of Object.keys(state.carrinho)) {
    const p = produto(id);
    if (!p || !disponivel(p)) delete state.carrinho[id];
    else if (state.carrinho[id] > disponivel(p)) state.carrinho[id] = disponivel(p);
  }
  guardar();
  renderCategorias();
  renderTipos();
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
  if ($('#pesquisa')) { $('#pesquisa').value = f.texto; $('#campoPesquisa').value = f.campo; $('#ordem').value = f.ordem; }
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

/* ---------- Vista da lista: os produtos de um tipo abrem numa vista própria ---------- */
function entrarLista() {
  if (!history.state?.lista) history.pushState({ lista: true }, '', '#menu');
  window.scrollTo({ top: 0, behavior: 'instant' });
  $('#menuTitulo').focus?.({ preventScroll: true });
}
function sairLista() {
  state.verTudo = false;
  limparFiltros();
  if (location.hash === '#menu') history.replaceState(null, '', '#tipos');
  $('#tipos').scrollIntoView({ block: 'start', behavior: 'instant' });
}

/* ---------- Painel de categorias e filtros (botão de menu) ---------- */
function abrirPainel() {
  const p = $('#painelMenu');
  p.classList.add('aberto');
  p.setAttribute('aria-hidden', 'false');
  $('#painelVeu').hidden = false;
  $('#menuBtn').setAttribute('aria-expanded', 'true');
  document.body.classList.add('sem-scroll');
  setTimeout(() => p.focus(), 60);
}
function fecharPainel() {
  const p = $('#painelMenu');
  if (!p.classList.contains('aberto')) return;
  p.classList.remove('aberto');
  p.setAttribute('aria-hidden', 'true');
  $('#painelVeu').hidden = true;
  $('#menuBtn').setAttribute('aria-expanded', 'false');
  document.body.classList.remove('sem-scroll');
  $('#menuBtn').focus();
}

function ligarEventos() {
  $('.procura')?.addEventListener('submit', (e) => e.preventDefault());
  $('#menuBtn').addEventListener('click', abrirPainel);
  $('#painelFechar').addEventListener('click', fecharPainel);
  $('#painelVeu').addEventListener('click', fecharPainel);
  $('#verTudo').addEventListener('click', () => {
    state.verTudo = true; state.filtros.categoria = ''; renderGrid();
    entrarLista();
  });
  $('#voltarTipos').addEventListener('click', () => {
    if (history.state?.lista) history.back();       // o popstate trata do resto
    else sairLista();
  });
  window.addEventListener('popstate', () => {
    if (!history.state?.lista && document.body.classList.contains('vista-lista')) sairLista();
  });
  $('#pesquisa')?.addEventListener('input', debounce((e) => { state.filtros.texto = e.target.value; renderGrid(); }));
  $('#campoPesquisa')?.addEventListener('change', (e) => { state.filtros.campo = e.target.value; renderGrid(); });
  $('#ordem')?.addEventListener('change', (e) => { state.filtros.ordem = e.target.value; renderGrid(); });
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
      if (!cat.dataset.cat) state.verTudo = true;
      renderGrid();
      if (cat.classList.contains('chip')) cat.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' });
      if (cat.classList.contains('tipo')) entrarLista();
      if (cat.closest('#painelMenu')) { fecharPainel(); entrarLista(); }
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
  $('#continuar').addEventListener('click', () => irParaPasso('pagamento'));
  $('#voltarPedido').addEventListener('click', () => irParaPasso('pedido'));
  $$('input[name="metodo"]').forEach((r) => r.addEventListener('change', () => escolherMetodo(r.value)));
  $('#metodoDetalhe').addEventListener('input', formatarCampoPagamento);
  $('#confirmar').addEventListener('click', pagar);
  $('#esvaziar').addEventListener('click', () => { state.carrinho = {}; guardar(); renderPedido(); renderGrid(); aviso('Pedido esvaziado'); });

  document.addEventListener('keydown', (e) => {
    if (e.key === '/' && !/input|textarea|select/i.test(document.activeElement.tagName)) { e.preventDefault(); $('#pesquisa')?.focus(); }
    if (e.key === 'Escape') { fecharPainel(); fecharPedido(); $$('details.utilizador[open]').forEach((d) => d.removeAttribute('open')); }
  });

  const mq = matchMedia('(max-width: 959px)');
  const ajustar = () => { $('#filtrosBox').open = true; };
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
  verificarLogos();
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
    if (location.hash === '#pedido') { history.replaceState(null, '', location.pathname); abrirPedido(); }
  } catch (err) {
    console.error(err);
    $('#grid').innerHTML = '<p>Não foi possível carregar o menu. Recarrega a página; se continuar, avisa o bar.</p>';
  }
  ligarWebSocket('/ws/aluno', aoReceberAviso);
}

iniciar();
