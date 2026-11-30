// Coelhos: quatro bonequinhos em pé, com rig próprio (pés, corpo, braços, cabeça e orelhas).
PetModelos.registra('coelho', ({ mk, olhos, note, extras }) => {
  const PRETO = '#1b1826';
  // ----- rosto -----
  const sorrisoU = (b, x, y, z, w, h, c) => { const m = w / 2; for (const s of [-1, 1]) { b(s < 0 ? x - m : x + m - 0.4, y + 0.6, z, 0.4, h - 0.6, 0.1, c); b(s < 0 ? x - m + 0.1 : x + m - 0.65, y + 0.2, z - 0.1, 0.55, 0.45, 0.1, c); } b(x - m + 0.5, y, z - 0.2, w - 1, 0.45, 0.1, c); };
  const arco = (b, x, y, z, w, h, c) => { const m = w / 2; for (const s of [-1, 1]) { b(s < 0 ? x - m : x + m - 0.45, y, z, 0.45, h - 0.55, 0.1, c); b(s < 0 ? x - m + 0.12 : x + m - 0.67, y + h - 0.7, z - 0.1, 0.55, 0.45, 0.1, c); } b(x - m + 0.5, y + h - 0.45, z - 0.2, w - 1, 0.45, 0.1, c); };
  const risco = (b, x, y, z, w, c) => b(x - w / 2, y, z, w, 0.4, 0.2, c);
  // focinho em "w" com narizinho
  function focinho(b, p, x, y, z, nariz, cor, lingua, mini) {
    if (mini) b(x - 0.5, y + 0.5, z, 1, 0.35, 0.2, nariz);
    else { b(x - 0.65, y + 0.75, z, 1.3, 0.35, 0.2, nariz); b(x - 0.35, y + 0.45, z, 0.7, 0.3, 0.2, nariz); }
    if (p.boca === 'aberta') { b(x - 0.95, y, z, 1.9, 0.45, 0.2, cor); b(x - 0.65, y - 0.85, z, 1.3, 0.85, 0.2, lingua); }
    else if (p.boca === 'reta') b(x - 0.7, y, z, 1.4, 0.35, 0.2, cor);
    else { b(x - 1.25, y + 0.1, z, 0.3, 0.3, 0.2, cor); b(x - 0.95, y - 0.2, z, 0.8, 0.3, 0.2, cor); b(x - 0.15, y + 0.1, z, 0.3, 0.3, 0.2, cor); b(x + 0.15, y - 0.2, z, 0.8, 0.3, 0.2, cor); b(x + 0.95, y + 0.1, z, 0.3, 0.3, 0.2, cor); }
  }
  // ----- orelhas -----
  function caidas(b, o, vai) {
    const e = Math.min(0.5, vai);
    [[-5, 12, 0.6, 0.9], [-5.5, 11, 1.1, 1], [-5.9, 10, 1.5, 1], [-6.3, 9, 1.9, 1], [-6.7, 7.8, 2.3, 1.2], [-7.2, 5.6, 2.8, 2.2], [-6.9, 4.9, 2.1, 0.7]].forEach(([x, y, w, h], i) => b(x - e * i * 0.15, y, 1, w, h, 2.2, i > 4 ? o.orelha2 : o.orelha));
    [[4.5, 12, 0.9, 0.8], [4.5, 11, 1.5, 1], [4.6, 10, 1.9, 1], [4.8, 9, 2.1, 1], [5, 7.8, 2.4, 1.2], [5.3, 6.6, 2.5, 1.2], [5.6, 5.1, 2.5, 1.5], [5.9, 4.4, 1.8, 0.7]].forEach(([x, y, w, h], i) => b(x + e * i * 0.15, y, 0.6, w, h, 2.2, i > 5 ? o.orelha2 : o.orelha));
  }
  function empe(b, o) {
    b(-3.8, 14.2, 1.4, 2.9, 4.3, 1.7, o.orelha); b(-3.4, 18.5, 1.4, 2.4, 0.9, 1.7, o.orelha);
    b(-3.1, 14.3, 1.2, 1.7, 3.6, 0.2, o.dentroE); b(-2.8, 17.9, 1.2, 1.2, 0.6, 0.2, o.dentroE);
    [[0.7, 14.2, 2.7, 1.1], [1, 15.3, 3.2, 1.1], [1.5, 16.4, 3.3, 1.1], [2, 17.5, 3.1, 1.2], [2.6, 18.7, 2.4, 0.8]].forEach(([x, y, w, h]) => b(x, y, 1.4, w, h, 1.7, o.orelha));
    [[1.5, 14.3, 1.3, 1], [1.9, 15.3, 1.5, 1.1], [2.3, 16.4, 1.7, 1.1], [2.8, 17.5, 1.4, 0.9]].forEach(([x, y, w, h]) => b(x, y, 1.2, w, h, 0.2, o.dentroD));
  }
  // ----- rig -----
  function coelho(p, t, o) {
    const b = mk(), by = (p.senta ? -1 : 0) + Math.max(0, p.bob);
    [[-2.7, p.pe], [0.5, p.pd]].forEach(([x, l]) => {
      if (p.senta && p.beira) { b(x, 0, -1.6, 2.2, 1.1, 3.6, o.perna); b(x, -2.1, -1.6, 2.2, 2.1, 1.7, o.perna, 1); b(x - 0.05, -3.4, -2.3, 2.3, 1.3, 2.4, o.pe, 1); }
      else if (p.senta) { b(x, 0, -1, 2.2, 1.1, 3, o.perna); b(x - 0.05, 0, -2.3, 2.3, 1.9, 1.3, o.pe); }
      else { const s = Math.max(0, p.bob); l = Math.min(0.9, l, 0.5 + s); b(x + 0.1, 1.5 + l, 0.5, 2.2, 0.6 + s - l, 3, o.perna); b(x, l, -0.4, 2.4, 1.5, 3.6, o.pe); }
    });
    b.em(0, by, 0);
    o.corpo(b, p);
    [[-1, p.be, p.bey], [1, p.bd, p.bdy]].forEach(([s, m, dy]) => {
      const e = Math.abs(dy || 0);
      if (m === 1) { const x = s < 0 ? -4.8 : 4.7; if (s < 0) b(x, 5, -1.2, 1.15, 1.05, 0.9, o.manga); b(x, 5, -2.7, 1.5, 3.6 + e, 1.5, o.manga); b(x, 8.6 + e, -2.7, 1.5, 1.4, 1.5, o.pata); if (o.ombro) b(s < 0 ? -4.3 : 2.8, s < 0 ? 4.3 : 5.4, 0.4, 1.5, s < 0 ? 2.9 : 1.8, 2.2, o.ombro); }
      else if (m === 2) { const x = s < 0 ? -4.6 : 3.1; b(x, 3.6 + e, -1.7, 1.5, 1.4, 1.3, o.manga); b(x, 3.6 + e, -2.9, 1.5, 1.3, 1.2, o.pata); }
      else o.braco(b, s, e, p);
    });
    b.em(0, by + 0.5, 0); o.cabeca(b, p); b.em(-0.25, by + 0.5, 0); o.rosto(b, p); b.em(0, by + 0.5, 0);
    if (o.emPe) empe(b, o); else caidas(b, o, Math.max(0, p.bob) + (p.be === 1 && p.bd === 1 ? 0.5 : 0));
    extras(b, p, o.emPe ? 19.7 : 15.2, t);
    if (p.prop) note(b, 2.1, -3.6, o.logo, 1);
    return b.L;
  }

  // ----- Fem. A: lilás de orelhas caídas, olhos serenos, cachecol creme e vestido lilás -----
  const AF = {
    pe: '#f8e2d8', perna: '#8659bd', manga: '#e6c4b2', pata: '#f1d6c7', orelha: '#b38ce6', orelha2: '#a97fde', logo: '#b48ce8',
    corpo(b, p) {
      const L = '#f8dfcd', C = '#e6c4b2', C2 = '#d9b4a1';
      b(-2.9, 2.1, 0.2, 5, 1.1, 3.4, '#a878dc'); b(-2.5, 3.2, 0.2, 4.5, 0.9, 3.4, '#a878dc'); b(-1.9, 4.1, 0.2, 3.8, 1.7, 3.4, '#a878dc'); b(-2.9, 2.2, 0, 4.9, 0.6, 0.2, '#b88be8');
      b(-3.7, 5, -0.2, 1.8, 0.8, 4, C); b(-4.2, 4.1, -0.25, 2.1, 0.9, 4, C); b(-4.8, 3.2, -0.3, 2.3, 0.9, 4.1, C); b(-5.1, 2.4, -0.35, 2.2, 0.8, 4.1, C2);
      b(1.9, 5, -0.2, 2.2, 0.8, 4, C); b(2, 4.1, -0.25, 2.6, 0.9, 4, C); b(2, 3.2, -0.3, 3.1, 0.9, 4.1, C); b(2.1, 2.2, -0.35, 3.3, 1, 4.1, C2);
      b(-3, 7.5, 0.2, 6, 0.5, 3.4, '#7d5aa5');
      b(-3.6, 5.8, -0.9, 7.7, 1.7, 5, L); b(-2.8, 5.9, -1, 0.25, 1.3, 0.1, C2); b(-1.5, 6.3, -1, 0.25, 1.2, 0.1, C2); b(1.5, 5.9, -1, 0.25, 1.6, 0.1, C2);
      b(-1.5, 4.2, -0.7, 1.3, 1.6, 0.5, L); b(0.7, p.prop ? 3.7 : 3.2, -0.7, 1.2, p.prop ? 2.1 : 2.6, 0.5, L);
    },
    braco(b, s, e) { b(s < 0 ? -4.6 : 3.8, 2.6 + e * 0.6, -0.6, 1.1, 0.8, 0.2, this.pata); },
    cabeca(b) {
      const P = '#c49ff2', F = '#fbe8e2';
      b(-3.6, 7.5, -0.6, 7.2, 0.5, 4.2, F); b(-4, 8, -0.6, 8, 0.7, 4.5, F); b(-4.4, 8.7, -0.6, 8.8, 3.9, 4.8, P); b(-3.9, 12.6, -0.6, 7.9, 1, 4.6, P); b(-2.6, 13.6, 0.4, 5.4, 0.5, 2.8, P);
      b(-3.1, 8.7, -0.75, 6, 0.5, 0.15, F); b(-2.3, 9.2, -0.75, 4.4, 0.45, 0.15, F); b(-1.4, 9.65, -0.75, 2.4, 0.4, 0.15, F);
      b(-2.8, 12.2, -0.75, 0.8, 0.4, 0.15, '#d6b8f7'); b(1.3, 12.2, -0.75, 0.8, 0.4, 0.15, '#d6b8f7');
    },
    rosto(b, p) {
      for (const s of [-1, 1]) {
        const x = s * 2.4 + p.lx * 0.25;
        if (p.olho === 'fechado') risco(b, x, 10.7, -0.85, 2, PRETO);
        else if (p.olho === 'feliz') arco(b, x, 10.3, -0.85, 2.1, 1.3, PRETO);
        else if (p.olho === 'aberto') sorrisoU(b, x, 10.4 + p.ly * 0.2, -0.85, 2.1, 1.1, PRETO);
      }
      if (p.olho === 'tonto' || p.olho === 'arregalado') olhos(b, p, 2.4, 10, -0.5, 1.6, PRETO);
      focinho(b, p, 0, 9, -0.95, '#ee7f92', PRETO, '#e86a7a');
    },
  };
  // ----- Masc. A: caramelo de orelhas em pé, bravo, bolsa carteiro -----
  const AM = {
    emPe: true, ombro: '#bd7c4c', pe: '#fbe6d6', perna: '#a9683d', manga: '#bd7c4c', pata: '#fbdcbf', orelha: '#eeb07e', dentroE: '#c8835c', dentroD: '#fbbcb4', logo: '#7e5038',
    corpo(b, p) {
      const R = '#c78653', R2 = '#b37147', C = '#fbe3cf', B = '#7e5038', A = '#352a33';
      b(-3.1, 2.1, 0, 6.2, 2.2, 3.6, R2); b(-2.8, 4.3, 0, 5.6, 3.7, 3.4, R);
      b(-2.4, 7.1, -0.2, 4, 0.9, 0.2, C); b(-1.7, 6.5, -0.2, 2.4, 0.6, 0.2, C);
      const dx = p.senta ? -1.4 : 0, dy = p.senta ? 0.2 : 0, z = p.prop ? 0.5 : -1.9;
      if (p.senta && !p.prop) b(-3.2, 3.2, -0.5, 1.3, 1.3, 0.3, A);
      for (let i = 0; i < 8; i++) b(-1.9 + i * 0.62, 3.6 + i * 0.42, -0.5, 0.62, 1.4, 0.3, A);
      b(-4.8 + dx, 1.8 + dy, z, 3, 1.5, 1.4, '#5c382a'); b(-4.8 + dx, 3.3 + dy, z - 0.1, 3, 1.4, 1.5, B); b(-3.7 + dx, 2.8 + dy, z - 0.35, 0.9, 0.9, 0.25, '#b5713f');
      b(3.2, 1.8, 2.8, 2.4, 2.8, 1.8, '#f6dac2'); b(5.6, 2.2, 3, 0.6, 2, 1.4, '#f6dac2'); b(3.8, 4.6, 3, 1.3, 0.5, 1.4, '#f6dac2');
    },
    braco(b, s, e) {
      if (s < 0) { b(-4.4, 4.3, 0.5, 1.6, 2.8, 2.4, this.manga); return; }
      b(3.1, 4.5, 0.4, 1.5, 2.6, 2.4, '#c78653'); b(3.1, 3.2, -0.8, 1.6, 1.3, 2.8, this.manga); b(2.3, 2.9 + e * 0.4, -1.8, 1.7, 1.6, 1, this.pata);
    },
    cabeca(b) {
      const P = '#f0b482', F = '#fde0c6';
      b(-4.1, 7.5, -0.6, 8.2, 0.8, 4.4, F); b(-4.8, 8.3, -0.6, 9.4, 1.3, 4.6, F); b(-4.8, 9.6, -0.6, 9.4, 1.2, 4.6, P); b(-4.4, 10.8, -0.6, 8.8, 1.7, 4.6, P); b(-3.8, 12.5, -0.6, 7.5, 1, 4.4, P); b(-2.6, 13.5, 0.4, 5.4, 0.7, 3, P);
      b(-4.8, 9.6, -0.7, 0.9, 1, 0.1, F); b(3.7, 9.6, -0.7, 0.9, 1, 0.1, F); b(-1.2, 9.6, -0.7, 1.8, 0.5, 0.1, F);
    },
    rosto(b, p) {
      for (const s of [-1, 1]) {
        const x = s * 2.35;
        if (p.olho === 'fechado') risco(b, x, 9.9, -0.85, 1.9, PRETO);
        else if (p.olho === 'feliz') arco(b, x, 9.9, -0.85, 1.9, 1.3, PRETO);
        else if (p.olho === 'aberto' || p.olho === 'arregalado') {
          const g = p.olho === 'arregalado' ? 0.3 : 0, px = x - s * 0.35 - 0.6 + p.lx * 0.3;
          b(x - 0.95, 9.5 - g, -0.8, 1.9, 1.8 + g, 0.1, '#fff6ee'); b(px + g / 2, 9.5, -0.9, 1.2 - g, 1.8 - g, 0.1, PRETO); b(px + 0.75 - g / 2, 10.6 - g + p.ly * 0.2, -1, 0.35, 0.4, 0.1, '#ffffff');
        }
        if (p.olho !== 'feliz') for (let i = 0; i < 4; i++) b(s < 0 ? x + 0.6 - i * 0.6 : x - 1.2 + i * 0.6, 10.75 + i * 0.26, -1.26 - i * 0.01, 0.6, 0.62, 0.15, '#33231f');
      }
      if (p.olho === 'tonto') olhos(b, p, 2.35, 9.5, -0.5, 1.6, PRETO);
      focinho(b, p, 0, 9, -0.95, '#ea8a6e', '#3a2622', '#d9605c', 1);
    },
  };
  // ----- Fem. B: branco creme de orelhas em pé, riso aberto, casaco caramelo de gola clara -----
  const BF = {
    emPe: true, pe: '#fbeee4', perna: '#6a5152', manga: '#d2935c', pata: '#fde4d2', orelha: '#f9e3d4', dentroE: '#f79c92', dentroD: '#f79c92', logo: '#dda16b',
    corpo(b) {
      const C = '#dda16b', C2 = '#cb8c57', G = '#f3d4bc', F = '#fdebdd';
      b(-1.2, 2.1, 0.1, 2.4, 5.9, 3.4, '#80645f');
      b(-3.8, 2.1, -0.3, 2.6, 4, 4, C); b(1.2, 2.1, -0.3, 2.9, 4, 4, C); b(-1.5, 2.1, -0.4, 0.3, 4, 0.1, C2); b(1.2, 2.1, -0.4, 0.3, 4, 0.1, C2);
      b(-4.2, 6.1, -1, 2.8, 1.5, 4.6, G); b(1.5, 6.1, -1, 4.1, 1.7, 5.2, G); b(-3.6, 5.7, -0.9, 2, 0.4, 0.6, G); b(1.8, 5.7, -0.9, 2.6, 0.4, 0.6, G); b(-3.8, 7.6, -0.3, 2.2, 0.4, 3.4, G); b(2, 7.8, 0.2, 3.2, 0.2, 3.6, G);
      b(-1.4, 6.6, -0.8, 2.9, 1.4, 0.8, F); b(-1, 5.4, -0.7, 2, 1.2, 0.7, F); b(-0.45, 4.6, -0.6, 0.9, 0.8, 0.6, F);
    },
    braco(b, s, e) {
      if (s < 0) { b(-5.3, 3.1, -0.2, 1.5, 2.6, 2.8, '#d2935c'); b(-4.4, 2.8 + e * 0.4, -1.4, 1.6, 1.9, 1, this.pata); return; }
      b(4.1, 3.3, 0.4, 1.3, 2.4, 2.8, '#d2935c'); b(2.9, 3, -1.5, 2.2, 2.2, 1.1, '#d2935c'); b(1.8, 2.9 + e * 0.4, -1.9, 1.4, 1.7, 0.4, this.pata);
    },
    cabeca(b) {
      const P = '#fbe7d8';
      b(-4, 7.5, -0.6, 8, 0.8, 4.4, P); b(-4.9, 8.3, -0.6, 9.5, 1.9, 4.6, P); b(-4.5, 10.2, -0.6, 8.9, 2.1, 4.6, P); b(-3.8, 12.3, -0.6, 7.5, 1.2, 4.4, P); b(-2.6, 13.5, 0.4, 5.4, 0.7, 3, P);
    },
    rosto(b, p) {
      for (const s of [-1, 1]) {
        const x = s * 2.4 + p.lx * 0.25;
        if (p.olho === 'fechado') risco(b, x, 10.3, -0.85, 1.9, PRETO);
        else if (p.olho === 'aberto' || p.olho === 'feliz') arco(b, x, 10.1 + p.ly * 0.2, -0.85, 2.1, 1.5, PRETO);
        if (p.olho === 'feliz') b(x - 0.7 + s * 0.8, 9, -0.75, 1.4, 0.6, 0.15, '#f9b3a4');
      }
      if (p.olho === 'tonto' || p.olho === 'arregalado') olhos(b, p, 2.4, 10, -0.5, 1.7, PRETO);
      const k = p.boca === 'reta';
      b(-0.65, 9.7, -0.95, 1.3, 0.35, 0.2, '#f58a7c');
      if (k) b(-0.7, 9.1, -0.95, 1.4, 0.35, 0.2, PRETO);
      else { const g = p.boca === 'aberta' ? 0.3 : 0; b(-1.6, 9.4, -0.95, 0.4, 0.35, 0.2, '#5a2c2c'); b(1.2, 9.4, -0.95, 0.4, 0.35, 0.2, '#5a2c2c'); b(-1.2, 9.05, -0.95, 2.4, 0.4, 0.2, '#7c302e'); b(-1.1, 8.3 - g, -0.95, 2.2, 0.75 + g, 0.2, '#c2504a'); b(-0.75, 7.8 - g, -0.95, 1.5, 0.5, 0.2, '#c2504a'); b(-0.65, 7.95 - g, -1, 1.3, 0.75, 0.05, '#f2786c'); }
    },
  };
  // ----- Masc. B: cinza de orelhas caídas, óculos, casaco verde e livro -----
  const VERDE = '#3d5f4a', VERDE2 = '#345140', LIVRO = '#a8463c';
  function fechado(b, s, p) { // livro fechado na mão que sobrou
    const x = s < 0 ? -5.5 : 2.9, y = 2.2 + (p.senta ? 0.4 : 0);
    b(x, y, -1.5, 2.6, 3.2, 0.25, LIVRO); b(x + 0.1, y + 0.15, -1.25, 2.4, 2.9, 0.6, '#f6ecdc'); b(x, y, -0.65, 2.6, 3.2, 0.25, '#8a372f');
    b(s < 0 ? -4.4 : 3.4, y + 1, -1.9, 1.3, 1.5, 0.4, '#efe4ea');
  }
  const BM = {
    pe: '#f6e8ea', perna: '#4b4650', manga: VERDE, pata: '#efe4ea', orelha: '#b1a2af', orelha2: '#a797a5', logo: '#a8463c',
    corpo(b, p) {
      b(-1.5, 2.1, 0.1, 3, 5.9, 3.4, '#b9a6b6');
      b(-3.6, 4.6, -0.1, 2.1, 3.1, 3.8, VERDE); b(-4.1, 2.1, -0.3, 2.6, 2.5, 4.1, VERDE2); b(1.5, 4.6, -0.1, 2.5, 3.2, 3.8, VERDE); b(1.5, 2.1, -0.3, 3.2, 2.5, 4.2, VERDE2);
      b(-2.5, 7, -0.5, 1.1, 0.9, 0.4, '#f1e6ec'); b(1.3, 7, -0.5, 1, 0.9, 0.4, '#f1e6ec'); b(-1.4, 6.4, -0.3, 0.6, 1, 0.4, '#f1e6ec'); b(0.7, 6.4, -0.3, 0.6, 1, 0.4, '#f1e6ec');
      if (!p.prop && !p.be && !p.bd) {
        b.em(0, Math.max(0, p.bob) - (p.senta ? 0.1 : 0), 0);
        b(-3, 2, -2.2, 3, 4.3, 0.3, LIVRO); b(0, 2, -2.2, 3, 4.3, 0.3, '#973c33'); b(-0.15, 1.9, -2.35, 0.3, 4.4, 0.15, '#7c2e28');
        b(-2.8, 2.2, -1.9, 1.5, 4.9, 0.9, '#f6e8d4'); b(-1.3, 2.2, -1.9, 1.3, 4.45, 0.9, '#dfccb4'); b(0, 2.2, -1.9, 1.3, 4.45, 0.9, '#dfccb4'); b(1.3, 2.2, -1.9, 1.5, 4.9, 0.9, '#f6e8d4');
        b(-4.9, 2.8, -2.2, 1.8, 2.4, 1.8, VERDE); b(3.1, 2.7, -2.2, 2.1, 2.6, 1.8, VERDE); b(-3.6, 3.3, -2.65, 1.2, 1.9, 0.4, '#efe4ea'); b(2.4, 3.3, -2.65, 1.2, 1.9, 0.4, '#efe4ea');
        b.em(0, (p.senta ? -1 : 0) + Math.max(0, p.bob), 0);
      } else if (p.be === 1 && p.bd === 1) { // na festa, ergue o livro
        if (p.olho === 'feliz') { const y = 10.1 + Math.abs(p.bey || 0); b(-6.6, y, -2.6, 2.7, 3.2, 0.3, LIVRO); b(-6.5, y + 0.15, -2.3, 2.5, 2.9, 0.6, '#f6ecdc'); b(-6.6, y, -1.7, 2.7, 3.2, 0.3, '#8a372f'); }
      } else if (!p.prop && !(p.be && p.bd)) fechado(b, p.be ? 1 : -1, p);
    },
    braco(b, s) { b(s < 0 ? -4.4 : 4, 4.8, 0.2, s < 0 ? 0.8 : 1.2, 2.2, 2.8, VERDE); },
    cabeca(b) {
      const P = '#bfb0bd';
      b(-3.6, 7.5, -0.6, 7.2, 0.5, 4.2, P); b(-4, 8, -0.6, 8, 0.7, 4.5, P); b(-4.4, 8.7, -0.6, 8.8, 3.9, 4.8, P); b(-3.9, 12.6, -0.6, 7.9, 1, 4.6, P); b(-2.6, 13.6, 0.4, 5.4, 0.5, 2.8, P);
    },
    rosto(b, p) {
      const O = '#20222e', LT = '#eadde6';
      b(-0.75, 10.9, -0.8, 1.5, 0.4, 0.2, O); b(3.95, 10.9, -0.8, 0.7, 0.4, 0.2, O); b(4.65, 10.9, -0.6, 0.15, 0.4, 1.2, O);
      for (const s of [-1, 1]) {
        const x = s < 0 ? -2.35 : 2.35;
        b(x - 1.6, 9.7, -0.9, 3.2, 0.4, 0.3, O); b(x - 1.6, 12.1, -0.9, 3.2, 0.4, 0.3, O); b(x - 1.6, 10.1, -0.9, 0.4, 2, 0.3, O); b(x + 1.2, 10.1, -0.9, 0.4, 2, 0.3, O);
        b(x - 1.2, 10.1, -0.7, 2.4, 2, 0.1, LT);
        const z = -0.85;
        if (p.olho === 'fechado') b(x - 0.8, 10.8, z, 1.6, 0.4, 0.1, PRETO);
        else if (p.olho === 'feliz') { b(x - 0.8, 10.5, z, 0.45, 0.7, 0.1, PRETO); b(x - 0.45, 11.2, z, 0.9, 0.45, 0.1, PRETO); b(x + 0.35, 10.5, z, 0.45, 0.7, 0.1, PRETO); }
        else if (p.olho === 'tonto') { b(x - 0.8, 10.85, z, 1.6, 0.45, 0.1, PRETO); b(x - 0.22, 10.3, z - 0.1, 0.45, 1.6, 0.1, PRETO); }
        else { const g = p.olho === 'arregalado' ? 0.35 : 0, px = x - 0.6 + g / 2 + p.lx * 0.4; b(px, 10.2 + g / 2, z, 1.2 - g, 1.8 - g, 0.1, PRETO); b(px + 0.3, 11.2 - g / 2 + p.ly * 0.35, z - 0.05, 0.3, 0.4, 0.05, '#ffffff'); }
      }
      focinho(b, p, 0, 8.9, -0.9, '#e58f8d', '#c06a68', '#d9605c', 1);
    },
  };
  return {
    af: { nome: 'Fem. A', topo: 15.2, larg: 13, acento: '#f8dfcd', f: (p, t) => coelho(p, t, AF) },
    am: { nome: 'Masc. A', topo: 20.2, larg: 12, acento: '#7e5038', f: (p, t) => coelho(p, t, AM) },
    bf: { nome: 'Fem. B', topo: 20.2, larg: 12, acento: '#f3d4bc', f: (p, t) => coelho(p, t, BF) },
    bm: { nome: 'Masc. B', topo: 15.2, larg: 13, acento: LIVRO, f: (p, t) => coelho(p, t, BM) },
  };
});
