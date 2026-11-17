// Subcabeçalho de navegação: aparece ao passar o rato no cabeçalho (CSS) e também
// com o botão ao lado do logótipo (teclado, ecrãs táteis). Fecha com Esc ou clique fora.
'use strict';
(() => {
  const topo = document.querySelector('.topo');
  const botao = document.querySelector('.abrir-navegacao');
  const sub = document.getElementById('subtopo');
  if (!topo || !botao || !sub) return;

  const definir = (aberto) => {
    topo.classList.toggle('navegacao-aberta', aberto);
    botao.setAttribute('aria-expanded', String(aberto));
  };

  botao.addEventListener('click', (ev) => {
    ev.stopPropagation();
    definir(!topo.classList.contains('navegacao-aberta'));
  });
  document.addEventListener('click', (ev) => {
    if (!topo.contains(ev.target)) definir(false);
  });
  document.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape' && topo.classList.contains('navegacao-aberta')) {
      definir(false);
      botao.focus();
    }
  });
  // Rato: indica o estado também aos leitores de ecrã
  topo.addEventListener('mouseenter', () => botao.setAttribute('aria-expanded', 'true'));
  topo.addEventListener('mouseleave', () => {
    if (!topo.classList.contains('navegacao-aberta')) botao.setAttribute('aria-expanded', 'false');
  });
})();
