// Logos das IAs: desenhos próprios e simples, só para reconhecer cada ferramenta. Grade 24x24.
// M.logoIA(provider, tamanho) devolve um SVGElement novo a cada chamada.
(function () {
  const NS = 'http://www.w3.org/2000/svg';
  const el = (tag, a) => { const e = document.createElementNS(NS, tag); for (const k in a) e.setAttribute(k, a[k]); return e; };
  const NOMES = { claude: 'Claude', codex: 'Codex', antigravity: 'Antigravity' };
  const DESENHOS = {
    // raios de um sol, com comprimentos desiguais
    claude(g) {
      const raios = [10, 8.6, 9.8, 8.4, 10, 8.8, 9.6, 8.4, 10, 8.6, 9.8, 8.8];
      raios.forEach((r, i) => {
        const a = (i * 30 + 6) * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
        g.append(el('path', { d: `M${(12 + c * 1.6).toFixed(2)} ${(12 + s * 1.6).toFixed(2)}L${(12 + c * r).toFixed(2)} ${(12 + s * r).toFixed(2)}`, stroke: '#d4683f', 'stroke-width': 2, 'stroke-linecap': 'round' }));
      });
    },
    // seis laços em volta de um hexágono
    codex(g) {
      for (let i = 0; i < 6; i++) g.append(el('path', { d: 'M12 12.1 8.2 9.9V6.4a3.9 3.9 0 0 1 6.9-2.5', transform: `rotate(${i * 60} 12 12)`, fill: 'none', stroke: 'currentColor', 'stroke-width': 1.65, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }));
    },
    // arco em quatro cores
    antigravity(g) {
      const p = (d, cor) => g.append(el('path', { d, fill: 'none', stroke: cor, 'stroke-width': 3.4, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }));
      p('M3.6 19.6C5.6 18 6.7 15 7.8 11.6', '#3b82f6');
      p('M20.4 19.6c-2-1.6-3.1-4.6-4.2-8', '#3b82f6');
      p('M7.8 11.6C9 7.9 10 4.8 12 4.8', '#23a55a');
      p('M16.2 11.6C15 7.9 14 4.8 12 4.8', '#e8590c');
      p('M10.9 5.2c.7-.6 1.5-.6 2.2 0', '#e0a100');
    },
    outra(g) {
      g.append(el('rect', { x: 4, y: 6, width: 16, height: 12, rx: 4, fill: 'none', stroke: 'currentColor', 'stroke-width': 1.8 }));
      g.append(el('path', { d: 'M9 11v2M15 11v2M12 6V3', fill: 'none', stroke: 'currentColor', 'stroke-width': 1.8, 'stroke-linecap': 'round' }));
    },
  };
  M.logoIA = (provider, tamanho) => {
    const n = Number(tamanho) || 18, conhecida = Object.hasOwn(NOMES, provider);
    const svg = el('svg', { viewBox: '0 0 24 24', width: n, height: n, role: 'img', class: 'logo-ia', 'aria-label': conhecida ? NOMES[provider] : 'IA', focusable: 'false' });
    svg.dataset.ia = conhecida ? provider : 'outra';
    DESENHOS[conhecida ? provider : 'outra'](svg);
    return svg;
  };
})();
