// Pinguim: as quatro variantes da ficha (aviadora, carteiro, inverno e explorador).
PetModelos.registra('pinguim', ({ mk, note, extras }) => {
  const N = '#41388a', N2 = '#382f79', NB = '#2c2a60', W = '#f8f0f7', P = '#f7a12b', PB = '#ffb53c', O = '#1c1f38', ROSA = '#fbc9d8';
  const ZF = -0.2; // frente da máscara

  // olhos altos da ficha, com todas as expressões
  function rosto(b, p, o) {
    const ex = 2.45, w = 1.15, h = 1.9, ey = 8.75, z = ZF - 0.2, q = (x, y, l, a, c) => b(x, y, z, l, a, 0.12, c || O);
    const bravo = o.sobr && p.olho !== 'feliz', sobe = p.olho === 'arregalado' ? 0.35 : 0;
    const modo = p.olho === 'aberto' && o.alegre ? 'alegre' : p.olho;
    for (const s of [-1, 1]) {
      const cx = s * ex - 0.1;
      if (modo === 'fechado') { q(cx - 0.75, ey + 0.35, 1.5, 0.42); if (!o.sobr) q(cx + (s < 0 ? -0.95 : 0.6), ey + 0.6, 0.35, 0.4); }
      else if (modo === 'alegre' || modo === 'feliz') { // arco de olho sorrindo
        const g = modo === 'feliz' && o.alegre ? 0.22 : 0;
        q(cx - 0.95 - g, ey + 0.2, 0.5, 0.75 + g); q(cx + 0.45 + g, ey + 0.2, 0.5, 0.75 + g);
        q(cx - 0.6 - g, ey + 0.95 + g, 1.2 + 2 * g, 0.5); q(cx - 0.75 - g, ey + 0.72 + g, 0.35, 0.4); q(cx + 0.4 + g, ey + 0.72 + g, 0.35, 0.4);
      } else if (modo === 'tonto') {
        for (const [i, j] of [[-1, -1], [1, 1], [0, 0], [-1, 1], [1, -1]]) q(cx - 0.25 + i * 0.5, ey + 0.65 + j * 0.5, 0.5, 0.5);
      } else {
        const k = modo === 'arregalado' ? 1.22 : 1, l = w * k, a = o.sobr === 'brava' && k === 1 ? 1.7 : h * k;
        const x0 = cx - l / 2 + p.lx * 0.35, y0 = ey + (h - h * k) / 2 + p.ly * 0.25;
        q(x0, y0, l, a); b(x0 + l * 0.52, y0 + a * 0.62, z - 0.06, l * 0.28, l * 0.28, 0.06, o.sobr === 'brava' || k > 1 ? '#f1eefb' : '#8f94bb');
      }
      if (bravo && o.sobr === 'brava') { // três degraus caindo para o bico
        const y = 10.25 + sobe, f = (d, l, yy) => b(s < 0 ? cx - d - l : cx + d, yy, z - 0.14, l, 0.55, 0.14, O);
        f(0.4, 0.95, y + 0.55); f(-0.35, 0.95, y + 0.28); f(-1, 0.85, y);
      } else if (bravo) { // firme: traço reto, mais grosso por dentro
        const y = 10.5 + sobe, f = (d, l, yy, a) => b(s < 0 ? cx - d - l : cx + d, yy, z - 0.14, l, a, 0.14, N2);
        f(-0.1, 1.25, y + 0.14, 0.3); f(-0.95, 1.1, y, 0.42);
      }
    }
    // bico: abre e mostra a língua
    if (p.boca === 'aberta') { b(-1.2, 8.35, -1.35, 2.2, 0.95, 1.1, P); b(-0.85, 7.85, -0.75, 1.5, 0.5, 0.5, '#b5382f'); b(-1, 7.42, -1.1, 1.8, 0.43, 0.85, '#e08a1e'); }
    else { b(-1.2, 8.05, -1.35, 2.2, 0.95, 1.1, P); b(-0.95, 9, -1.2, 1.7, p.boca === 'reta' ? 0.15 : 0.35, 0.95, PB); }
  }
  function cabeca(b, p, o) {
    b(-4.8, 7.4, 0, 9.6, 5.8, 6, N); b(4.8, 7.6, 1, 0.45, 5, 4, N); // bloco e lateral arredondada
    if (!o.chapeu) b(-3.6, 13.2, 0, 7.3, 1.2, 4.8, N);
    b(-3.95, 7.4, ZF, 7.9, 4.3, -ZF, W); // máscara com o V na testa
    b(-0.55, 10.15, -0.26, 0.9, 0.45, 0.06, N); b(-1, 10.6, -0.26, 1.8, 0.4, 0.06, N); b(-1.45, 11, -0.26, 2.7, 0.35, 0.06, N); b(-1.85, 11.35, -0.26, 3.5, 0.42, 0.06, N);
    b(-4, 11.38, -0.26, 0.4, 0.4, 0.06, N); b(3.6, 11.38, -0.26, 0.42, 0.4, 0.06, N);
    const k = p.olho === 'feliz' ? 0.35 : 0;
    if (o.rosa) { b(-3.8 - k * 0.2, 8, -0.27, 1.1 + k, 0.65, 0.07, o.rosa); b(2.5, 8, -0.27, 1.25 + k * 0.4, 0.65, 0.07, o.rosa); }
    rosto(b, p, o);
  }
  function corpo(b, o) {
    b(-3.7, 0.7, 0.5, 7.4, 1.3, 4.8, NB); const alt = (o.gola || 7.4) - 2; // termina onde a roupa começa
    b(-4.5, 2, 0.1, 9, alt, 5.7, o.semBarriga ? NB : N2);
    if (o.semBarriga) return;
    b(-3.3, 2, ZF, 6.4, alt, 0.3, W); b(-2.6, 0.8, ZF, 5.5, 1.2, 0.7, W);
  }
  // asas em degraus: 0 ao lado, 1 erguida, 2 à frente
  function asa(b, s, m, dy, o, prop) {
    const e = Math.abs(dy || 0), A = o.asa || N2, B = o.ponta || '#3d3486', q = (x, y, z, w, h, d, c) => b(s < 0 ? -x - w : x, y, z, w, h, d, c);
    const ab = o.abre || 0;
    const om = o.ombro || 7.2; // altura do ombro (a alça da mochila passa por cima)
    if (m === 1) { // à frente do agasalho (frente) ou rente ao corpo; nunca atravessa a roupa
      const z = o.frente ? -4 : 0.4, d = o.frente ? 1.8 : 2.6, c = o.frente ? (s < 0 ? -0.7 : 1.3) : o.fora || 0, C = o.erg || B;
      if (o.fora) q(4.5, 5, z, 0.8, 0.88, d, A); // ombro sob a alça
      q(4.7 + c, 5.2, z, 1.4, om - 5.2, d, o.erg || A); q(5.45 + c, om, z, 1.4, 8.7 - om + e * 0.4, d, C); q(6.05 + c, 8.7 + e * 0.4, z, 1.35, 1.9 + e * 0.2, d, o.mao || C);
    } else if (m === 2) {
      const x = prop ? 3.5 : 2.7, y = (prop ? o.yProp || 4 : 5.5) + e, w = prop ? 2.2 : 3, k = o.mao ? 1 : 0; // ponta da asa saindo da manga
      q(x + k, y, -2.7, w - k, 1.5, 1.75, B); if (k) q(x, y + 0.15, -2.6, 1, 1.2, 1.5, o.mao);
    }
    else { const a = e * 0.45; q(4.5 + ab, 4.9, 1.3, 0.95, (o.manga || om) - 4.9, 3, A); q(4.5 + ab, 3.2 + a * 0.6, 1.3, 1.7 + a, 1.7 - a * 0.6, 3.1, A); q(4.6 + ab + a, 2 + a * 0.6, 1.3, 2.1, 1.2, 2.9, B); }
  }
  function pes(b, p, o, by) {
    for (const [x, l0] of [[-3.75, p.pe], [1.25, p.pd]]) {
      const l = Math.min(o.passo || 0.9, l0);
      if (p.senta && p.beira) { b(x + 0.4, -0.5, -1.5, 1.7, 0.8, 1.25, NB, 1); b(x, -1.5, -2, 2.5, 1, 1.9, P, 1); }
      else if (p.senta) { b(x, 0, -1.8, 2.5, 1, 1.5, P); b(x, 0, -2.5, 2.5, 1.9, 0.7, PB); }
      else { b(x, l, -1.75, 2.5, 1.1, 1.5, P); if (l < 0) b(x + 0.4, l + 0.3, -0.25, 1.7, 0.4 - l + by, 1.6, NB); } // no ar a perna aparece
    }
  }
  const monta = (o) => (p, t) => {
    const b = mk(), by = (p.senta ? -1.1 : 0) + Math.max(0, p.bob);
    pes(b, p, o, by); b.em(0, by, 0);
    corpo(b, o); cabeca(b, p, o);
    asa(b, -1, p.be, p.bey, o, p.prop); asa(b, 1, p.bd, p.bdy, o, p.prop);
    o.veste(b, p);
    extras(b, p, o.topo + (p.senta ? -1 : 0), t);
    if (p.prop) note(b, 2, -4.1, o.logo, 1);
    return b.L;
  };
  // laço de duas abas com nó saliente
  function laco(b, x, y, z, c, cai) {
    const q = cai || 0;
    b(x, y + q, z, 1.15, 3, 0.8, c); b(x + 1.15, y + 0.45 + q, z + 0.3, 0.8, 1.9, 0.5, c);
    b(x + 1.95, y + 0.85 + q / 2, z - 0.4, 0.95, 1.3, 1.2, c);
    b(x + 2.95, y + 0.45, z + 0.3, 0.8, 1.9, 0.5, c); b(x + 3.75, y, z, 1.15, 3, 0.8, c);
  }

  const OURO = '#e9b96f', CACH = '#dd7230', CACH2 = '#bb5625', LARV = '#dd4a4c';
  const AF = { topo: 15.6, logo: '#ff8a3c', rosa: '#fae1ec', gola: 5.1, manga: 5.1, frente: true, erg: '#453c97', veste(b) {
    // cachecol com nó e ponta atrás do ombro
    b(-5.1, 5.1, -0.65, 10.2, 2.3, 6.9, CACH);
    for (const x of [-3, 1.6, 3.5]) b(x, 5.15, -0.75, 0.18, 2.2, 0.1, CACH2);
    b(5.1, 5.15, 1.6, 0.1, 2.2, 0.25, CACH2);
    b(5.35, 6.5, 2.6, 1.9, 2, 2.2, CACH); b(5.35, 5.3, 2.8, 1.3, 1.2, 1.8, CACH2);
    b(4.9, 4.1, -0.1, 1.7, 1, 1.4, CACH); b(5.4, 3.1, -0.1, 1.7, 1, 1.4, CACH); b(5.8, 2.5, -0.1, 1.5, 0.6, 1.4, CACH2);
    // óculos de aviador na testa
    for (const x of [-4.4, 1]) {
      b(x, 12.6, -1.3, 3.6, 2.3, 1.2, OURO); b(x + 0.4, 14.9, -1.3, 2.8, 0.4, 1.2, OURO); b(x + 0.4, 12.2, -1.3, 2.8, 0.4, 1.2, OURO);
      b(x + 0.65, 12.85, -1.4, 2.3, 1.8, 0.1, '#4d4d92'); b(x + 1.1, 13.4, -1.46, 0.7, 0.45, 0.06, '#d9d6ef'); b(x + 1.5, 13.85, -1.46, 0.6, 0.4, 0.06, '#d9d6ef');
    }
    b(-0.8, 13.3, -0.8, 1.8, 1.2, 0.7, CACH2);
    b(-5.2, 11, 0.4, 0.4, 2, 5, CACH); b(5.3, 10.2, 1.2, 0.25, 1, 2.6, CACH);
    laco(b, 4.2, 10.95, -2.2, LARV, 0.45);
  } };

  const ALCA = '#41364a', ABA = '#b87440', BOLSA = '#a2622f';
  const AM = { topo: 14.4, logo: '#ffb13c', sobr: 'brava', yProp: 6.3, veste(b, p) {
    for (let i = 0; i < 7; i++) b(-4.85 + i * 1.15, 6.95 - i * 0.62, -0.6, 1.15, 1.65, 0.4, i % 2 ? '#352b3c' : ALCA); // alça atravessada
    const y = p.senta && !p.beira ? 3.05 : 2.2; // sentado no chão, a bolsa apoia em cima do pé
    b(3.25, y, -1.75, 4, 3.2, 1.6, BOLSA); b(3.5, y + 1.5, -1.95, 3.5, 1.7, 0.2, ABA);
    b(4.75, y + 1, -2.15, 0.9, 0.95, 0.2, '#e8a24a');
  } };

  const LA = '#f3dccf', LA2 = '#e2c5b6', LA3 = '#fbece2', PELO = '#f5eaf2', LILAS = '#9486f4';
  const BF = { topo: 15.2, logo: '#9486f4', alegre: true, rosa: ROSA, asa: '#efd5c7', ponta: '#f3dccf', abre: 0.6, gola: 2.4, manga: 6.2, passo: 0.65, mao: N, frente: true, semBarriga: true, veste(b, p) {
    // gola canelada e poncho
    b(-5.1, 5.3, -0.7, 10.2, 2.1, 6.9, LA);
    for (const x of [-4.4, -2.2, 0, 2.2, 4]) b(x, 5.3, -0.8, 1, 2.1, 0.1, LA3);
    b(-4.8, 4.9, -0.5, 9.6, 0.4, 6.5, '#cfaa9b'); b(-5, 2.4, -0.45, 10, 2.5, 6.6, LA2);
    for (const [x, y] of [[-4.7, 2.3], [-2.75, 1.9], [-0.8, 2.2], [1.15, 1.8], [3.1, 2.2]]) { const y0 = p.senta && !p.beira ? Math.max(y, 2.15) : y; b(x, y0, -0.65, 1.4, 4.9 - y0, 0.2, LA); } // sentado, a barra fica acima dos pés
    // protetor de orelha
    b(-6.6, 9, 0.8, 1.8, 3.3, 3.4, PELO); b(-6.2, 12.3, 1, 1.4, 0.5, 2.8, PELO); b(-6.2, 8.5, 1, 1.4, 0.5, 2.8, PELO); b(-7.2, 9.6, 1.1, 0.6, 2.1, 2.6, PELO);
    b(5.3, 8.5, 0.4, 2.7, 3, 3.2, PELO); b(5.6, 11.5, 0.6, 2.1, 0.5, 2.6, PELO); b(5.6, 8, 0.6, 2.1, 0.5, 2.6, PELO); b(8, 9.1, 0.8, 0.5, 1.8, 2.2, PELO);
    b(-5.4, 12.8, 2.6, 0.6, 1.2, 1.3, PELO); b(-4.7, 13.4, 2.6, 1, 1.2, 1.3, PELO);
    b(-3.9, 14.4, 2.6, 7.8, 0.7, 1.3, PELO);
    b(3.7, 13.4, 2.6, 1, 1, 1.3, PELO); b(4.8, 12.6, 2.6, 0.7, 1.4, 1.3, PELO);
    laco(b, 3.9, 12.1, -1, LILAS);
  } };

  const PALHA = '#d9b587', PALHA2 = '#c29d70', FITA = '#8f6642', CAQ = '#a98650', CAQ2 = '#8c6c3f';
  const BM = { ombro: 5.9, fora: 0.6, topo: 16.8, logo: '#d9b587', sobr: 'firme', chapeu: true, rosa: '#fad9e5', veste(b) {
    // chapéu de explorador: aba em degraus, faixa e copa
    b(-5.2, 12.8, -1.2, 10.4, 0.7, 1.2, PALHA2); b(-3.8, 12.8, -2, 7.6, 0.7, 0.8, PALHA2);
    b(-6.3, 12.8, 0, 1.4, 0.7, 6, PALHA2); b(4.9, 12.8, 0, 1.4, 0.7, 6, PALHA2); b(-4.9, 13.2, 0, 9.8, 0.3, 6, PALHA2); b(-5.2, 12.8, 6, 10.4, 0.7, 1.1, PALHA2);
    b(-7.2, 12.4, 0.8, 0.9, 1.1, 4.4, PALHA2); b(6.3, 12.4, 0.8, 0.9, 1.1, 4.4, PALHA2);
    b(-4.6, 13.5, 0.4, 9.2, 0.8, 5.2, FITA);
    b(-4.4, 14.3, 0.5, 8.8, 1.6, 5, PALHA); b(-3.7, 15.9, 0.8, 7.4, 0.9, 4.2, PALHA);
    b(-2.2, 14.3, 0.4, 0.2, 1.6, 0.1, '#c5a072'); b(1.7, 14.3, 0.4, 0.2, 1.6, 0.1, '#c5a072');
    // mochila e alças
    b(4.8, 2.2, 4.7, 2.8, 2.9, 3, CAQ2); b(4.8, 5.1, 4.6, 3, 2.28, 3.4, CAQ);
    b(5.9, 5.8, 4.5, 1.1, 1.1, 0.1, CAQ2); b(6.2, 6.1, 4.44, 0.5, 0.5, 0.06, CAQ);
    b(-4.4, 4.3, -0.15, 0.95, 2.9, 0.25, CAQ2); b(3.1, 3.4, -0.15, 1, 3.9, 0.25, '#ae8e4a');
    b(4.5, 5.95, -0.1, 0.8, 1.35, 4.7, CAQ); b(-5.1, 5.95, 0.2, 0.6, 1.3, 4, CAQ2);
  } };

  return {
    af: { nome: 'Fem. A', topo: 15.6, larg: 13, acento: LARV, f: monta(AF) },
    am: { nome: 'Masc. A', topo: 14.4, larg: 13, acento: ABA, f: monta(AM) },
    bf: { nome: 'Fem. B', topo: 15.2, larg: 13.5, acento: LILAS, f: monta(BF) },
    bm: { nome: 'Masc. B', topo: 16.8, larg: 13.5, acento: FITA, f: monta(BM) },
  };
});
