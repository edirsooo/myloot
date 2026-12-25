// lap-dados.js · barra de composição do Financeiro (usa lap-base.js; visual em lap-escuro.css).

function lapComposicao(alvo, partes, config = {}) {
  if (!alvo) return;
  const { estilo = 'normal', mostrarParte = false, rotulo = '', formato = lapNumero } = config;
  const positivas = partes.filter((parte) => Number(parte.valor) > 0);
  let soma = 0;
  for (const parte of positivas) soma += Number(parte.valor);

  alvo.className = estilo === 'normal' ? 'lap-composicao' : `lap-composicao lap-composicao--${estilo}`;
  alvo.setAttribute('role', 'img');
  const descricao = positivas.map((parte) => `${parte.nome} ${formato(parte.valor)}`).join(', ');
  alvo.setAttribute('aria-label', rotulo ? `${rotulo}: ${descricao}` : descricao);

  const pedacos = positivas.map((parte) => {
    const valor = Number(parte.valor);
    const porcento = soma ? Math.round((valor / soma) * 100) : 0;
    const texto = estilo === 'bloco' && mostrarParte && porcento >= 6 ? `${porcento}%` : '';
    const dica = lapEsc(`${parte.nome}: ${formato(parte.valor)}`);
    return `<span style="--lap-cor: ${parte.cor}; --lap-peso: ${valor}" title="${dica}">${texto}</span>`;
  });
  alvo.innerHTML = pedacos.join('');
}
