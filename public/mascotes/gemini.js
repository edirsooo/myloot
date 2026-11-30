// Família Gemini da ficha nova: cabelos roxo-azulados, capas, moletom de estrela e jaleco lilás.
PetModelos.registra('gemini', ({ mk, note, extras, lim }) => {
  const H = '#6a40e6', HL = '#8558f4', HX = '#9a70ff', HS = '#5530c4', HD = '#43279f';
  const PELE = '#fcc4ae', ORELHA = '#eeab92', ROSA = '#fab3a1', BOCA = '#d8524c', IRIS = '#33237c', LINHA = '#2b1a66';
  const BR = '#f4ecfa', TENIS = '#e9dcf6';

  // ----- rosto -----
  function olho(b, p, s, o) {
    const cx = s * o.ex, y = o.ey, w = o.ow, h = o.oh, z = -0.6;
    if (p.olho === 'fechado') { // pálpebra baixa: arco de olho dormindo
      b(cx - w / 2 + 0.1, y + 0.35, z - 0.2, w - 0.2, 0.45, 0.2, LINHA); for (const x of [cx - w / 2 - 0.3, cx + w / 2 - 0.1]) b(x, y + 0.8, z - 0.2, 0.4, 0.45, 0.2, LINHA);
    } else if (p.olho === 'feliz') { // arco ^
      b(cx - w / 2 - 0.1, y + 0.4, z - 0.2, 0.5, 0.75, 0.2, LINHA); b(cx - w / 2 + 0.3, y + 1.15, z - 0.2, w - 0.6, 0.5, 0.2, LINHA); b(cx + w / 2 - 0.4, y + 0.4, z - 0.2, 0.5, 0.75, 0.2, LINHA);
    } else if (p.olho === 'tonto') { // X
      const k = o.bravo ? 0.54 : 0.62; for (const [i, j] of [[0, 0], [-1, 1], [1, 1], [-1, -1], [1, -1]]) b(cx + i * k - k / 2, y + h / 2 + j * k - k / 2, z - 0.2, k, k, 0.2, LINHA);
    } else {
      const a = p.olho === 'arregalado', ww = a ? w + 0.3 : w, hh = a ? h + 0.5 : h, y0 = a ? y - 0.25 : y, x0 = cx - ww / 2;
      b(x0, y0, z - 0.15, ww, hh, 0.15, '#ffffff');
      const iw = a ? 0.95 : w * 0.66, ih = a ? 1.2 : hh, base = a ? cx - iw / 2 : s < 0 ? x0 + ww - iw : x0;
      const ix = lim(base + p.lx * 0.6, x0, x0 + ww - iw), iy = a ? y0 + (hh - ih) / 2 : p.ly < 0 ? y0 : y0;
      const mh = a ? ih : p.ly ? hh - 0.45 : hh;
      const my = a ? iy : p.ly > 0 ? y0 + 0.45 : y0;
      b(ix, my, z - 0.3, iw, mh, 0.15, IRIS); b(ix + iw * 0.5, my + mh - 0.65, z - 0.4, iw * 0.34, 0.45, 0.1, '#cfc2ff');
      if (!o.bravo) b(s < 0 ? x0 - 0.2 : x0, y0 + hh + (a ? o.cilio || 0.25 : 0), z - 0.3, ww + 0.2, a ? 0.35 : 0.24, 0.3, LINHA);
    }
    if (o.bravo && p.olho !== 'feliz') { // sobrancelha em degraus, descendo para o nariz
      const l = y + h + (p.olho === 'tonto' ? 0.3 : p.olho === 'arregalado' ? 0.3 : 0);
      for (let i = 0; i < 3; i++) { const x = o.ex + 1.35 - i * 0.95; b(s < 0 ? -x : x - 0.95, l + 0.5 - i * 0.38, z - 0.55, 0.95, 0.7, 0.15, LINHA); }
    }
  }
  function bocaG(b, p, o) {
    const z = -0.75, y = o.by;
    if (p.boca === 'reta') b(-0.7, y + 0.2, z, 1.4, 0.4, 0.15, o.bravo ? '#8f2f32' : BOCA);
    else if (o.bravo) { // sorriso aberto puxado para o lado
      const m = p.boca === 'aberta' ? 0.3 : 0, V = '#8f2f32';
      b(-1.35, y + 0.9, z, 2.9, 0.45, 0.15, V); b(-1.15, y + 0.4 - m, z, 2.6, 0.5 + m, 0.15, V); b(-0.65, y - 0.05 - m, z, 1.8, 0.45, 0.15, V);
      b(-0.25, y + 0.1 - m, z - 0.1, 1.25, 0.45 + m * 0.5, 0.1, '#f18788'); if (p.olho !== 'arregalado') b(1.55, y + 1.05, z, 0.3, 0.45, 0.15, V);
    } else if (p.boca === 'aberta') { b(-0.95, y - 0.4, z, 1.9, 1.2, 0.15, '#a83a3e'); b(-0.55, y - 0.35, z - 0.1, 1.1, 0.5, 0.1, '#f18788'); }
    else { b(-0.65, y, z, 1.3, 0.42, 0.15, BOCA); b(-1.07, y + 0.36, z, 0.42, 0.42, 0.15, BOCA); b(0.65, y + 0.36, z, 0.42, 0.42, 0.15, BOCA); }
  }
  function orelha(b) { b(5, 9.4, 1.9, 1.5, 2.7, 1.8, ORELHA); b(5.4, 9.9, 1.75, 0.7, 1.4, 0.15, '#d98f78'); }
  function estrela(b, x, y, z, c) { [[0.4, 3.5], [3.5, 0.4], [0.9, 2.1], [2.1, 0.9], [1.4, 1.4]].forEach(([w, h], i) => b(x - w / 2, y - h / 2, z - i * 0.06, w, h, 0.06, c)); }

  // ----- corpo -----
  function pessoa(p, t, o) {
    const b = mk(), by = (p.senta ? -1 : 0) + Math.max(0, p.bob), B = o.base;
    if (p.senta) { // quadril apoiado e pernas para a frente
      b(-2.9, 0, 0.6, 6, B + by, 3.8, o.calca);
      for (const x of [-2.6, 0.5]) {
        if (p.beira) { b(x, 0, -2, 2.2, B - 1, 2.6, o.calca); b(x, -2.4, -2, 2.2, 2.4, 1.6, o.calca, 1); b(x - 0.1, -3.4, -2.7, 2.4, 1, 2.4, o.tenis, 1); }
        else { b(x, 0, -2, 2.2, B - 1, 2.6, o.calca); b(x - 0.1, 0, -3, 2.4, 1.9, 1, o.tenis); }
      }
    } else [[-2.7, p.pe], [0.5, p.pd]].forEach(([x, l]) => { l = Math.min(1.2, l); b(x, 1 + l, 1.4, 2.1, B + by - 1 - l, 2.2, o.calca); b(x - 0.1, l, 0.8, 2.3, 1, 2.8, o.tenis); });
    b.em(0, by, 0);
    o.corpo(b, p);
    [[-1, p.be, p.bey], [1, p.bd, p.bdy]].forEach(([s, m, dy]) => {
      const e = Math.abs(dy || 0);
      if (m === 1) { // erguido, ao lado do rosto
        const x = s < 0 ? -6 : 6.7, y = 7.4 + e;
        b(x, y, -2.9, 1.5, 2.4, 1.5, o.manga); if (o.punho) b(x, y + 2.4, -2.9, 1.5, 0.6, 1.5, o.punho); b(x, y + (o.punho ? 3 : 2.4), -2.9, 1.5, 1.4, 1.5, PELE);
        b(s < 0 ? -6 : 3, 6, -2.9, s < 0 ? 3 : 5.2, 1.4 + e, 1.5, o.manga); b(s < 0 ? -4.4 : 3, 6, -1.4, 1.4, 1.4, 1.6, o.manga);
      } else if (m === 2) { const x = s < 0 ? -4.8 : 3.3; b(x, 4.4 + e, -1.6, 1.5, 1.5, 1.7, o.manga); b(x, 4.4 + e, -2.8, 1.5, 1.4, 1, PELE); b(x, 4.4 + e, -1.8, 1.5, 1.5, 0.2, o.punho || o.manga); }
      else if (!o.capa) {
        const x = s < 0 ? -4.7 : 3.2;
        if (o.punho) { b(x, 4.6 - e, 1.2, 1.5, 2.8 + e, 2.6, o.manga); b(s < 0 ? x - 0.2 : x, 3.8 - e, 1.1, 1.7, 0.8, 2.8, o.punho); b(x, 3 - e, 1.3, 1.5, 0.8, 2.2, PELE); }
        else { b(x, 4.8 - e, 1.2, 1.5, 2.6 + e, 2.6, o.manga); b(x, 3.4 - e, 1.3, 1.5, 1.4, 2.3, PELE); }
      }
    });
    b(-5, 8, -0.6, 10, o.alto - 8, 6.6, PELE);
    if (o.rosa) for (const x of [-4.4, 3.1]) b(x, 8.85, -0.7, 1.3, 0.7, 0.1, o.rosa);
    for (const s of [-1, 1]) olho(b, p, s, o);
    bocaG(b, p, o);
    o.cabelo(b, p);
    extras(b, p, o.topo, t);
    if (p.prop) note(b, 2.1, -3.6, '#b79cff', 1);
    return b.L;
  }
  // Capa em degraus: camadas [y, altura, meia-largura, meia-abertura, cor]; a abertura mostra a roupa. O passo balança a barra.
  function capa(b, p, F, fundo, roupa, camadas) {
    const n = camadas.length;
    camadas.forEach(([y, h, w, g, c], i) => {
      const k = i / (n - 1), e = [p.be ? 0 : Math.abs(p.bey || 0), p.bd ? 0 : Math.abs(p.bdy || 0)], wl = w + e[0] * k * 0.8, wr = w + e[1] * k * 0.8;
      if (!g) { b(-wl, y, F, wl + wr, h, fundo, c); return; }
      b(-wl, y, F, wl - g, h, fundo, c); b(g, y, F, wr - g, h, fundo, c); b(-g, y, F + 0.5, g * 2, h, fundo - 0.5, i === n - 1 ? roupa[1] : roupa[0]);
    });
  }

  // ----- Fem. A: cabelo até os ombros, presilha de estrela, capa curta com broche -----
  const AF = {
    topo: 18.8, base: 2, alto: 15.2, ex: 2.45, ey: 10, ow: 1.75, oh: 2, by: 8.9, rosa: ROSA, capa: true,
    calca: '#352566', tenis: '#f1e9f8', manga: '#5a38b4',
    corpo(b, p) {
      capa(b, p, 0.3, 4.6, ['#30225e', '#30225e'], [[6.8, 1.2, 3.4, 0, '#47309a'], [5.6, 1.2, 3.7, 0, '#6642ca'], [4.4, 1.2, 4, 0.8, '#6642ca'], [3.1, 1.3, 4.5, 1.6, '#6642ca'], [2, 1.1, 4.8, 2.2, BR]]);
      for (const q of [-1, 1]) { b(q < 0 ? -2.3 : 1.1, 7.4, 0.1, 1.2, 0.6, 0.2, '#e3d3f4'); b(q < 0 ? -1.6 : 0.8, 6.9, 0.1, 0.8, 0.5, 0.2, '#e3d3f4'); }
      b(-1.1, 7.4, 0.1, 2.2, 0.6, 0.2, '#dd957d'); b(-0.8, 6.9, 0.1, 1.6, 0.5, 0.2, '#dd957d'); // gola forrada e pescoço
      for (const s of [-1, 1]) { // debrum branco descendo até a barra
        b(s < 0 ? -1.2 : 0.75, 4.4, 0.1, 0.45, 1.2, 0.2, BR); b(s < 0 ? -2.1 : 1.6, 3.4, 0.1, 0.5, 1.1, 0.2, BR); b(s < 0 ? -2.6 : 2.1, 2.9, 0.1, 0.5, 0.8, 0.2, BR);
      }
      b(-0.6, 5.5, -0.05, 1.2, 0.8, 0.3, '#ffb38f'); b(-0.25, 5.15, -0.05, 0.5, 0.35, 0.3, '#ffb38f'); b(-0.25, 6.3, -0.05, 0.5, 0.35, 0.3, '#ffb38f'); b(0.6, 5.7, -0.05, 0.3, 0.4, 0.3, '#ffb38f'); b(-0.9, 5.7, -0.05, 0.3, 0.4, 0.3, '#ffb38f'); // broche
    },
    cabelo(b) {
      b(-5.6, 6.2, 6, 11.4, 9.2, 1.6, HD);
      b(-6.3, 6.6, -1.2, 1.3, 8.8, 3.6, H); b(-6.3, 7.4, 2.4, 1.3, 8, 3.6, H); b(5, 6, -1.2, 1.6, 9.4, 2.8, H); b(5, 7.4, 1.6, 1.6, 8, 2, H); b(5, 6.6, 3.6, 1.6, 8.8, 2.4, H);
      b(-7.1, 7.2, -1, 0.8, 2.3, 3, HL); b(-6.3, 6, -1.2, 0.9, 0.6, 3, H);
      b(6.6, 6.8, -0.6, 0.6, 2.4, 1.8, H); b(6.6, 6.6, 2, 0.8, 5.6, 3, H); b(7.4, 7.4, 2.6, 0.8, 2.6, 2, H); b(7.4, 6.4, 3, 0.4, 1, 1.4, H);
      b(-5.8, 15.4, -1, 11.8, 1.4, 7.4, H); b(-5, 16.8, -0.4, 10, 0.9, 6.2, HL); b(-2.9, 17.7, 0.4, 6.4, 1.1, 4.8, H);
      b(-5, 14.5, -1.4, 10, 0.9, 0.8, HS); b(-5, 13.3, -1.5, 2.9, 2.5, 0.1, H); b(-1.9, 13.2, -1.5, 3.2, 2.6, 0.1, H); b(1.5, 13.1, -1.5, 3.5, 2.7, 0.1, H);
      b(-6.3, 8, -1.3, 0.4, 7, 0.1, HL);
      estrela(b, 3, 15.9, -1.6, '#fffdf8');
    },
  };
  // ----- Masc. A: cabelo curto reto, estrela no peito, orelha à mostra -----
  const AM = {
    topo: 18.6, base: 2.6, alto: 15, ex: 2.45, ey: 10, ow: 1.75, oh: 2, by: 8.9, rosa: '#fbb7a3',
    calca: '#3c2a86', tenis: '#dcc9f2', manga: '#6644c6',
    corpo(b) {
      const R = '#5535ac';
      b(-3.2, 2.6, 0.6, 6.4, 4.8, 4, R); b(-2.6, 7.4, 0.4, 5.2, 0.6, 4.2, '#38256f'); b(-1.1, 7.2, 0.35, 2.2, 0.8, 0.05, '#e8a58f'); b(-2.6, 6.8, 0.4, 5.2, 0.6, 0.2, '#38256f');
      b(-3.2, 2.6, 0.45, 6.4, 0.4, 0.15, '#46309a');
      estrela(b, 0, 4.9, 0.38, '#fff0d8');
    },
    cabelo(b) {
      b(-5.2, 10, 6, 10.4, 5, 1, HD); b(5, 12.1, 0.6, 0.25, 2.9, 5.4, HS); b(5, 10, 3.9, 0.25, 2.1, 2.1, HD);
      b(5.25, 13.9, -0.6, 0.4, 1.1, 2, H); b(5.25, 13.3, 1.4, 0.4, 1.7, 1.4, HS); b(5.25, 14, 2.8, 0.4, 1, 3.2, HS);
      orelha(b);
      b(-5.6, 15, -1.4, 11.3, 2.3, 8.2, H); b(-4.2, 17.3, -0.4, 8.4, 1.3, 5.8, H);
      b(-5.6, 14.1, -1.4, 2, 0.9, 0.8, H); b(-2, 13.6, -1.4, 3.6, 1.4, 0.8, H); b(-3.6, 14.6, -1.3, 1.6, 0.4, 0.7, HS); b(1.6, 14.4, -1.3, 1.8, 0.6, 0.7, HS); b(3.4, 13.6, -1.4, 2.3, 1.4, 0.8, H);
      b(-5.9, 14.1, -1.3, 0.3, 3, 6, HL);
    },
  };
  // ----- Fem. B: cabelão cacheado, óculos roxos, jaleco lilás -----
  const OC = '#7b45c6';
  const BF = {
    topo: 19.8, base: 2, alto: 15.6, ex: 2.4, ey: 10.1, ow: 1.5, oh: 1.9, by: 8.6, cilio: 0.7, rosa: ROSA,
    calca: '#42298c', tenis: '#e4d3f3', manga: '#dccbec', punho: '#5a34b4',
    corpo(b) {
      const J = '#e6d8f1', J2 = '#c3aedb';
      b(-3.2, 2, 0.5, 2.1, 5.7, 4.4, J); b(1.1, 2, 0.5, 2.1, 5.7, 4.4, J); b(-1.1, 2.4, 1, 2.2, 5.3, 3.9, '#5c38b6');
      b(-2.4, 5.6, 0.35, 1.3, 2.1, 0.15, '#f7effc'); b(1.1, 5.6, 0.35, 1.3, 2.1, 0.15, '#f7effc'); b(-1.4, 4.4, 0.35, 0.3, 1.2, 0.15, J2); b(1.1, 4.4, 0.35, 0.3, 1.2, 0.15, J2);
      b(1.8, 3.8, 0.35, 1.2, 0.35, 0.15, J2); b(-3, 3.8, 0.35, 1.2, 0.35, 0.15, J2); b(-0.5, 7, 0.9, 1, 0.8, 0.1, '#e8a58f');
    },
    cabelo(b) {
      for (const s of [-1, 1]) { // armação (cor de acento)
        const x = s * 2.45 - 1.65; b(x, 12.35, -1.3, 3.3, 0.45, 0.2, OC); b(x, 9.65, -1.3, 3.3, 0.45, 0.2, OC); b(x, 10.1, -1.3, 0.45, 2.25, 0.2, OC); b(x + 2.85, 10.1, -1.3, 0.45, 2.25, 0.2, OC);
      }
      b(-0.8, 11.2, -1.3, 1.6, 0.45, 0.2, OC); b(4.1, 11.3, -1.3, 1.1, 0.45, 0.2, OC); b(5, 11.3, -1.1, 0.2, 0.45, 2.9, OC);
      orelha(b);
      b(-6.6, 5, 6, 13.6, 10.6, 1.8, HD);
      // topo em gomos
      b(-5.8, 15.6, -0.8, 11.8, 1.5, 7, H); b(-5, 17.1, -0.4, 5.6, 1.2, 5.6, H); b(0.6, 17.1, 0.2, 5, 0.8, 5, H); b(-2.8, 18.3, 0.6, 5.6, 1, 4.2, H);
      b(-4.6, 15.6, -1.6, 5.4, 1.6, 0.8, H); b(-3.8, 17.2, -1.5, 4, 0.6, 0.7, HL); b(-4.6, 16.2, -1.75, 0.5, 1, 0.15, HL); b(-4.1, 16.8, -1.75, 4, 0.4, 0.15, HL); b(1, 15.6, -1.4, 4, 1.5, 0.6, H); b(1.6, 16.7, -1.55, 2.8, 0.4, 0.15, HL); b(4.4, 15.8, -1.55, 0.5, 1.3, 0.15, HL); b(0.8, 15.6, -1, 0.2, 1.5, 0.2, HD);
      b(-5, 14.2, -1.5, 1.4, 1.4, 0.9, H); b(-5, 12.9, -1.4, 0.5, 1.3, 0.8, H); b(3.6, 14.4, -1.4, 1.4, 1.2, 0.8, H);
      // lado esquerdo em degraus, com cachos
      b(-7, 12.4, -1, 2, 3.2, 6.2, H); b(-7, 15.6, -1, 1.2, 1.2, 6.2, H); b(-7, 12.4, -1.15, 0.7, 4.4, 0.15, HX); b(-6.3, 16, -1.15, 0.5, 0.8, 0.15, HL);
      b(-8.6, 9.4, -1, 3.6, 3, 5.6, H); b(-8.6, 9.4, -1.15, 0.8, 3, 0.15, HX); b(-9.1, 9.8, -0.8, 0.5, 2.2, 3.6, HX); b(-7.8, 11.6, -1.15, 0.9, 0.8, 0.15, HL);
      b(-6.8, 5.6, -1, 1.8, 3.8, 5, HS); b(-8.2, 5.9, -1, 1.4, 1.3, 3, H); b(-8.9, 6.4, -1, 0.7, 1.7, 2.4, HL); b(-8.2, 7.7, -1, 0.8, 0.5, 2, HL); b(-6.2, 4.9, -0.8, 1.1, 0.7, 4, HS);
      b(-6.8, 7.4, 4, 1.8, 2, 2, HD);
      // lado direito, por trás da orelha
      b(5, 13.2, -1, 1.9, 2.4, 3, H); b(5, 14.6, 2, 2.4, 1, 3.6, H); b(6, 15.6, 2, 1.4, 0.8, 3.6, H); b(5, 12.2, 2, 2.4, 2.4, 3.8, HS); b(7.4, 11.4, 2.8, 0.8, 3.4, 2.6, H);
      b(5, 5.2, 3.8, 2.8, 6.2, 2.2, HS); b(5, 11.4, 3.8, 2.4, 0.8, 2, HS); b(7.8, 6, 3.4, 0.9, 5, 2.2, H); b(8.7, 7, 3.4, 0.6, 3, 1.4, H); b(8.7, 7.4, 3.25, 0.6, 2.6, 0.15, HL); b(6, 4.4, 3.6, 1.8, 0.8, 2.2, HS); b(7.8, 5.2, 3.4, 0.5, 0.8, 1.6, H);
    },
  };
  // ----- Masc. B: cabelo espetado com mecha, bravo e sorrindo, capa de bordas brancas -----
  const ME = '#fbf2fd';
  const BM = {
    topo: 20, base: 2, alto: 15, ex: 2.5, ey: 10.15, ow: 1.9, oh: 1.9, by: 8.5, bravo: true, capa: true,
    calca: '#48309a', tenis: '#e6d7f5', manga: '#5f3cbc',
    corpo(b, p) {
      const C = '#6846cc', e = p.bd ? 0 : Math.abs(p.bdy || 0) * 0.8;
      capa(b, p, 0.3, 4.6, ['#3d2b72', '#48309a'], [[6.7, 1.3, 3.8, 0, '#3b2776'], [5.4, 1.3, 3.8, 1.5, C], [4, 1.4, 4.4, 1.7, C], [3, 1, 4.9, 2, C], [2, 1, 5.3, 2.3, BR]]);
      for (const s of [-1, 1]) { b(s < 0 ? -2.5 : 1.5, 5.4, 0.1, 1, 1.4, 0.2, BR); b(s < 0 ? -2.8 : 1.7, 4, 0.1, 1.1, 1.4, 0.2, BR); b(s < 0 ? -3.1 : 2, 2.9, 0.1, 1.1, 1.1, 0.2, BR); }
      b(-0.5, 7, 0.1, 1, 1, 0.2, '#e8a58f'); b(-0.3, 5.5, 0.6, 0.6, 1.1, 0.2, '#2c1c5c'); b(-0.3, 3.4, 0.6, 0.6, 0.6, 0.2, '#b9a9dc');
      for (const [x, y, h, w] of [[3.8, 5.4, 1.3, 0.7], [4.4, 4, 1.4, 1.2], [4.9, 3, 1, 1.8]]) b(x + e, y, 1.8, w, h, 3, '#4c34a4'); // lado ao vento
      b(5.3 + e, 2, 1.7, 1.9, 1, 3.1, BR); b(7.2 + e, 2.1, 1.9, 0.8, 0.9, 2.4, BR);
    },
    cabelo(b) {
      b(-5.2, 10.2, 6, 10.4, 4.8, 1, HD); b(5, 12.1, 0.8, 0.45, 2.9, 5.2, HS); b(5, 10, 3.9, 0.45, 2.1, 2.1, HD); orelha(b);
      const M = '#764df0';
      b(-5, 15, -1.2, 10.6, 2.4, 7.8, H);
      // mecha de cima, virada para a esquerda
      b(-2.8, 17.4, 0.6, 6.6, 1.8, 4.8, H); b(-3.9, 18.1, 0.6, 1.1, 1.1, 4.8, H); b(-4.8, 18.6, 0.6, 0.9, 1.1, 2.8, H);
      // mecha do meio, à frente
      b(-5, 16.3, -1.8, 4.2, 1.1, 0.6, M); b(-5, 17.4, -1.8, 1.8, 0.7, 4.2, M); b(-6.2, 16.5, -1.8, 1.2, 1.6, 4.2, M); b(-7.2, 17, -1.8, 1, 1.6, 3, M); b(-8, 17.8, -1.8, 0.8, 1.5, 1.8, M);
      b(-6, 15.7, -0.9, 1, 0.8, 4, HD); b(-4.6, 16.1, -1.4, 3.6, 0.2, 0.2, HD);
      // mechas de baixo
      b(-6.8, 13.4, -1.2, 1.8, 2.3, 3.6, H); b(-8.2, 13.8, -1.2, 1.4, 1.5, 2.6, H); b(-8.8, 14.5, -1.2, 0.6, 1.2, 1.6, H); b(-6.4, 11.9, -1.2, 1.4, 1.5, 2.6, H); b(-6.2, 11, -1.2, 0.7, 0.9, 1.6, H);
      b(-5, 14, -1.4, 3.1, 1, 0.8, H); b(-1.9, 12.9, -1.5, 1.8, 2.1, 0.9, H); b(-0.1, 14.3, -1.4, 1.4, 0.7, 0.8, H); b(4.2, 14.4, -1.2, 1.4, 0.6, 0.6, H);
      b(-1.6, 13.3, -1.75, 1.1, 1.7, 0.25, ME); b(-1.2, 15, -1.6, 1.3, 0.8, 0.4, ME); b(-0.6, 15.8, -1.6, 1.8, 0.8, 0.4, ME); b(0.5, 16.6, -1.6, 2.7, 0.8, 0.4, ME); b(2.4, 15.9, -1.6, 0.9, 0.7, 0.4, ME);
    },
  };

  return {
    af: { nome: 'Fem. A', topo: AF.topo, larg: 13.5, acento: '#ffb38f', f: (p, t) => pessoa(p, t, AF) },
    am: { nome: 'Masc. A', topo: AM.topo, larg: 12, acento: '#fff0d8', f: (p, t) => pessoa(p, t, AM) },
    bf: { nome: 'Fem. B', topo: BF.topo, larg: 15.5, acento: OC, f: (p, t) => pessoa(p, t, BF) },
    bm: { nome: 'Masc. B', topo: BM.topo, larg: 13.5, acento: ME, f: (p, t) => pessoa(p, t, BM) },
  };
});
