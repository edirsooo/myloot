/* lap-dados.js · as peças quietas de dado (precisa do lap-base.js; estilo em lap-escuro.css). */

function lapComposicao(el, partes, { estilo = 'normal', mostrarParte = false, rotulo = '', formato = lapNumero } = {}) {
  if (!el) return;
  const validas = partes.filter((p) => Number(p.valor) > 0);
  const total = validas.reduce((a, p) => a + Number(p.valor), 0);
  el.className = 'lap-composicao' + (estilo !== 'normal' ? ` lap-composicao--${estilo}` : '');
  el.setAttribute('role', 'img');
  el.setAttribute('aria-label', `${rotulo ? `${rotulo}: ` : ''}${validas.map((p) => `${p.nome} ${formato(p.valor)}`).join(', ')}`);
  el.innerHTML = validas.map((p) => {
    const parte = total ? Math.round((Number(p.valor) / total) * 100) : 0;
    return `<span style="--lap-cor: ${p.cor}; --lap-peso: ${Number(p.valor)}" title="${lapEsc(`${p.nome}: ${formato(p.valor)}`)}">${estilo === 'bloco' && mostrarParte && parte >= 6 ? `${parte}%` : ''}</span>`;
  }).join('');
}
