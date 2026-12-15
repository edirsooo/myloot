/* lap-grafico.js · gráfico limpo estilo Mercury/Apple para fluxo financeiro (precisa do lap-base.js). */

function lapGraficoFluxo(L, {
  rotulos = [],
  series = [],
  formato = lapCompacto,
  destaque = -1,
  altura = L < 520 ? 204 : 232,
  descricao = '',
}) {
  const n = rotulos.length;
  if (n < 1 || !Array.isArray(series) || !series.length || series.some((s) => s.valores.length !== n)) return '';
  const padrao = lapUid('fluxo-saidas');
  const leitura = [];

  const maxPonto = Math.max(0, ...series.flatMap((s) => s.valores.map((v) => Math.max(0, Number(v) || 0))));
  const { teto, marcas } = lapEscala(maxPonto || 100, L < 520 ? 3 : 4);
  const topo = 22;
  const baixo = 28;
  const margemEsq = Math.max(36, Math.max(...marcas.map((v) => formato(v).length)) * 7 + 12);
  const margemDir = 8;
  const yb = altura - baixo;
  const P = Math.max(40, yb - topo);
  const largUtil = Math.max(80, L - margemEsq - margemDir);
  const slotW = largUtil / n;
  const barCount = series.length;
  const barGap = barCount > 1 ? 4 : 0;
  const groupMaxW = Math.min(44, Math.max(18, slotW * 0.62));
  const barW = Math.max(6, Math.min(18, (groupMaxW - barGap * (barCount - 1)) / barCount));
  const groupW = barW * barCount + barGap * (barCount - 1);

  const iD = destaque >= 0 && destaque < n ? destaque : n - 1;
  const y = (v) => yb - (Math.max(0, Number(v) || 0) / teto) * P;

  let grade = '';
  marcas.forEach((v) => {
    const yy = lapR1(y(v)) + 0.5;
    if (v > 0) {
      grade += `<line class="fin-gx-grade" x1="${margemEsq}" x2="${L - margemDir}" y1="${yy}" y2="${yy}"/>`;
    }
    grade += `<text class="fin-gx-eixo" x="${margemEsq - 8}" y="${yy + 3.5}" text-anchor="end">${lapEsc(formato(v))}</text>`;
  });
  grade += `<line class="fin-gx-base" x1="${margemEsq}" x2="${L - margemDir}" y1="${yb + 0.5}" y2="${yb + 0.5}"/>`;

  let grupos = '';
  rotulos.forEach((r, i) => {
    const slotX = margemEsq + i * slotW;
    const gx = slotX + (slotW - groupW) / 2;
    const cx = slotX + slotW / 2;
    const ativo = i === iD;
    const resumo = series.map((s) => `${s.nome ? s.nome + ' ' : ''}${lapReais(s.valores[i] || 0, 2)}`).join(' · ');
    leitura.push(`${r}, ${resumo}`);

    const barras = series.map((s, k) => {
      const val = Math.max(0, Number(s.valores[i]) || 0);
      const bx = lapR1(gx + k * (barW + barGap));
      const hRaw = (val / teto) * P;
      const h = val > 0 ? Math.max(4, lapR1(hRaw)) : 2;
      const by = yb - h;
      const rx = Math.min(4, barW / 2);
      const cls = val > 0 ? 'fin-gx-bar' : 'fin-gx-bar fin-gx-bar--zero';
      const forma = `x="${bx}" y="${by}" width="${lapR1(barW)}" height="${h}" rx="${rx}"`;
      const textura = k === 1 && val > 0 ? `<rect ${forma} fill="url(#${padrao})" pointer-events="none"/>` : '';
      return `<rect class="${cls}" ${forma} style="--fin-bar-cor:${s.cor}"/>${textura}`;
    }).join('');

    grupos += `<g class="fin-gx-col${ativo ? ' on' : ''}">
      <title>${lapEsc(`${r} — ${resumo}`)}</title>
      <rect class="fin-gx-hoverbg" x="${lapR1(slotX + 3)}" y="${topo - 6}" width="${lapR1(Math.max(12, slotW - 6))}" height="${yb - topo + 6}" rx="6"/>
      ${barras}
      <text class="fin-gx-dia" x="${lapR1(cx)}" y="${altura - 8}" text-anchor="middle">${lapEsc(r)}</text>
      <rect class="fin-gx-alvo" x="${lapR1(slotX)}" y="0" width="${lapR1(slotW)}" height="${altura}"/>
    </g>`;
  });

  return `<svg class="fin-gx" viewBox="0 0 ${L} ${altura}" width="100%" height="${altura}" role="img" aria-label="${lapEsc([descricao, ...leitura].filter(Boolean).join('. '))}">
  <defs><pattern id="${padrao}" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(40)"><path d="M0 0V6" stroke="var(--cor-superficie)" stroke-opacity=".6" stroke-width="3"/></pattern></defs>
  ${grade}
  <g>${grupos}</g>
</svg>`;
}
