// Cachorros da ficha: cocker, corgi, samoieda e dachshund. Rig próprio de quatro patas, de pé ou sentado.
PetModelos.registra('cachorro', ({ mk, note, extras }) => {
  const PRETO = '#1b1b2a', LING = '#f0737c', LING2 = '#cf4f60', BRANCO = '#ffffff';

  // ----- rosto: o.fx centro dos olhos, o.ex distância, o.ey base, o.zf plano; o.nx/o.ny focinho, o.zm plano dele -----
  function olhar(b, p, o) {
    const z = o.zf - 0.22, c = PRETO, d = 0.18, k = p.olho === 'feliz' && o.arco ? 0.2 : 0, g = o.linha || c; // g: traço do olho fechado
    for (const s of [-1, 1]) {
      const x = o.fx + s * o.ex + p.lx * 0.3, y = o.ey + p.ly * 0.25;
      if (p.olho === 'tonto') [[-0.8, 0], [0.35, 0], [-0.23, 0.5], [-0.8, 1], [0.35, 1]].forEach(([dx, dy]) => b(x + dx, y + dy, z, 0.46, 0.5, d, g));
      else if (p.olho === 'arregalado') {
        if (!o.arco) b(x - 0.95, y - 0.3, z, 1.9, 2.4, d, BRANCO);
        b(x - 0.65, y - 0.1, z - 0.2, 1.3, 2, 0.15, c); b(x + 0.05, y + 1.05, z - 0.35, 0.45, 0.6, 0.1, BRANCO);
      } else if (p.olho === 'fechado') {
        if (o.arco) { b(x - 0.85, y + 0.4, z, 0.4, 0.45, d, c); b(x - 0.45, y + 0.1, z, 0.9, 0.4, d, c); b(x + 0.45, y + 0.4, z, 0.4, 0.45, d, c); }
        else { b(x - 0.9, y + 0.45, z, 1.8, 0.5, d, g); if (o.linha) { b(x - 0.9, y + 0.95, z, 0.4, 0.3, d, g); b(x + 0.5, y + 0.95, z, 0.4, 0.3, d, g); } }
      } else if (p.olho === 'feliz' || o.arco) { // feliz de verdade: arco maior e mais alto
        b(x - 0.85 - k, y + 0.1 + k, z, 0.42, 0.75 + k, d, g); b(x - 0.45 - k, y + 0.75 + k * 2, z, 0.9 + k * 2, 0.42, d, g); b(x + 0.43 + k, y + 0.1 + k, z, 0.42, 0.75 + k, d, g);
      } else { b(x - 0.55, y, z, 1.1, 1.9, d, c); b(x + 0.25, y + 0.85, z - 0.12, 0.28, 0.75, 0.1, BRANCO); }
    }
  }
  function focinho(b, p, o) {
    const x = o.nx, y = o.ny, z = o.zm - 0.22, d = 0.18, c = PRETO, L = o.labio, e = 0.3;
    b(x - 0.45, y - 0.3, o.zm - 0.32, 0.9, 0.3, 0.3, c); b(x - 0.75, y, o.zm - 0.42, 1.5, 0.75, 0.4, c);
    b(x - 0.55, y + 0.5, o.zm - 0.5, 0.5, 0.16, 0.08, '#5a5a70');
    const yb = y - 1.35;
    b(x - 0.13, yb + 0.3, z, 0.26, 0.72, d, c);
    if (p.boca === 'reta') { b(x - 0.85, yb, z, 1.7, e, d, c); return; }
    const A = p.boca === 'aberta', k = L === 'w' ? 0 : 0.3;
    b(x - 0.85 - k, yb, z, 0.75 + k, e, d, c); b(x - 1.15 - k, yb + e, z, e, 0.36, d, c);
    b(x + 0.1, yb, z, 0.75 + k, e, d, c); b(x + 0.85 + k, yb + e, z, e, 0.36, d, c);
    if (L === 'w') { if (A) { b(x - 0.65, yb - 0.95, z, 1.3, 0.95, d, c); b(x - 0.4, yb - 0.9, z - 0.12, 0.8, 0.5, 0.1, LING); } }
    else if (L === 'lingua') { const q = A ? 0.45 : 0; b(x - 0.8 - q / 2, yb - 0.45 - q, z, 1.9 + q, 0.45 + q, d, c); b(x - 0.7, yb - 1.45 - q, z - 0.3, 1.5, 1.35, 0.28, LING); b(x - 0.45, yb - 1.75 - q, z - 0.3, 1, 0.3, 0.28, LING); b(x, yb - 0.95 - q, z - 0.4, 0.16, 0.75, 0.1, LING2); }
    else { const q = A ? 0.45 : 0; b(x - 0.95, yb - 0.6, z, 2.05, 0.6, d, c); b(x - 0.7, yb - 1.2 - q, z, 1.7, 0.6 + q, d, c); b(x - 0.2, yb - 1.55 - q, z, 1, 0.35, d, LING); b(x - 0.35, yb - 1.2 - q, z - 0.12, 1.3, 0.85 + q / 2, 0.1, LING); }
  }

  // ----- corpo: o.c pelo, o.f flanco, o.p pata, o.s sombra; frente do peito em z 1 -----
  function cao(p, t, o) {
    const b = mk(), by = Math.max(0, p.bob), ar = p.pe < 0 && p.pd < 0, anda = !ar && p.pe + p.pd > 0;
    const maos = p.be && p.bd, sentado = p.senta || ar || maos || (o.sentado && !anda), beira = p.senta && p.beira;
    const ab = p.olho === 'feliz' ? (Math.sin(t * 14) + 1) * 0.16 : 0, X = o.x0, W = o.w, XD = X + W; // peito
    const pl = Math.max(0, Math.min(1.4, p.pe)), pr = Math.max(0, Math.min(1.4, p.pd)), LW = o.lw;
    const chao = (x, z, w, h, d, c) => b(x, -by, z, w, h + by, d, c); // caixa que sobe com o corpo sem sair do chão
    const px = [X + 0.1, XD - LW - 0.1];
    // patas da frente
    [[px[0], p.be, p.bey, pl, -1], [px[1], p.bd, p.bdy, pr, 1]].forEach(([x, m, dy, l, s], i) => {
      const e = Math.abs(dy || 0);
      b.em(0, by, 0);
      if (m === 1) { const xx = s < 0 ? o.ax[0] : o.ax[1]; const a0 = s < 0 ? xx : XD - 0.3, a1 = s < 0 ? X + 0.3 : xx + LW - 0.4; b(a0, 4.7, -3, a1 - a0, 1.3, 3.1, o.erg || o.perna); b(xx, 6, -3, LW - 0.4, 3.1 + e, 1.4, o.erg || o.perna); b(xx - 0.2, 9.1 + e, -3.1, LW, 1.7, 1.5, o.p); } // ombro + braço
      else if (m === 2 && p.prop) { const y = (beira ? 4.9 : 4.2) + e * 0.7; b(x, y, -1.6, LW, 1.4, 0.9, o.perna); b(x, y, -3, LW, 1.4, 1.4, o.p); }
      else if (m === 2) { b(x - 0.1, 3.1, -1.4, LW - 0.1, 2.2, 0.7, o.erg || o.perna); b(x - 0.8, 4.9, -2.8, LW, 1.9, 1.4, o.pq || o.p); } // pata no queixo
      else if (beira) { b(x, 1.9, 0, LW, o.hb, 0.9, o.perna); b(x, 1.9, -1.6, LW, 1.3, 0.95, o.p); }
      else {
        b.em(0, 0, 0);
        b(x, l, -0.2, LW, o.hp, anda ? 1.2 : sentado ? 1.7 : 2.6, o.p); b(x + 0.1, o.hp + l, 0.1, LW - 0.2, Math.max(0.2, o.hl - o.hp + by - l), 0.9, o.perna);
      }
    });
    b.em(0, by, 0);
    if (beira) [X - 0.1, XD - 2.1].forEach((x) => { b(x, 0, -1.6, 2.2, 1.9, 2.4, o.c); b(x, -2.2, -1.6, 2.2, 2.2, 1.5, o.c, 1); b(x, -3.3, -2.1, 2.2, 1.1, 2, o.p, 1); });
    else if (ar) [[X, p.pe], [XD - LW, p.pd]].forEach(([x, l]) => { b(x, 0.4 + l, 0.6, LW, 0.6 - l, 2.4, o.c); b(x, -0.9 + l, 0.2, LW, 1.3, 2.8, o.p); });
    else if (maos) [X - 0.3, XD - 1.9].forEach((x) => b(x, -by, -1, 2.2, p.prop ? 1.3 : 1.7, 1.9, o.p));
    // tronco
    if (sentado) {
      chaoOu(b, ar, chao, X + 0.4, 1.6, W - 0.8, 2.2, 3, ar ? o.f : o.s);
      b(X, 2.2, 1, W, o.col - 2.2, 4, o.c);
      b(XD, 3.9, 2, ar ? 1.2 : 1.8, 1.1, 3.4, o.f); if (!ar) b(XD + 1.8, 3.9, 2.4, 1.4, 0.5, 3, o.f);
      if (!ar) {
        chao(XD, 2, 0.9, 3.9, 3.4, o.f); chao(XD + 0.9, 1.3, 3.2, 3.2, 3.8, o.coxa); b(XD + 1.3, 3.2, 1.5, 2.3, 0.7, 3.4, o.coxa);
        if (!beira) chao(XD + o.pe2[0], 0.1, o.pe2[1], o.pe2[2], 1.2, o.p);
      } else { b(XD, 1.4, 2, 3.9, 2.5, 3.4, o.f); }
    } else {
      b(X, o.bar, 1, W, o.col - o.bar, 4.2, o.c);
      const FD = XD + o.fl;
      b(XD, o.bar, 1.6, o.fl, o.alto - o.bar, 4.4, o.f); if (o.dorso) o.dorso(b, XD, FD);
      b(XD + 0.2, o.bar - 0.5, 2, o.fl - 2.8, 0.5, 2.6, o.ventre);
      b.em(0, 0, 0);
      b(FD - 2.6, pr, 1.1, 2.6, Math.min(o.hp, o.bar + by - pr), 2.4, o.p); if (o.bar - o.hp + by - pr > 0.1) b(FD - 2.5, o.hp + pr, 1.3, 2.4, o.bar - o.hp + by - pr, 2, o.f);
      b(XD + 0.5, pl, 4, 1.8, o.bar - 0.6 + by - pl, 1.4, o.s);
      b(X + 0.2, 0, 4, 1.6, o.bar, 1.2, o.s);
      b.em(0, by, 0);
    }
    o.lenco(b, sentado, XD);
    b.em(ab, by, 0); o.rabo(b, sentado, ar ? XD + 3.9 : sentado ? XD + 4.2 : XD + o.fl);
    b.em(0, by, 0); o.cabeca(b, p);
    olhar(b, p, o); focinho(b, p, o);
    extras(b, p, o.topo, t);
    if (p.prop) note(b, beira ? 2 : 1.3, -4, o.logo, 1);
    return b.L;
  }
  function chaoOu(b, ar, chao, x, z, w, h, d, c) { if (ar) b(x, 1, z, w, h - 1, d, c); else chao(x, z, w, h, d, c); }

  // ----- Fem. A: cocker caramelo -----
  const CK = '#f2b386', CKE = '#db8752', CKE2 = '#cf7a47', CKE3 = '#e59661', CKL = '#fbd0ac', VERM = '#c93f45';
  const COCKER = {
    sentado: true, x0: -3.5, w: 5.6, lw: 2.2, hp: 1.3, hl: 4.2, bar: 2.4, col: 5.9, alto: 5, fl: 4.4, pe2: [0.5, 2, 1.3], hb: 2.4, ax: [-6.7, 4.2],
    c: CK, f: '#e6a576', coxa: '#efb085', p: CKL, perna: '#f5ba8f', s: '#c98d60', ventre: '#d49263', topo: 15.2, logo: VERM,
    fx: -1.1, ex: 2.1, ey: 10.3, zf: -1, arco: true, nx: -1.3, ny: 9.8, zm: -1, labio: 'w',
    lenco(b) {
      b(-3.8, 5.9, 0.4, 6.2, 1.5, 4.8, VERM); b(-3.4, 5.1, 0.1, 5.4, 0.8, 0.8, VERM); b(-2.8, 4.3, -0.1, 4, 0.8, 0.9, VERM); b(-2, 3.5, -0.6, 2.4, 1.1, 0.35, VERM);
      b(-2.6, 5, -0.35, 1.5, 1, 0.2, VERM); b(-0.5, 5, -0.35, 1.5, 1, 0.2, VERM);
    },
    rabo(b, s, x) { const y = s ? 0 : 1.8, z = s ? 2.4 : 3.2, w = s ? 2 : 1.4; if (!s) x += 0.35; b(x, y + 0.6, z, w, 1.6, 1.5, '#e6a576'); b(x + 0.7, y + 2.2, z, w, 2, 1.5, '#eeb083'); b(x + 0.7, y + 4.2, z, w - 0.4, 1.1, 1.4, CKL); },
    cabeca(b) {
      b(-4, 7.4, -0.8, 6.4, 0.6, 5.6, CK); b(-4.6, 8, -1, 7.5, 5.3, 6, CK); b(-4.1, 13.3, -0.8, 6.5, 0.9, 5.4, '#f5b88c'); b(-2.6, 14.2, 0.4, 3.6, 0.5, 3.8, CK);
      b(-3.6, 12.6, -1.15, 1, 0.5, 0.15, '#f5bd93'); b(0.7, 12.6, -1.15, 1, 0.5, 0.15, '#f5bd93'); b(2.4, 13.3, 0.2, 0.7, 0.6, 3.6, '#f5b88c');
      // orelhas volumosas: presas no alto e abrindo embaixo
      b(-5.4, 11, 1, 0.8, 2, 3, CKE2); b(-6.4, 9.2, 0.8, 1.8, 1.8, 3, CKE); b(-7.6, 6, 0.4, 3, 3.2, 3, CKE); b(-6.8, 5, 0.6, 2.2, 1, 2.4, CKE2); b(-8.1, 6.5, 0.8, 0.5, 1.8, 2, CKE2);
      b(2.9, 10.9, 1.2, 2.4, 2.2, 3, CKE); b(5.3, 10.9, 1.8, 0.8, 1.4, 2.2, CKE2); b(2.9, 8.8, 0.8, 3.8, 2.1, 3.2, CKE); b(2.9, 5.7, 0.2, 4.6, 3.1, 3.2, CKE); b(7.5, 6.3, 0.8, 0.6, 2, 2.2, CKE2); b(3.2, 5, 0.5, 3.3, 0.7, 2.4, CKE2); b(6.7, 8.8, 1.2, 0.6, 1.2, 2.2, CKE2);
      b(3.4, 7, 0.02, 1.1, 1, 0.18, CKE3); b(4.5, 7, 0.02, 0.6, 0.6, 0.18, CKE3); b(4.9, 9.7, 0.62, 1, 0.7, 0.18, CKE3); b(-7.2, 7.8, 0.22, 0.8, 0.8, 0.18, CKE3);
    },
  };

  // ----- Masc. A: corgi -----
  const CO = '#eba03a', COF = '#dd9130', CB = '#fff3e6', ROSA = '#ffc9cf', NAVY = '#2c3660';
  const CORGI = {
    x0: -4.4, w: 6.6, lw: 2.7, hp: 1.7, hl: 3.8, bar: 2.5, col: 7, alto: 6.8, fl: 5, pe2: [0.5, 2.4, 1.4], hb: 2, ax: [-8.2, 4.7],
    c: CO, f: COF, coxa: COF, p: CB, pq: '#ead8ca', perna: '#e89a35', erg: '#d58a2c', s: '#b9a6b4', ventre: CB, topo: 17, logo: '#ff9a2e',
    fx: -1.6, ex: 2.35, ey: 10.75, zf: -0.8, nx: -2, ny: 10, zm: -1.4, labio: 'lingua',
    lenco(b, s, XD) {
      b(-4.8, 3.9, 0.3, 7.1, 2, 0.7, NAVY); b(-3.7, 3.1, -0.6, 4.9, 1.1, 0.35, NAVY); b(-2.8, 2.4, -0.6, 3.1, 0.7, 0.35, NAVY);
      b(-4.1, 5.9, 0.7, 4.8, 1.1, 0.3, CB); b(-3.6, 5.1, 0.1, 3.5, 0.8, 0.2, CB); b(-2.9, 4.4, 0.1, 2, 0.7, 0.2, CB); b(-2, 3.3, -0.75, 1, 0.8, 0.15, '#e7e3f0');
      if (!s) { b(XD, 4.1, 1.2, 1.2, 1.9, 0.4, NAVY); b(XD + 1.2, 4.6, 1.2, 1.5, 2, 0.4, NAVY); b(XD + 1.2, 6.8, 1.4, 1.5, 0.3, 4.4, NAVY); } else b(XD, 4.6, 1, 0.6, 1.4, 1, NAVY);
    },
    rabo(b, s, x) { const y = s ? 0.8 : 5; b(x, y, 3, 1.4, 2.2, 1.6, COF); b(x - (s ? 0 : 0.4), y + 2.2, 3, 1.7, 0.8, 1.6, CO); b(x - (s ? 0.1 : 0.6), y + 3, 3, 1.7, 1.8, 1.5, CB); },
    cabeca(b) {
      b(-5, 7, -1.1, 6.9, 0.6, 2, CB); b(-6.3, 7.6, -1.4, 9.3, 2.5, 2, CB); b(-3.6, 10.1, -1.2, 3.4, 0.4, 0.4, CB);
      b(-5.6, 7.2, 0.9, 8.8, 3, 3.6, COF); b(-5.7, 10.2, -0.8, 9, 3.4, 5.4, CO); b(3.3, 8.2, 1, 0.8, 4.4, 3, COF);
      b(-2.6, 10.6, -1, 2, 3, 0.2, CB); b(-6.2, 10.3, -0.4, 0.5, 1.4, 2, CO);
      b(-5.2, 13.6, -0.6, 2.6, 0.7, 4.8, CO); b(-2.6, 13.6, -0.8, 2, 0.7, 5, CB); b(-0.6, 13.6, -0.6, 3.4, 0.7, 4.8, CO);
      // orelhas em pé
      b(-5.5, 14.3, 1, 3.9, 1.3, 2, CO); b(-5.1, 15.6, 1, 3.3, 1.1, 2, CO); b(-4.5, 16.7, 1, 2.2, 0.7, 1.8, CO); b(-4.6, 14.4, 0.8, 1.8, 1.7, 0.2, ROSA);
      b(-0.2, 14.3, 1, 4.1, 1.1, 2, CO); b(0.6, 15.4, 1, 4, 1.2, 2, CO); b(1.5, 16.6, 1, 3.1, 1.1, 1.8, CO); b(0.9, 14.5, 0.8, 2, 0.9, 0.2, ROSA); b(1.5, 15.4, 0.8, 2, 1.3, 0.2, ROSA);
    },
  };

  // ----- Fem. B: samoieda branca -----
  const SA = '#fbeeea', SAB = '#fff8f4', SAF = '#f0e2de', SAG = '#f3e4e2', AZUL = '#2f5fa8';
  const SAMOIEDA = {
    x0: -5.1, w: 7.5, lw: 2.7, hp: 1.5, hl: 4, bar: 2.5, col: 7, alto: 7, fl: 4.4, pe2: [0.5, 2.4, 1.3], hb: 2.6, ax: [-8.6, 4.4],
    c: SA, f: SAF, coxa: SAF, p: '#e6d6e8', perna: SA, erg: '#e9d9d8', s: '#b7a4bb', ventre: '#d9cad6', topo: 17, logo: AZUL,
    fx: -2.2, ex: 2.05, ey: 11.1, zf: -1.2, arco: true, nx: -2.4, ny: 10.4, zm: -1.2, labio: 'riso',
    lenco(b, s, XD) {
      b(-5.5, 5.4, 0.2, 8, 1.6, 0.8, AZUL); b(-4.6, 4.8, 0, 6.2, 0.6, 0.9, AZUL); b(-3.8, 3.4, -0.6, 4.2, 1.7, 0.35, AZUL); b(-3.2, 2.7, -0.6, 3, 0.7, 0.35, AZUL);
      b(-4.6, 5.4, 0, 6.2, 0.9, 0.2, AZUL);
      if (!s) { b(XD, 5.4, 1.1, 1.4, 1.6, 0.5, AZUL); b(XD + 1.4, 6, 1.1, 0.8, 1.4, 0.5, AZUL); } else b(XD, 5.6, 1, 0.7, 1.4, 3.6, AZUL);
      b(-5.8, 2.8, 1.4, 0.7, 2.6, 2.4, SA);
    },
    dorso(b, XD, FD) { b(XD, 7, 2, 3, 0.6, 3.6, SA); b(XD + 3, 7, 2.4, 1.4, 1, 2.6, SA); b(FD, 3, 2.2, 0.5, 2.5, 3, SAF); b(XD + 2.9, 2.9, 1.42, 1.5, 0.5, 0.18, SAG); },
    rabo(b, s, x) {
      const y = s ? -3.6 : 0, k = s ? 0.9 : 1.2; x -= k; // rabo enrolado e fofo, em degraus
      b(x + k, y + 5.6, 3.2, 2.8 - k, 2.6, 2, SAF); b(x - 1.2, y + 8.2, 3, 4, 2.8, 2.2, SA); b(x - 1, y + 11, 3.1, 3.2, 1.2, 2, SAB); b(x - 0.4, y + 12.2, 3.2, 2, 0.9, 1.8, SAB); b(x + k + 0.1, y + 7.4, 2.6, 3 - k, 2.3, 0.4, SAB); b(x + 2.8, y + 7, 3, 0.5, 2.8, 1.5, SA);
    },
    cabeca(b) {
      b(-5.2, 7, -1, 6.5, 0.7, 5, SA); b(-6.3, 7.7, -1.2, 8.6, 1.3, 5.6, SA); b(-7.3, 9, -1.2, 10, 2, 4.4, SA); b(-6.7, 11, -1.2, 9, 2.2, 5.4, SA); b(-6, 13.2, -1.1, 7.8, 1.1, 5.2, SA); b(-3.3, 14.3, -0.8, 2.6, 0.4, 4.4, SAB);
      // tufos do lado
      b(2.3, 7.7, 0.4, 1.1, 1.3, 3.8, SA); b(2.7, 9, 0.4, 1.6, 2, 3.8, SAB); b(2.3, 11, 0.2, 1.3, 1.6, 4, SA); b(1.8, 13.2, 0.2, 1, 0.8, 3.8, SA); b(4.3, 8.4, 1, 0.8, 2.2, 2, SA); b(2.3, 12.6, 0.4, 0.6, 0.6, 3.6, SA); b(3.6, 11, 1, 0.5, 1, 2.6, SA);
      // orelhinhas
      b(-5.7, 14.3, 0.2, 2.4, 1.5, 1.8, SA); b(-5.4, 15.8, 0.3, 1.9, 0.8, 1.7, SAB); b(-5.1, 14.4, 0, 1.05, 1.15, 0.2, '#f58f98');
      b(-0.7, 14.3, 0.2, 2.5, 1.5, 1.8, SA); b(-0.2, 15.8, 0.3, 1.9, 0.8, 1.7, SAB); b(0, 14.4, 0, 1.1, 1.15, 0.2, '#f58f98');
    },
  };

  // ----- Masc. B: preto e caramelo -----
  const PR = '#4f4957', PRE = '#58525f', PRE2 = '#49434f', CA = '#eea95f', VERDE = '#3f8c73';
  const PRETINHO = {
    sentado: true, x0: -3.8, w: 6.2, lw: 2.3, hp: 2.2, hl: 3.8, bar: 2.5, col: 5.8, alto: 6, fl: 4.6, pe2: [1, 3, 1.4], hb: 1.9, ax: [-7.1, 4.3],
    c: PR, f: '#484250', coxa: '#544d5c', p: CA, pq: '#dd9850', perna: '#544e5c', s: '#38323f', ventre: '#8f5e33', topo: 16, logo: VERDE, linha: '#131220',
    fx: -1.3, ex: 2.1, ey: 11.35, zf: -1, nx: -1.6, ny: 10.3, zm: -1.35, labio: 'lingua',
    lenco(b, s, XD) {
      b(-2.8, 5.8, 0.8, 3.4, 1.5, 0.2, CA); b(-3.6, 5.8, 1, 5.8, 1.5, 4, PR);
      b(-4.3, 4.4, 0.3, 7, 1.6, 0.5, VERDE); b(-2.5, 5.2, 0.15, 2.8, 0.8, 0.15, CA); b(-1.9, 4.7, 0.15, 1.6, 0.5, 0.15, CA); b(-3.2, 3.8, 0, 4.8, 0.6, 0.8, VERDE); b(-2.4, 3, -0.6, 3, 1.1, 0.35, VERDE); b(-1.7, 2.3, -0.6, 1.6, 0.7, 0.35, VERDE);
      if (s) { b(XD, 5, 1.2, 2.2, 1.2, 3.4, VERDE); b(XD, 4, 1.2, 1.9, 1, 0.7, VERDE); } else { b(XD, 4.3, 1.2, 1.3, 1.9, 0.4, VERDE); b(XD + 1.3, 4.8, 1.2, 1.2, 1.4, 0.4, VERDE); }
    },
    rabo(b, s, x) { const y = s ? 1.4 : 3.4; b(x, y + 1.3, 3, 1.4, 1.9, 1.5, PRE2); b(x + 0.3, y + 3.2, 3, 1.7, 1.5, 1.5, PRE); b(x + 0.5, y + 4.7, 3, 1.5, 1.8, 1.4, PRE); },
    cabeca(b) {
      b(-4.6, 7.4, -0.9, 6.6, 0.6, 5.2, CA); b(-5.1, 8, -1.35, 7.5, 3, 2, CA); b(-5.1, 8, 0.65, 7.5, 3, 4.4, PR); b(-5.1, 11, -1, 7.5, 3.6, 6, PR);
      b(-4.6, 14.6, -0.8, 6.6, 0.7, 5.4, PRE); b(-3, 15.3, 0.2, 3.8, 0.6, 4, PR);
      b(-4.2, 13.5, -1.18, 1.3, 1, 0.18, CA); b(-4.7, 13.5, -1.18, 0.5, 0.5, 0.18, CA); b(0.3, 13.5, -1.18, 1.3, 1, 0.18, CA); b(1.6, 13.6, -1.18, 0.5, 0.5, 0.18, CA);
      // orelhas
      b(-6.2, 11.4, 1, 1.1, 2.4, 3, PRE2); b(-7.2, 9.4, 0.8, 2.1, 2, 3, PRE); b(-7.9, 6.9, 0.6, 2.8, 2.5, 3, PRE); b(-7.2, 6.1, 0.8, 2.1, 0.8, 2.4, PRE2);
      b(2.4, 12.2, 1, 2.2, 1.9, 3, PRE); b(4.6, 12.2, 1.6, 0.9, 1.2, 2.2, PRE2); b(2.4, 9.8, 0.6, 3.6, 2.4, 3.2, PRE); b(6, 9.8, 1, 0.6, 1.6, 2.2, PRE2); b(2.4, 7, 0.2, 4.3, 2.8, 3.4, PRE); b(2.9, 6.2, 0.4, 3.1, 0.8, 2.6, PRE2); b(6.7, 7.6, 0.8, 0.6, 2, 2.2, PRE2);
    },
  };

  return {
    af: { nome: 'Fem. A', topo: 15, larg: 14, acento: VERM, f: (p, t) => cao(p, t, COCKER) },
    am: { nome: 'Masc. A', topo: 17.2, larg: 13.5, acento: NAVY, f: (p, t) => cao(p, t, CORGI) },
    bf: { nome: 'Fem. B', topo: 17.2, larg: 14, acento: AZUL, f: (p, t) => cao(p, t, SAMOIEDA) },
    bm: { nome: 'Masc. B', topo: 16, larg: 14, acento: VERDE, f: (p, t) => cao(p, t, PRETINHO) },
  };
});
