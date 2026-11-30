// Gatos da ficha: rig próprio, sentado de frente com o rabo à direita. Deita nas poses sentadas e fica nas quatro patas ao andar.
PetModelos.registra('gato', ({ mk, note, extras }) => {
  const CX = -2; // centro do rosto
  const ZF = -1; // z dos detalhes colados no rosto

  // ----- rosto -----
  // Olhos comuns a todos; devolve false quando o estado é o da ficha ('aberto').
  function olhoComum(b, p, x, y, s, o) {
    const c = o.traco, z = ZF - 0.2;
    if (p.olho === 'fechado') { b(x - 1.05, y - 0.05, z, 0.5, 0.5, 0.2, c); b(x - 0.55, y - 0.4, z, 1.1, 0.45, 0.2, c); b(x + 0.55, y - 0.05, z, 0.5, 0.5, 0.2, c); return true; }
    if (p.olho === 'feliz') { b(x - 1.15, y - 0.5, z, 0.55, 0.9, 0.2, c); b(x - 0.6, y + 0.4, z, 1.2, 0.5, 0.2, c); b(x + 0.6, y - 0.5, z, 0.55, 0.9, 0.2, c); return true; }
    if (p.olho === 'tonto') { for (const [i, j] of [[-1, 1], [1, 1], [0, 0], [-1, -1], [1, -1]]) b(x - 0.3 + i * 0.6, y - 0.3 + j * 0.6, z, 0.6, 0.6, 0.2, c); return true; }
    if (p.olho === 'arregalado') { b(x - 1.15, y - 1.15, z + 0.08, 2.3, 2.5, 0.12, o.branco || '#ffffff'); b(x - 0.85, y - 0.8, z, 1.7, 1.9, 0.08, o.iris); b(x - 0.45, y - 0.5, z - 0.15, 0.9, 1.3, 0.15, '#17151c'); b(x + 0.15, y + 0.45, z - 0.3, 0.45, 0.45, 0.15, '#ffffff'); return true; }
    return false;
  }
  // Focinho: nariz e boca em "w".
  function focinho(b, p, y, o) {
    const c = o.boca, z = ZF - 0.2;
    b(CX - 0.55, y, z, 1.1, 0.4, 0.2, o.nariz); b(CX - 0.25, y - 0.3, z, 0.5, 0.3, 0.2, o.nariz);
    if (p.boca === 'aberta') { b(CX - 0.85, y - 1.5, z, 1.7, 1.2, 0.2, '#7c2230'); b(CX - 0.5, y - 1.5, z - 0.15, 1, 0.5, 0.15, '#ff8f9c'); }
    else if (p.boca === 'reta') b(CX - 0.75, y - 0.75, z, 1.5, 0.32, 0.2, c);
    else { b(CX - 0.14, y - 0.6, z, 0.28, 0.3, 0.2, c); for (const s of [-1, 1]) { b(s < 0 ? CX - 0.84 : CX + 0.14, y - 0.88, z, 0.7, 0.28, 0.2, c); b(s < 0 ? CX - 1.12 : CX + 0.84, y - 0.6, z, 0.28, 0.32, 0.2, c); } }
  }
  // Orelha em degraus; lado -1 esquerda, 1 direita (a borda de fora é quase reta).
  function orelha(b, lado, fora, y, c, rosa, deg, pk, zo) {
    let yy = y; zo = zo || 0.8;
    deg.forEach(([w, h], i) => { const r = lado < 0 ? i * 0.18 : 0; b(lado < 0 ? fora + r : fora - w, yy, zo, w, h, 2.2, c); yy += h; });
    yy = y + 0.12;
    pk.forEach(([w, h, f]) => { b(lado < 0 ? fora + f : fora - f - w, yy, zo - 0.15, w, h, 0.15, rosa); yy += h; });
  }
  const DEG = [[3.4, 0.8], [2.9, 0.7], [2.3, 0.7], [1.7, 0.65], [1.1, 0.6]], PK = [[1.9, 0.85, 0.65], [1.5, 0.6, 0.7], [0.9, 0.6, 0.75]];

  // ----- corpo -----
  function gato(p, t, o) {
    const b = mk(), by = Math.max(0, p.bob), deita = p.senta, anda = !deita && !p.be && !p.bd && (p.pe > 0 || p.pd > 0);
    const { x, w, lw, pata, perna } = o, dy = deita ? -2.5 : 0, alt = 3.4 + dy + by, erguido = p.be === 1 || p.bd === 1;
    const xe = x + o.ab, xd = x + w - lw - o.ab, dir = o.dir;
    // patas da frente
    [[xe, p.be, p.bey, p.pe, -1], [xd, p.bd, p.bdy, p.pd, 1]].forEach(([px, m, ey, l, s], i) => {
      const c = perna[i], e = Math.abs(ey || 0);
      if (m === 1) { // erguida ao lado do rosto
        const ax = s < 0 ? o.rosto[0] - 1.9 : o.rosto[1] + 0.2, ay = 4.2 + dy + by, jx = s < 0 ? ax : x + w;
        b(jx, ay, 0.2, s < 0 ? x - ax : ax + 1.7 - jx, 1.5, 1.4, c); b(ax, ay + 1.5, 0.2, 1.7, 2.9 + e, 1.4, c);
        b(ax - 0.1, ay + 4.4 + e, 0, 1.9, 1.6, 1.6, pata); b(ax + 0.45, ay + 4.9 + e, -0.15, 0.8, 0.65, 0.15, '#f48f95');
      } else if (m === 2 && deita) { const ax = s < 0 ? CX - 5.3 : CX + 3.6; b(ax, 2 + e, -2.6, 1.7, 1.4, 2.4, c); b(ax, 2 + e, -3.8, 1.7, 1.4, 1.2, pata); } // no teclado
      else if (m === 2) { b(s < 0 ? CX - 3.4 : CX + 1.6, 4 + by, -2.6, 1.8, 2.6 + e, 1, c); b(s < 0 ? CX - 3.5 : CX + 1.5, 6.6 + by + e, -2.8, 2, 1.5, 1.15, pata); // no queixo
      } else if (deita && p.beira) { b(px, 0.1, -1.6, lw, 1.5, 1.4, c); b(px, -1.9, -1.6, lw, 2, 1.5, c, 1); b(px - 0.1, -3.1, -1.8, lw + 0.2, 1.2, 1.7, pata, 1); }
      else if (deita) { b(px, 0, -1.2, lw, 1.5, 1, c); b(px - 0.1, 0, -2.6, lw + 0.2, 1.4, 1.4, pata); }
      else { l = Math.min(1.4, Math.max(-0.8, l)); b(px, 1.3 + l, -0.6, lw, 2.1 + by - l, 1.6, c); b(px - 0.08, l, -0.8, lw + 0.16, 1.3, 1.8, pata); }
    });
    // barriga e peito
    if (!deita) b(x + 0.35, anda ? 2.4 : 0.2, 1, w - 0.7, alt - (anda ? 2.4 : 0.2), 1.6, erguido ? o.peito : o.sombra);
    b.em(0, by, 0);
    b(x, deita ? 0.1 - by : 3.4, 0, w, o.gola - (deita ? 0.1 - by : 3.4) + dy, 3, o.base);
    b.em(0, by + dy, 0);
    o.frente(b, p, deita);
    b.em(0, 0, 0);
    // traseiro
    if (anda) {
      b(x + 0.4, 2.5 + by, 3, w + 0.4, 3.2, 2.2, o.dorso); b(x + 0.8, 2.3 + by, 5.2, w + 0.9, 3.6, 2.4, o.dorso2);
      [[x + 1, p.pd], [x + w + 1.7 - lw, p.pe]].forEach(([px, l]) => { b(px, 1.2 + l, 5, lw, 1.1 + by - l, 0.2, o.dorso2); b(px, l, 5.3, lw, 2.3 + by - l, 2, o.coxa); b(px, l, 4.9, lw, 1.1, 0.4, pata); });
      b.em(o.rx - 1, 2.6 + by, 2.3);
    } else {
      const k = deita ? -1.5 : 0;
      b(x + 0.5, 0, 3, w - 0.2, 2.6, 2.1, o.baixo || o.dorso); b(x + 0.5, 2.6, 3, w - 0.2, Math.max(0.1, o.h1 - 2.6 + k * 1.6), 2.1, o.dorso); b(x + 0.9, 0, 5.1, w, o.h2 + k, 1.4, o.dorso2);
      o.anca(b, k, p);
      const l = Math.max(-0.8, Math.min(1, p.pe < 0 ? p.pe : 0));
      if (!(deita && p.beira)) b(dir, l, 0, o.pw, 1.2, 1.8, o.pata2);
      if (p.be === 1 && !(deita && p.beira)) b(x - 0.5, p.pd < 0 ? p.pd : 0, -0.7, o.pw, 1.2, 1.6, o.pata2);
      b.em(o.rx, k * 0.2, 0);
    }
    o.rabo(b, Math.sin(t * (anda ? 7 : 1.7)) * 0.28);
    b.em(0, by + dy, 0);
    o.cabeca(b, p);
    for (const s of [-1, 1]) o.olho(b, p, s);
    focinho(b, p, o.yn, o);
    // extras e notebook centrados no rosto
    const n = b.L.length; extras(b, p, o.topo + dy, t);
    if (p.prop) note(b, 1.1, -5, o.logo, 1);
    for (let i = n; i < b.L.length; i++) b.L[i][0] += CX;
    for (const c of b.L) c[0] -= 0.8;
    return b.L;
  }

  // ----- Fem. A: tricolor -----
  const W = '#fbeee2', N = '#4b4453', O = '#f0a033', V = '#b5434f', V2 = '#86303d', V3 = '#cb6a6c';
  const AF = {
    x: -4.4, w: 5.8, lw: 2.2, ab: 0.35, dir: 1.9, pw: 2.7, gola: 5.7, yn: 9.2, rx: 0, h1: 5.6, h2: 4.2, rosto: [-7, 3.15], baixo: '#d9c4b6', topo: 17.6, logo: '#b5434f',
    base: W, peito: W, sombra: '#d9c4b6', perna: [W, W], pata: '#fff6ec', pata2: '#fff6ec', dorso: O, dorso2: O, coxa: O,
    traco: '#2b2430', iris: '#5a3a22', nariz: '#ec6a68', boca: '#a8404a',
    frente(b, p, deita) {
      b(-4.6, 5.7, -0.4, 6.2, 1.5, 4.8, V); // fita do pescoço
      b(-5.4, 5, -1.5, 1, 2.2, 0.7, V); b(-4.4, 5.4, -1.5, 1.2, 1.5, 0.7, V); b(-3.2, 5.4, -1.75, 1.2, 1.4, 0.95, V); b(-2, 5.4, -1.5, 1.2, 1.5, 0.7, V); b(-0.8, 5, -1.5, 1, 2.2, 0.7, V); // laço
      b(-3.7, 5.4, -1.6, 0.5, 1.5, 0.1, V2); b(-2, 5.4, -1.6, 0.5, 1.5, 0.1, V2); b(-5.1, 6.4, -1.6, 1.4, 0.3, 0.1, V3); b(-1.3, 6.4, -1.6, 1.2, 0.3, 0.1, V3);
      if (!deita) { b(-4.4, 3.8, -1.4, 1.3, 1.6, 0.5, V); b(-5.1, 2.6, -1.4, 1.6, 1.2, 0.5, V); b(-2.1, 3.8, -1.4, 1.3, 1.6, 0.5, V); b(-1.6, 2.6, -1.4, 1.5, 1.2, 0.5, V); b(-3.1, 4, -1.3, 1, 1.4, 0.4, V2); b(-4.6, 2.6, -1.5, 0.35, 1.3, 0.1, V3); b(-1, 2.6, -1.5, 0.35, 1.3, 0.1, V3); }
    },
    anca(b, k) {
      b(1.7, 0, 1.8, 2.1, 3.9 + k, 3.2, W); b(3.8, 0, 1.8, 1.5, 1.3, 3.2, O); b(3.8, 1.3, 1.8, 1.5, 2.2 + k, 3.2, N); b(1.7, 3.9 + k, 2.6, 2.2, 0.9, 2.4, O); b(3.2, 1.6, 1.65, 0.6, 1.6 + k, 0.15, N);
    },
    rabo(b, s) {
      b(3.6, 0, 5.4, 3.6, 1.5, 1.6, O); b(5.4, 1.5, 5.4, 1.9, 1.7, 1.6, O); b(5.4 + s * 0.3, 3.2, 5.4, 1.9, 2.3, 1.6, N); b(5.4 + s * 0.6, 5.5, 5.4, 1.9, 2.2, 1.6, O); b(5.8 + s, 7.7, 5.4, 2.5, 0.9, 1.6, O); b(7.45 + s, 6.2, 5.4, 1.4, 1.5, 1.6, O);
    },
    cabeca(b) {
      b(-6.2, 7.2, -0.8, 8.4, 0.7, 5.6, W); b(-7, 7.9, -0.8, 10, 1.8, 6, W);
      b(-7, 9.7, -0.8, 4.3, 1.5, 6, W); b(-7, 11.2, -0.8, 4.3, 1.7, 6, N); b(-2.7, 9.7, -0.8, 1.8, 3.2, 6, W); b(-0.9, 9.7, -0.8, 3.9, 3.2, 6, O);
      b(-6.3, 12.9, -0.5, 3.9, 1, 5.5, N); b(-2.4, 12.9, -0.5, 1.2, 1, 5.5, W); b(-1.2, 12.9, -0.5, 3.8, 1, 5.5, O);
      b(-3.4, 11.2, ZF, 0.7, 1, 0.2, W); b(-4.2, 11.2, ZF, 0.8, 0.5, 0.2, W);
      b(-0.9, 9.7, ZF, 0.6, 1.8, 0.2, W); b(-0.3, 9.7, ZF, 2.2, 0.5, 0.2, W); // manchas em degrau
      orelha(b, -1, -6.2, 13.9, N, '#f58b84', DEG, PK); orelha(b, 1, 2.8, 13.9, O, '#f58b84', DEG, PK);
      b(-6.5, 8.9, ZF, 1.3, 0.6, 0.2, '#f9c3b4'); b(1.2, 8.9, ZF, 1.3, 0.6, 0.2, '#f9c3b4');
    },
    olho(b, p, s) {
      const x = CX + s * 2.7, y = 10.1, z = ZF - 0.25;
      if (olhoComum(b, p, x, y, 1, AF)) { if (p.olho !== 'tonto' && p.olho !== 'fechado') b(s < 0 ? x - 1.75 : x + 1.15, p.olho === 'feliz' ? y - 0.2 : y + 0.7, z, 0.6, 0.35, 0.2, AF.traco); return; }
      for (const k of [-1, 1]) { b(x + (k < 0 ? -1.45 : 0.95), y - 0.55, z, 0.5, 0.5, 0.2, AF.traco); b(x + (k < 0 ? -1.1 : 0.5), y - 0.1, z - 0.2, 0.6, 0.45, 0.2, AF.traco); }
      b(x - 0.6, y + 0.2, z - 0.4, 1.2, 0.45, 0.2, AF.traco); b(s < 0 ? x - 1.95 : x + 1.45, y - 0.3, z, 0.5, 0.35, 0.2, AF.traco); // cílio
    },
  };

  // ----- Masc. A: cinza rajado -----
  const C = '#9c96a5', C2 = '#5e5968', C3 = '#d8c6c5', C4 = '#ead6cf', E = '#f28d86';
  const AM = {
    x: -4.8, w: 6.6, lw: 2.5, ab: 0.4, dir: 2.1, pw: 2.6, gola: 7.2, yn: 9.6, rx: 0, h1: 6, h2: 4.6, rosto: [-7.4, 3.65], topo: 17.6, logo: '#d8c6c5',
    base: C, peito: C, sombra: '#746e7e', perna: [C, C], pata: C4, pata2: '#b5adbb', dorso: C, dorso2: C, coxa: C,
    traco: '#1f1c26', iris: '#1d4a44', nariz: '#ef9a8c', boca: '#97524c', branco: '#ffffff',
    frente(b, p, deita) {
      b(-4.3, 5, -0.2, 5.6, 2.2, 0.2, C3); b(-3.6, 4.3, -0.2, 4.2, 0.7, 0.2, C3); b(-2.9, 3.6, -0.2, 2.6, 0.7, 0.2, C3);
      if (!deita) { if (p.be !== 1) { b(-5.5, 3.6, 0.3, 0.7, 2.2, 2, C); b(-5.5, 3.6, 0.15, 0.7, 0.7, 0.15, C2); } if (!p.be) b(-4.45, 2.4, -0.8, 1.3, 0.6, 0.2, C2); if (!p.bd) b(-0.5, 2.4, -0.8, 1.9, 0.6, 0.2, C2); }
    },
    anca(b, k) {
      b(2.1, 0, 1.8, 3.5, 4.2 + k, 3.2, C); b(2.1, 4.2 + k, 2.3, 2.4, 0.9, 2.6, C);
      b(3.6, 3.3 + k, 1.65, 2, 0.55, 0.15, C2); b(4.3, 2.1 + k * 0.6, 1.65, 1.3, 0.55, 0.15, C2); b(5.6, 3.3 + k, 1.7, 0.12, 0.55, 2.6, C2); b(5.6, 2.1 + k * 0.6, 1.7, 0.12, 0.55, 1.8, C2); b(3, 4.4 + k, 2.15, 1.5, 0.5, 0.15, C2);
    },
    rabo(b, s) {
      const T = '#aaa3b1', z = 5.4, d = 1.6;
      b(3.4, 0, z, 4, 1.7, d, T); b(5.1, 1.7, z, 2.4, 0.9, d, C2); b(5.1 + s * 0.2, 2.6, z, 2.4, 1.4, d, T); b(5.1 + s * 0.4, 4, z, 2.4, 1.1, d, C2); b(5.1 + s * 0.6, 5.1, z, 2.15, 1.6, d, T);
      b(5.5 + s, 6.7, z, 1.1, 1.3, d, T); b(6.6 + s, 6.7, z, 0.8, 1.3, d, C2); b(7.4 + s, 5.3, z, 1.5, 2.7, d, T);
    },
    cabeca(b) {
      b(-6.6, 7.2, -0.8, 9.4, 0.7, 5.8, C); b(-7.4, 7.9, -0.8, 10.9, 5, 6.2, C); b(-6.7, 12.9, -0.5, 9.4, 1, 5.7, C);
      for (const [x, w, y] of [[-4.8, 1.1, 12.7], [-2.7, 1.2, 12.1], [-0.5, 1.1, 12.7]]) { b(x, y, ZF + 0.05, w, 12.9 - y, 0.15, C2); b(x, 12.9, -0.65, w, 1, 0.15, C2); b(x, 13.9, -0.5, w, 0.12, y < 12.5 ? 5.4 : 1.3, C2); }
      b(3.5, 10.9, -0.8, 0.15, 0.9, 6, C2); b(3.5, 9.7, 1, 0.15, 0.8, 4.2, C2); b(3.5, 8.4, 1.6, 0.15, 0.7, 3.6, C2); // listras da bochecha
      b(-7.4, 10.9, ZF, 1, 0.8, 0.2, C2); b(2.5, 10.9, ZF, 1, 0.8, 0.2, C2);
      orelha(b, -1, -6.5, 13.9, C, E, DEG, [[1.8, 0.6, 0.7], [1.4, 0.7, 0.8], [0.8, 0.4, 0.9]]); orelha(b, 1, 3, 13.9, C, E, DEG, [[1.8, 0.6, 0.5], [1.4, 0.7, 0.5], [0.8, 0.5, 0.5]]);
      b(-6.9, 9, ZF, 1.2, 0.6, 0.2, '#c9a3aa'); b(1.8, 8.9, ZF, 1.2, 0.6, 0.2, '#d9a5a4');
    },
    olho(b, p, s) {
      const x = CX + s * 2.95, z = ZF - 0.2;
      if (p.olho !== 'feliz') { b(x - 1.35 + (s < 0 ? -0.1 : 0.1), p.olho === 'arregalado' ? 11.8 : 10.8, z - 0.45, 2.7, 0.8, 0.25, AM.traco); }
      if (olhoComum(b, p, x, p.olho === 'arregalado' ? 10.2 : p.olho === 'tonto' ? 9.4 : 9.8, 1, AM)) return;
      const q = -s * 0.2 + p.lx * 0.4; b(x - 1.2, 9.1, z, 2.4, 1.7, 0.2, '#ffffff'); b(x - 0.65 + q, 9.4, z - 0.2, 1.3, 1.4, 0.2, '#17322f'); b(x + 0.1 + q, 10.3, z - 0.32, 0.3, 0.3, 0.12, '#ffffff');
    },
  };

  // ----- Fem. B: siamesa esguia -----
  const S = '#efd3bb', S2 = '#c98f72', S3 = '#e9c4a4', L = '#b78cf0', L2 = '#8f63cf', K = '#211a20';
  const DEGB = [[3.7, 1], [3.1, 1], [2.4, 1], [1.7, 0.95], [0.9, 0.85]], PKB = [[2.2, 1.2, 0.6], [1.6, 1.1, 0.65], [0.9, 0.9, 0.7]];
  const BF = {
    x: -3.9, w: 4, lw: 1.5, ab: 0.1, dir: 0.4, pw: 2.2, gola: 5.2, yn: 8.8, rx: 0, h1: 5, h2: 3.4, rosto: [-7, 3], topo: 18.4, logo: '#b78cf0',
    base: S, peito: S, sombra: '#d8b596', perna: [S, S], pata: S2, pata2: S2, dorso: S, dorso2: S, coxa: S,
    traco: K, iris: '#2fb6b4', nariz: '#e8786e', boca: '#a3503f',
    frente(b, p, deita) { b(-3.4, 5.2, 0, 2.9, 2, 2.6, S); if (!deita && p.bob < 0.3 && p.pe === 0 && p.pd === 0) { if (!p.be) b(-3.8, 1.3, -0.65, 1.5, 0.8, 0.05, '#dcb193'); if (!p.bd) b(-1.5, 1.3, -0.65, 1.5, 0.8, 0.05, '#dcb193'); } }, // pescoço fino e meia
    anca(b, k) { b(0.5, 0, 1.8, 3.1, 3.3 + k, 3.2, S); b(0.5, 3.3 + k, 2.1, 2.3, 0.8, 2.8, S); },
    rabo(b, s) {
      const r = (x, y, w, h) => b(x, y, 5.4, w, h, 1.2, S2);
      r(2.6, 0, 3, 1.1); r(4.4, 1.1, 1.8, 0.9); r(4.8, 2, 1.4, 1.5); r(4.5 + s * 0.2, 3.5, 1.4, 1.1); r(4.1 + s * 0.4, 4.6, 1.4, 1.1); r(3.8 + s * 0.6, 5.7, 1.4, 1.9); r(4.2 + s * 0.8, 7.6, 1.5, 0.9); r(4.9 + s, 8.5, 2.6, 0.9); r(6.8 + s, 7.6, 1.4, 0.9); r(7 + s, 6.3, 1.3, 1.3); r(6.1 + s, 6.1, 0.9, 0.9);
    },
    cabeca(b, p) {
      b(-4.6, 7.2, -0.8, 5.2, 0.5, 4, S); b(-5.8, 7.7, -0.8, 7.6, 0.6, 4.6, S); b(-6.6, 8.3, -0.8, 9.2, 0.7, 5, S); b(-7, 9, -0.8, 10, 2.8, 5.2, S); b(-6.6, 11.8, -0.8, 9.2, 0.8, 5, S); b(-5.6, 12.6, -0.8, 7.2, 0.8, 4.8, S);
      b(-3.1, 12, ZF + 0.05, 2.2, 0.6, 0.15, S3);
      orelha(b, -1, -6.9, 13.4, S2, '#f8a5ad', DEGB, PKB, 0.6); orelha(b, 1, 2.9, 13.4, S2, '#f8a5ad', DEGB, PKB, 0.6);
      b(-6.9, 12.6, 0.6, 1.3, 0.8, 2.2, S2); b(1.6, 12.6, 0.6, 1.3, 0.8, 2.2, S2);
      // lacinho lilás na orelha
      b(0.2, 12.7, -1.3, 1, 2, 0.5, L); b(1.2, 13.1, -1.3, 0.5, 1.2, 0.5, L2); b(1.7, 13.1, -1.5, 0.9, 1.1, 0.7, L); b(2.6, 13.1, -1.3, 0.5, 1.2, 0.5, L2); b(3.1, 12.5, -1.3, 1, 2, 0.5, L);
      // bigodes
      for (const y of [9.5, 8.6, 7.8]) { const e = Math.abs(y - 8.6) * 0.5; if (p.be !== 1) b(-9 + e, y, -0.9, 2.1 - e + 0.6, 0.22, 0.1, S2); if (p.bd !== 1) b(2.4, y, -0.9, 2.7 - e, 0.22, 0.1, S2); }
      for (const x of [-6.1, 1]) b(x, 8, ZF, 1.1, 0.5, 0.2, '#f4bfac');
    },
    olho(b, p, s) {
      const x = CX + s * 2.75, z = ZF - 0.2, m = (dx, w) => (s < 0 ? x - dx - w : x + dx); // dx para fora do rosto
      if (p.olho !== 'aberto') { olhoComum(b, p, x, 10.3, 1, BF); if (p.olho !== 'tonto') { const c = p.olho === 'feliz' ? 9.8 : 10.35; b(m(1.15, 0.55), c, z - 0.1, 0.55, 0.4, 0.3, K); b(m(1.7, 0.45), c + 0.35, z - 0.1, 0.45, 0.4, 0.3, K); } return; }
      b(m(0.6, 1), 8.95, z, 1, 1.75, 0.2, '#ffffff'); b(m(-1.2, 0.4), 8.95, z, 0.4, 1.1, 0.2, '#ffffff'); // olho amendoado
      const q = p.lx * 0.2; b(x - 1 + q, 8.65, z - 0.15, 2, 1.15, 0.15, '#36bdb9'); b(x - 1 + q, 9.8, z - 0.15, 2, 1, 0.15, '#239ea0'); b(x - 0.5 + q, 9, z - 0.3, 1, 1.6, 0.15, '#10303a'); b(x + 0.1 + q, 10, z - 0.42, 0.5, 0.5, 0.12, '#ffffff');
      for (const [d, w, y, h] of [[-1.5, 0.45, 10, 0.4], [-1.05, 0.65, 10.4, 0.4], [-0.4, 1.4, 10.75, 0.45], [1, 0.7, 10.6, 0.6], [1.7, 0.5, 11.05, 0.45]]) b(m(d, w), y, z - 0.75, w, h, 0.3, K); // delineado de gatinho
    },
  };

  // ----- Masc. B: preto e branco -----
  const P = '#443e4a', P2 = '#37323d', B = '#f8e9e1', A = '#4a6fb8', A2 = '#2d3b68', Y = '#c5e326';
  const BM = {
    x: -4.4, w: 5.8, lw: 2.1, ab: 0.4, dir: 1.9, pw: 2.5, gola: 5.8, yn: 9.1, rx: 0, h1: 5.6, h2: 4.2, rosto: [-7.2, 3.2], topo: 17.6, logo: '#4a6fb8',
    base: P, peito: P, sombra: '#28242d', perna: [P, P], pata: B, pata2: P2, dorso: P, dorso2: P, coxa: P,
    traco: '#17141b', iris: Y, nariz: '#ee8f88', boca: '#54303a', branco: '#6a6373',
    frente(b) {
      b(-4.6, 5.8, -0.4, 6.2, 1.4, 4.8, A); b(-4.6, 5.8, -0.55, 3.6, 1.4, 0.15, A2); b(-1, 5.8, -0.55, 0.7, 0.7, 0.15, A2);
      b(-3.6, 5, -0.2, 4.2, 0.8, 0.2, B); b(-2.9, 4.3, -0.2, 2.8, 0.7, 0.2, B); b(-2.2, 3.7, -0.2, 1.4, 0.6, 0.2, B);
    },
    anca(b, k) { b(1.7, 0, 1.8, 3.1, 3.6 + k, 3.2, P); b(1.7, 3.6 + k, 2.1, 2.2, 0.9, 2.9, P); },
    rabo(b, s) { b(3.8, 0, 5.4, 3.3, 1.4, 1.6, P); b(5.2, 1.4, 5.4, 1.9, 3.4, 1.6, P); b(5.2 + s * 0.4, 4.8, 5.4, 1.9, 2, 1.6, P); b(5.5 + s * 0.8, 6.8, 5.4, 2.4, 1, 1.6, P); b(7.4 + s, 5.1, 5.4, 1.4, 1.7, 1.6, P); },
    cabeca(b) {
      b(-6.2, 7.2, -0.8, 8.4, 0.7, 5.6, B); b(-7.2, 7.9, -0.8, 10.4, 5, 6, P); b(-6.4, 12.9, -0.5, 8.8, 1, 5.5, P);
      b(2.2, 7.4, 1.2, 0.8, 0.5, 4, P);
      b(-6.6, 7.9, ZF, 9.2, 0.45, 0.2, B); b(-5.4, 8.35, ZF, 6.8, 0.5, 0.2, B); b(-4.2, 8.85, ZF, 4.4, 0.6, 0.2, B); b(-3.3, 9.45, ZF, 2.6, 0.7, 0.2, B); b(-2.7, 10.15, ZF, 1.4, 0.7, 0.2, B); b(-2.3, 10.85, ZF, 0.6, 0.6, 0.2, B);
      orelha(b, -1, -6.3, 13.9, P, '#f58b84', DEG, PK); orelha(b, 1, 2.9, 13.9, P, '#f58b84', DEG, PK);
      b(1.9, 9.3, ZF, 1.1, 0.25, 0.2, '#b99a8a');
    },
    olho(b, p, s) {
      const x = CX + s * 3.05, z = ZF - 0.2, ab = p.olho === 'aberto', m = (dx, w) => (s < 0 ? x - dx - w : x + dx);
      if (p.olho !== 'feliz') { const a = p.olho === 'arregalado' ? 0.4 : 0; b(m(0.1, 1.3), 11.1 + a, z, 1.3, 0.3, 0.2, BM.traco); b(m(-1.25, 1.35), 10.95 + a, z - 0.35, 1.35, 0.35, 0.2, BM.traco); } // sobrancelha séria
      if (!ab && p.olho !== 'arregalado') { olhoComum(b, p, x, 10, 1, { traco: Y }); return; }
      if (!ab) { olhoComum(b, p, x, 9.9, 1, BM); return; }
      b(m(-0.4, 1.45), 9, z, 1.45, 1.95, 0.2, Y); b(m(-1.05, 0.8) + p.lx * 0.15, 9, z - 0.2, 0.8, 1.95, 0.2, BM.traco); b(m(-0.65, 0.28), 10.2, z - 0.32, 0.28, 0.3, 0.12, '#d9dde6');
    },
  };

  const faz = (o) => (p, t) => gato(p, t, o);
  return {
    af: { nome: 'Fem. A', topo: AF.topo, larg: 14, acento: V, f: faz(AF) },
    am: { nome: 'Masc. A', topo: AM.topo, larg: 14, acento: E, f: faz(AM) },
    bf: { nome: 'Fem. B', topo: BF.topo, larg: 13, acento: L, f: faz(BF) },
    bm: { nome: 'Masc. B', topo: BM.topo, larg: 14, acento: A, f: faz(BM) },
  };
});
