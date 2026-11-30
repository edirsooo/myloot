// Slimes da ficha: rosa com flor, verde cavaleiro, gota com coroa e verde-neon mago.
PetModelos.registra('slime', ({ mk, note, extras, lim }) => {
  const N = '#10131f', W = '#ffffff';
  // Base que achata e estica. Acima de T (topo da geleia) o acessório acompanha, mas deforma menos; nada se atravessa porque a conta é monótona.
  function massa(p, T, l0) {
    const b = mk(), s = lim(p.amassa, -1, 1), w = (1 + s * 0.16) * (l0 || 1), h = 1 - s * 0.2, k = 1 + (h - 1) * 0.3;
    const Y = (y) => (y <= T ? y * h : T * h + (y - T) * k);
    const e = (x, y, z, l, a, f, cor, fl) => { y += e.dy; b(x * w, Y(y), z, l * w, Y(y + a) - Y(y), f, cor, fl); };
    e.par = (x, y, z, l, a, f, cor) => { e(x, y, z, l, a, f, cor); e(-x - l, y, z, l, a, f, cor); };
    e.r = (x, y, l, a, cor, n, z) => e(x, y, (z || 0) + e.z0 - 0.15 * (n || 1), l, a, 0.15, cor); // detalhe chapado na frente
    e.b = b; e.Y = Y; e.dy = 0; e.z0 = 0; return e;
  }
  // olhos comuns às quatro: piscando, tonto, arregalado, feliz (> < ou arco); o aberto é de cada uma
  const arco = (e, c, y, cor) => { e.r(c - 0.72, y + 1.02, 1.44, 0.52, cor); for (const s of [-1, 1]) { e.r(c + s * 0.97 - 0.25, y + 0.62, 0.5, 0.66, cor); e.r(c + s * 1.17 - 0.25, y, 0.5, 0.62, cor); } };
  const risca = (e, c, y, cor) => { e.r(c - 0.8, y + 0.15, 1.6, 0.5, cor); for (const s of [-1, 1]) e.r(c + s * 1.05 - 0.25, y + 0.45, 0.5, 0.5, cor); };
  function olhar(e, p, c, y, s, cor, aberto, feliz) {
    const o = p.olho;
    if (o === 'fechado') risca(e, c, y, cor);
    else if (o === 'feliz') {
      if (feliz) arco(e, c, y + 0.1, cor);
      else [[-1, 1.56], [-0.35, 1.1], [0.35, 0.64], [-0.35, 0.18], [-1, -0.28]].forEach(([dx, dy]) => e.r(c - s * dx - 0.36, y + dy, 0.72, 0.46, cor));
    } else if (o === 'tonto') [[0, 0], [-1, -1], [1, 1], [-1, 1], [1, -1]].forEach(([dx, dy]) => e.r(c + dx * 0.6 - 0.3, y + 0.5 + dy * 0.6, 0.6, 0.6, cor));
    else if (o === 'arregalado') { e.r(c - 1, y - 0.25, 2, 2.3, W); e.r(c - 0.75, y - 0.05, 1.5, 1.9, cor, 2); e.r(c - 0.5, y + 1.05, 0.6, 0.6, W, 3); } else aberto();
  }
  // boquinha em "w"; a língua aparece nas bravas
  function boca(e, p, y, cor, lingua) {
    if (p.boca === 'aberta') { e.r(-1, y - 0.65, 2, 1.45, cor); e.r(-1.35, y + 0.28, 0.35, 0.4, cor); e.r(1, y + 0.28, 0.35, 0.4, cor); e.r(-0.6, y - 0.55, 1.2, 0.6, '#ff8fa0', 2); return; }
    if (p.boca === 'reta') { e.r(-0.75, y + 0.1, 1.5, 0.35, cor); return; }
    e.r(-1.12, y + 0.35, 0.32, 0.42, cor); e.r(0.8, y + 0.35, 0.32, 0.42, cor);
    e.r(-0.8, y, 0.62, 0.35, cor); e.r(0.18, y, 0.62, 0.35, cor); e.r(-0.18, y + 0.3, 0.36, 0.34, cor);
    if (lingua) { e.r(-0.6, y - 0.4, 1.2, 0.4, lingua); e.r(-0.35, y - 0.7, 0.7, 0.3, lingua); e.r(-0.18, y, 0.36, 0.3, lingua); }
  }
  function fim(e, p, t, topo, cor) { extras(e.b, p, e.Y(topo), t); if (p.prop) note(e.b, 1.15, -3.6, cor, 1); return e.b.L; }
  // sobrancelha brava: três degraus descendo para o nariz (some no feliz)
  const brava = (e, p, c, s, y, l, a, cor) => { if (p.olho === 'tonto') y += 0.75; if (p.olho !== 'feliz') for (let i = 0; i < 3; i++) e.r(c + s * (0.8 - i * 0.8) * l - 0.45 * l, y - i * a * 0.62, 0.9 * l, a, cor, 4 + i); };

  function flor(p, t) {
    const e = massa(p, 8.4, 0.96), R = '#ffa0b6', R2 = '#ffb1c3', L = '#fff4f6', P = '#f7f4fb', M = '#ffab26';
    // corpo baixo e quadradinho, quinas em degrau
    e(-4.8, 0, 0.6, 10, 0.9, 6, R); e(-6, 0.9, 0, 12.2, 5.7, 6.8, R); e(-5.3, 6.6, 0.1, 10.8, 0.9, 6.5, R);
    e(-4.7, 7.5, 0.8, 9.9, 0.9, 5.6, R2); e(-3.5, 8.4, 2.9, 8, 0.9, 3.3, R2);
    // brilho no topo
    e(-4, 7.55, 0.65, 2.4, 0.85, 0.15, L); e(-4, 8.4, 0.8, 2.4, 0.06, 1.9, L); e(-1.1, 7.55, 0.65, 0.8, 0.85, 0.15, L); e(-1.1, 8.4, 0.8, 0.8, 0.06, 1.9, L);
    e.r(-4.6, 5.75, 0.9, 0.35, '#ffd3de'); e.r(-6, 1.4, 0.3, 4.8, '#ffb9c9');
    // bloquinho lateral: vira a mãozinha que acena
    const a = p.bd === 1 ? 2.6 + (p.bdy || 0) * 1.6 : 0;
    e(6.2, 0.7 + a, 1.4, 2.5, 2.8, 2.6, R); e(8.7, 1.1 + a, 1.7, 0.4, 2, 1.7, R); e(6.6, 3.5 + a, 1.7, 1.8, 0.3, 1.8, R2);
    e(6.5, 2.9 + a, 1.25, 1.2, 0.3, 0.15, '#ffc9d5');
    // flor
    const z = -0.2, c = 3.95; e.dy = -0.6;
    e(c - 0.95, 12.8, z, 1.9, 1.6, 0.8, P); e(c - 0.65, 14.4, z + 0.1, 1.3, 0.35, 0.6, P);
    e(c - 2.9, 11, z, 2, 1.8, 0.8, P); e(c - 3.2, 11.3, z + 0.1, 0.3, 1.2, 0.6, P); e(c + 0.9, 11, z, 2, 1.8, 0.8, P); e(c + 2.9, 11.3, z + 0.1, 0.3, 1.2, 0.6, P);
    e(c - 2.4, 8.75, z, 2, 1.85, 0.8, P); e(c + 0.4, 8.75, z, 2, 1.85, 0.8, P); e(c - 2.1, 8.45, z + 0.1, 1.4, 0.3, 0.6, P); e(c + 0.7, 8.45, z + 0.1, 1.4, 0.3, 0.6, P);
    e(c - 1.1, 10.5, z - 0.5, 2.2, 2, 0.5, M); e(c - 0.8, 12.5, z - 0.45, 1.6, 0.3, 0.4, M); e(c - 0.8, 10.2, z - 0.45, 1.6, 0.3, 0.4, M);
    e.dy = p.prop ? 0.7 : 0; // olhos acima do notebook
    e.z0 = -0.15; // rosto à frente das bochechas
    for (const s of [-1, 1]) { const x = s * 2.75 + p.lx * 0.4, y = 3.3 + p.ly * 0.15; olhar(e, p, x, y, s, N, () => arco(e, x, y, N)); }
    e.par(-5.5, 2.2, -0.15, 1.6, 0.75, 0.15, '#ff8ba6'); e.par(-5.2, 1.9, -0.15, 1, 0.3, 0.15, '#ff8ba6');
    boca(e, p, 2.3, '#a8304c');
    return fim(e, p, t, 13.4, R);
  }

  function cavaleiro(p, t) {
    const e = massa(p, 9, 0.95), G = '#0cbf7d', G2 = '#2fe3a2', G3 = '#08a86c', C = '#b7b0bf', C2 = '#c9c3d1', C3 = '#9a93a5', F = '#262c3c', O = '#ffb02e';
    e(-4.4, 0, 0.6, 9, 0.6, 6, G); e(-5.3, 0.6, 0.2, 10.8, 0.7, 6.4, G); e(-6, 1.3, 0, 12, 6.7, 3.4, G); e(-5.6, 1.3, 3.4, 12, 6.7, 3.2, G); e(-5.2, 8, 0.4, 10.4, 1, 6, G);
    e.r(-6, 1.9, 0.5, 5, G2); e.r(-5.5, 1.4, 0.4, 0.9, G2); e.r(-4.7, 0.6, 9.2, 0.45, G3, 1, 0.2);
    e.dy = 0.8;
    // elmo: cúpula em degraus, crista e protetores
    e(-6.7, 8.2, 0.5, 13.4, 1.7, 6.5, C); e(-5.9, 9.9, 0.5, 11.8, 1.3, 6.2, C); e(-5.1, 11.2, 0.8, 10.2, 1, 5.4, C); e(-4, 12.2, 1.4, 8, 0.6, 4, C);
    e(-1.1, 11.2, 0.5, 2.2, 1.7, 0.3, C2); e(-1.1, 12.2, 0.8, 2.2, 1.2, 0.6, C2); e(-1.1, 12.8, 1.4, 2.2, 1.1, 4.4, C2); e(-1.1, 13.9, 2, 2.2, 0.45, 2.9, C2);
    e(-7, 5, 0.9, 1, 3.2, 4, C3); e(6.4, 5, 1.1, 0.6, 3.2, 4.6, C);
    e(7, 5.9, 1.2, 0.9, 3.4, 3.6, C2); e(7.9, 6.4, 1.5, 0.6, 2.4, 3, '#dcd7e3'); e(8.5, 7, 2.2, 0.25, 1.2, 1.6, C);
    // viseira aberta em V com grade
    e.par(-2.6, 7.6, -1.7, 2.6, 4.5, 1.7, C); e.par(-5.6, 7.6, -1, 3, 3.7, 1, C); e.par(-7.2, 7, -0.4, 1.6, 2.9, 0.4, C);
    e.par(-2.6, 9.9, 0, 2.6, 2.2, 0.5, C); e.par(-5.6, 9.9, 0, 3, 1.4, 0.5, C); e.par(-7.2, 8.2, 0, 1.6, 1.7, 0.5, C);
    e(-0.22, 7.6, -1.9, 0.44, 4.5, 0.2, C2);
    e.par(-2.6, 7.6, -1.9, 2.38, 0.5, 0.2, C2); e.par(-5.6, 7.6, -1.2, 3, 0.5, 0.2, C2); e.par(-7.2, 7, -0.6, 1.6, 0.5, 0.2, C2);
    for (const s of [-1, 1]) [[1.4, 0.95, 2.7, 8.6, -1.7], [3.5, 0.8, 2.2, 8.5, -1], [4.85, 0.7, 1.8, 8.6, -1]].forEach(([x, l, a, y, z]) => { e.r(s * x - l / 2, y, l, a, F, 1, z); e.r(s * x - l / 2, y, 0.22, a, '#7d778a', 2, z); });
    // rosto bravo
    e.dy = 0.45;
    for (const s of [-1, 1]) {
      const c = s * 2.8, y = 3.4;
      olhar(e, p, c, y + 0.2, s, N, () => { const q = lim(c - s * 0.25 + p.lx * 0.35, c - 0.3, c + 0.3), d = p.ly * 0.15; e.r(c - 1, y, 2, 2.3, W); e.r(q - 0.7, y + 0.05 + Math.max(0, d), 1.4, 2.1, N, 2); e.r(q - 0.2, y + 1.15 + d, 0.6, 0.6, W, 3); }, true);
      brava(e, p, c, s, 6.15, 1, 0.62, N);
    }
    boca(e, p, 2.2, '#0c2a26', '#ff8f8a');
    e.dy = 0;
    // escudo: sobe quando a mão sobe
    const a = p.bd === 1 ? 2 + (p.bdy || 0) * 1.4 : 0, z = -2.2, c = 8, E = (x, y, k, l, h, d, cor) => e(c + x, y + a, z + k, l, h, d, cor, 1);
    E(-2.6, 2.4, 0.2, 5.2, 2.9, 0.7, C2); E(-1.4, 5.3, 0.2, 2.8, 0.35, 0.7, C2); E(-0.5, 5.65, 0.2, 1, 0.3, 0.7, C2); E(-2.2, 1.3, 0.2, 4.4, 1.1, 0.7, C2); E(-1.6, 0.5, 0.2, 3.2, 0.8, 0.7, C2); E(-0.8, -0.1, 0.2, 1.6, 0.6, 0.7, C2);
    E(-1.8, 2.4, 0, 3.6, 2.2, 0.2, O); E(-0.8, 4.6, 0, 1.6, 0.35, 0.2, O); E(-1.4, 1.6, 0, 2.8, 0.8, 0.2, O); E(-0.8, 0.9, 0, 1.6, 0.7, 0.2, O); E(-0.15, 1.1, -0.2, 0.3, 3.4, 0.2, O);
    return fim(e, p, t, 15.2, G);
  }

  function gota(p, t) {
    const e = massa(p, 13.4), R = '#ffa6bd', R2 = '#ffb0c5', L = '#fffafb', O = '#ffb62e';
    // degraus da gota: [y, altura, meia largura]; afina também no fundo
    const F = (m) => (6 - m) * 0.5, A = (m) => 6.8 - (6 - m) * 0.62;
    [[0, 0.7, 4.7, R], [0.7, 0.9, 5.5, R], [1.6, 4.4, 6, R], [6, 1, 5.6, R], [7, 1, 5.1, R2], [8, 1, 4.5, R2], [9, 1, 3.9, R2], [10, 1, 3.2, R2], [11, 0.9, 2.5, R2], [11.9, 0.8, 1.8, R2], [12.7, 0.7, 1.1, R2]]
      .forEach(([y, a, m, c]) => { if (m === 6) { e(-6, y, 0, 12, a, 2.6, c); e(-5.7, y, 2.6, 12.2, a, 4.2, c); } else e(-m, y, F(m), m * 2, a, A(m) - F(m), c); });
    e(-6.4, 2.2, 1, 0.4, 2.8, 1.5, R); e(6.5, 2.3, 3.4, 0.45, 2.7, 2.4, R);
    // brilho em diagonal
    e.r(-1.8, 11, 1, 0.9, L, 1, F(2.5)); e.r(-2.4, 10, 1.2, 1, L, 1, F(3.2)); e.r(-3.4, 8.1, 1.5, 0.9, L, 1, F(4.5)); e.r(-1.5, 8.1, 0.6, 0.9, L, 1, F(4.5)); e.r(-4.1, 7.05, 1.5, 0.75, L, 1, F(5.1)); e.r(-2.2, 7.05, 0.5, 0.75, L, 1, F(5.1)); e.r(-5.1, 6.1, 0.9, 0.55, L, 1, F(5.6)); e.r(-6, 2.2, 0.3, 3.2, '#ffbccb');
    // coroa torta, caindo para a direita
    e.dy = 0.8;
    const f = 0.5;
    [[0.2, 11.2], [1.75, 10.9], [3.3, 10.6]].forEach(([x, y]) => e(x, y, f, 1.55, 1.3, 1.1, O));
    e(0.2, 12.5, f, 1.2, 0.65, 0.9, O); e(0.1, 13.15, f, 0.75, 0.65, 0.8, O); e(-0.2, 13.8, f - 0.15, 1.15, 1, 1, O);
    e(1.75, 12.2, f, 1.55, 0.8, 0.9, O); e(2.1, 13, f, 0.85, 0.9, 0.8, O); e(1.95, 13.9, f - 0.15, 1.15, 1.1, 1, O);
    e(3.65, 11.9, f, 1.2, 0.55, 0.9, O); e(4.2, 12.45, f, 0.75, 0.55, 0.8, O); e(4.1, 13, f - 0.15, 1.15, 1, 1, O);
    e.dy = p.prop ? 0.65 : 0.1; // olhos acima do notebook
    e.z0 = -0.15; // rosto à frente das bochechas
    for (const s of [-1, 1]) { const x = s * 2.6 + p.lx * 0.4, y = 3.75 + p.ly * 0.2; olhar(e, p, x, y, s, N, () => arco(e, x, y, N)); }
    e.par(-5.3, 2.6, -0.15, 1.7, 0.8, 0.15, '#ff88a3'); e.par(-5, 2.3, -0.15, 1.1, 0.3, 0.15, '#ff88a3');
    boca(e, p, p.boca === 'aberta' ? 2.4 : 2.7, '#a8304c');
    return fim(e, p, t, 15, R);
  }

  function mago(p, t) {
    const e = massa(p, 8.6, 0.95), G = '#a6e006', G2 = '#c6f53a', G3 = '#8ccb02', H = '#59397f', H2 = '#6a4698', B = '#ab4ce6', O = '#ffb92e';
    e(-4.4, 0, 0.6, 9, 0.6, 6, G); e(-5.3, 0.6, 0.2, 10.8, 0.7, 6.4, G); e(-6, 1.3, 0, 12.1, 5.3, 6.6, G); e(-6, 6.6, 0, 11.8, 1.1, 6.2, G); e(-5.2, 7.7, 0.4, 9.2, 0.9, 5.8, G);
    e.r(-6, 1.9, 0.45, 5, G2); e.r(-5.5, 1.4, 0.4, 0.8, G2); e.r(-4.7, 0.6, 9.2, 0.4, G3, 1, 0.2);
    e.dy = 0.7;
    // aba larga, mais baixa à direita
    e(-9, 7.1, 1.4, 1.8, 0.8, 4.2, H2); e(-7.2, 7.5, 0, 2, 0.9, 6.8, H2); e(-5.2, 7.9, -1.4, 9.4, 0.9, 9, H2); e(4.2, 7.4, -1.2, 2.3, 1, 8.4, H2); e(6.5, 6.8, -0.7, 1.9, 1, 6.4, H2);
    // faixa e cone em degraus, ponta dobrada
    e(-4.3, 8.8, 0.2, 2.9, 1.6, 6, B); e(-1.4, 8.8, 0.2, 2.9, 1.4, 6, B); e(1.5, 8.8, 0.2, 3, 1.2, 6, B);
    e(-3.5, 10.4, 0.8, 2.1, 1.7, 5, H); e(-1.4, 10.2, 0.8, 2.9, 1.9, 5, H); e(1.5, 10, 0.8, 2.3, 2.1, 5, H);
    e(-2.6, 12.1, 1.3, 6, 1.5, 4.2, H); e(-1.6, 13.6, 1.7, 5, 1.4, 3.6, H2); e(-0.5, 15, 2, 5, 1.2, 3, H); e(0.7, 16.2, 2.3, 4.2, 0.8, 2.4, H2);
    e(4.5, 14.5, 2.2, 1.6, 1.5, 2.4, H2); e(5.3, 13.2, 2.4, 1.3, 1.3, 1.8, H);
    // estrela pendurada na ponta
    const c = 6.5, z = 1;
    e(c - 0.45, 12.9, z, 0.9, 0.9, 0.9, O); e(c - 0.85, 12, z, 1.7, 0.9, 0.9, O); e(c - 2.1, 11.2, z, 4.2, 0.8, 0.9, O); e(c - 1.5, 10.6, z, 3, 0.6, 0.9, O); e(c - 1.3, 9.9, z, 2.6, 0.7, 0.9, O); e(c - 1.7, 9.1, z, 1.2, 0.8, 0.9, O); e(c + 0.5, 9.1, z, 1.2, 0.8, 0.9, O);
    // rosto bravo
    e.dy = 0.45;
    for (const s of [-1, 1]) {
      const q0 = s * 2.75, y = 3;
      olhar(e, p, q0, y, s, '#12302e', () => { const q = q0 + p.lx * 0.35, d = p.ly * 0.2; e.r(q - 0.85, y + d, 1.7, 2.1, '#12302e'); e.r(q - s * 0.25 - 0.22, y + 0.75 + d, 0.45, 0.5, '#b9e84a', 2); }, true);
      brava(e, p, q0, s, 5.5, 1.15, 0.72, '#f8f04a');
    }
    e.par(-5.2, 1.95, -0.15, 1.6, 0.75, 0.15, '#d9b23a'); e.par(-4.9, 1.65, -0.15, 1, 0.3, 0.15, '#d9b23a');
    boca(e, p, 1.9, '#1f4a1e', '#ff9c8a');
    return fim(e, p, t, 17.6, G);
  }

  return {
    af: { nome: 'Fem. A', topo: 14, larg: 14, acento: '#f7f4fb', f: flor },
    am: { nome: 'Masc. A', topo: 16, larg: 14, acento: '#ffb02e', f: cavaleiro },
    bf: { nome: 'Fem. B', topo: 16, larg: 14, acento: '#ffb62e', f: gota },
    bm: { nome: 'Masc. B', topo: 18.5, larg: 14, acento: '#ffb92e', f: mago },
  };
});
