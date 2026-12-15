// Mascote: um bichinho voxel que mora na tela, reage ao que você faz e pode ser pego, balançado e solto em cima dos quadros.
// Tudo é desenhado por código (caixas em projeção oblíqua), sem imagens. Os modelos ficam em pet-modelos.js e mascotes/*.js.
// Ajustes em settings.pet = { on, tipo, nome, tam, gen, cor, v, de }; v: '' (clássico), 'a' ou 'b' (versões da ficha nova); de: 'tipo:gen' em que v foi escolhida.
// A abertura de boas-vindas toca na primeira vez e uma vez depois de cada atualização (settings.petAbertura); a escolha do mascote abre só na primeira vez (settings.petVisto).
(function () {
  const q = (s) => document.querySelector(s);
  const ehModerno = () => document.documentElement.dataset.visual === 'modern';
  const calmo = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const { TIPOS, CORES, generoOriginal, classico, NOVOS, novoDe, medida: medidas, modelo, caixa, ordena, apoio, KX } = window.PetModelos;
  const guardado = () => Object.assign({ on: true, tipo: 'claude', nome: '', tam: 1 }, (M.db && M.db.settings.pet) || {});
  const cfg = () => {
    const c = guardado();
    if (!TIPOS.some(([k]) => k === c.tipo)) c.tipo = 'claude';      // tipo de outra versão: mostra o padrão, sem regravar o que está salvo
    if (c.gen !== 'f' && c.gen !== 'm') c.gen = generoOriginal(c.tipo);
    // a versão só vale para o mascote em que foi escolhida (c.de): trocar por uma versão antiga do app não arrasta a variante
    if ((c.v !== 'a' && c.v !== 'b') || c.de !== c.tipo + ':' + c.gen) c.v = classico(c.tipo) ? '' : 'a';
    return c;
  };
  // nas falas: {o} vira "o" ou "a"; {ele|ela} escolhe a palavra inteira
  const flex = (txt, gen) => String(txt).replace(/\{([^|}]*)\|([^}]*)\}/g, (_, m, f) => (gen === 'f' ? f : m)).replace(/\{o\}/g, gen === 'f' ? 'a' : 'o');
  const rnd = (a, b) => a + Math.random() * (b - a);
  const um = (L) => L[(Math.random() * L.length) | 0];
  const lim = (v, a, b) => Math.max(a, Math.min(b, v));
  const F = {
    pega: ['Ei!', 'Uooou!', 'Me leva!', 'Opa!'], chacoalha: ['Eita!', 'Paraaa!', 'Vou ficar tont{o}!'], tonto: ['Tudo girando…', 'Tô tont{o}…', 'Fiquei tont{o}…'],
    tarefa: ['Bora fazer essa?', 'Essa é rapidinha!', 'Eu ajudo nessa!'], item: ['Esse loot é bom!', 'Guardadinho aqui.', 'Posso ler?'], cliente: ['Cliente bom esse!', 'Vamos cuidar bem dele.'],
    caixa: ['Escreve que eu ajudo!', 'Bom lugar para ditar.', 'Manda ver!'], conversa: ['Boa conversa!', 'Li tudinho.', 'E aí, o que mais?'], lista: ['Essa conversa é boa!', 'Abre essa!'], edicao: ['Bora editar!', 'Luz, câmera…'],
    notas: ['Hmm, suas notas…', 'Quanta coisa conectada!'], quadro: ['Cantinho novo!', 'Gostei daqui.', 'Boa vista!'], dentro: ['Entrei!', 'Aqui dentro é legal.'], chao: ['Ufa!', 'Chão firme.', 'Pousei!'],
    carinho: ['Hehe!', 'Mais um!', 'Bom trabalho hoje!', 'Gosto de você!'], tarefaFeita: ['Boa!', 'Mais uma!', 'Mandou bem!', 'Tarefa a menos!'], xp: ['+XP!', 'Isso!', 'Boa!'],
    nivel: ['LEVEL UP!!', 'Subimos de nível!'], digita: ['Anotando…', 'Tec tec tec…', 'Escrevo com você!'], ia: ['Pensando com você…', 'Deixa a IA pensar…'], musica: ['♪ Essa é boa!', '♪ Solta o som!'],
    foco: ['Modo foco! Tô junt{o}.', 'Concentrad{o} com você.'], acorda: ['Opa, voltei!', 'Cochilei…', 'Descansad{o}!'], escolhido: ['Cheguei!', 'Oi, oi!', 'Bora trabalhar!', 'Tô pront{o}!'],
  };

  // ----- estado -----
  const P = { x: 0, y: 0, vx: 0, vy: 0, dir: -1, modo: 'cai', surf: null, tm: 1, alvo: 0, salto: 0, esp: 0, ang: 0, av: 0, tonto: 0, tontoPend: false, festa: 0, solto: false, quiques: 0, corre: false, ultPulo: 0, pulo: null, olhou: 0, pousou: 0, leve: false, naJanela: 0 };
  const mouse = { x: 0, y: 0, vx: 0, down: false, t0: 0, hist: [] }, olhar = { x: 0, y: 0 };
  let el, cv, c2, hit, balao, U = 3, CW = 0, CH = 0, BASE = 0, dpr = 1, K = 1, tipo = 'claude', ligado = false, raf = 0, espera = 0, ativoAte = 0, guardado2 = false, ult = 0, par = false;
  let gen = 'f', ver = '', acento = '', medida = '', TP = 14, LG = 13;
  let seg = null, ultTecla = -1e9, ultAcao = performance.now(), iaPend = 0, lista = [], listaT = 0, tocava = false, focava = false, gaveta = false;
  const alt = () => TP * U * K, meia = () => LG * U * K / 2;
  const foco = () => { const f = q('#focus'); return !!(f && f.classList.contains('run')); };

  function monta() {
    if (el) return;
    el = document.createElement('div'); el.id = 'pet';
    el.innerHTML = '<canvas class="pet-cv"></canvas><div class="pet-hit" role="img" aria-label="Mascote"></div><div class="pet-fala" hidden></div>';
    document.body.appendChild(el);
    cv = el.children[0]; c2 = cv.getContext('2d'); hit = el.children[1]; balao = el.children[2];
    eventos();
  }
  function mede() {
    const c = cfg(); tipo = c.tipo;
    gen = c.gen; ver = c.v; ({ topo: TP, larg: LG } = medidas(tipo, gen, ver)); acento = c.cor || '';
    U = 3 * (+c.tam || 1) * (innerWidth < 700 ? 0.85 : 1);
    dpr = Math.min(devicePixelRatio || 1, 2);
    // só mexe no que aparece quando o bicho, o tamanho, a roupa, a cor ou a tela mudou (mexer sem precisar apagava o desenho)
    const nova = [tipo, gen, ver, acento, c.nome, U, dpr, document.documentElement.style.zoom].join('|');
    if (nova === medida) return false;
    medida = nova;
    CW = Math.ceil(30 * U); CH = Math.ceil(34 * U); BASE = Math.ceil(5 * U);
    cv.width = CW * dpr; cv.height = CH * dpr;
    cv.style.cssText = `width:${CW}px;height:${CH}px;left:${-CW / 2}px;top:${-(CH - BASE)}px`;
    const hw = LG * U, hh = TP * U;
    hit.style.cssText = `left:${-hw / 2}px;top:${-hh}px;width:${hw}px;height:${hh}px`;
    hit.setAttribute('aria-label', c.nome ? 'Mascote ' + c.nome : 'Mascote');
    // escala real na tela: o tamanho das letras (zoom) muda a conta
    el.style.transform = 'translate(100px,100px)'; const r = el.getBoundingClientRect(); K = r.left > 1 ? r.left / 100 : 1;
    document.documentElement.style.setProperty('--pet-alt', Math.ceil(TP * U) + 'px');
    if (ligado) { poe(); const now = performance.now(); desenha(anim(now), now / 1000); }
    return true;
  }
  let orgR = null, orgT = 0; // posição do botão Organizar Início, relida no máximo 4 vezes por segundo (não mede a página a cada quadro)
  const poe = () => {
    let x = P.x;
    let y = P.y - P.salto;
    const agora = performance.now();
    if (agora - orgT > 250) {
      orgT = agora;
      const barreira = ehModerno() ? document.getElementById('hud') : document.getElementById('hOrg');
      orgR = barreira && barreira.offsetParent ? barreira.getBoundingClientRect() : null;
    }
    if (orgR && !seg && P.surf?.k !== 'barra') {
      const r = orgR;
      const margem = meia() + 8;
      if (y > r.top && y - alt() < r.bottom && x > r.left - margem && x < r.right + margem) {
        if (ehModerno()) y = r.bottom + alt() + 8;
        else if (r.left >= margem * 2) x = r.left - margem;
        else if (innerWidth - r.right >= margem * 2) x = r.right + margem;
        else y = r.bottom + alt() + 8;
      }
    }
    el.style.transform = `translate(${(x / K).toFixed(1)}px,${(y / K).toFixed(1)}px)`;
  };

  function diz(txt, ms) {
    if (!el || !ligado) return;
    balao.textContent = flex(txt, gen); balao.hidden = false;
    const lado = !!P.surf || P.y - (TP * U + 46) * K < 4;      // sem espaço em cima: o balão vai para o lado
    balao.classList.toggle('lado', lado);
    if (lado) { balao.style.bottom = (TP * U * 0.45) + 'px'; balao.style.marginLeft = ((P.x > innerWidth / 2 ? -1 : 1) * (LG * U / 2 + balao.offsetWidth / 2 + 10)) + 'px'; }
    else {
      const margem = Math.min(innerWidth / 2, Math.max(90, balao.getBoundingClientRect().width / 2 + 10));
      balao.style.bottom = (TP * U + 12) + 'px';
      balao.style.marginLeft = ((lim(P.x, margem, innerWidth - margem) - P.x) / K) + 'px';
    }
    balao.classList.remove('on'); void balao.offsetWidth; balao.classList.add('on');
    clearTimeout(diz.t); diz.t = setTimeout(() => { balao.hidden = true; }, ms || 2400);
  }
  function festa(s, grande) {
    if (!ligado) return;
    desperta(0); P.festa = Math.max(P.festa, s); if (P.modo === 'dorme' || P.modo === 'anda') P.modo = 'parado'; ultAcao = performance.now();
    if (grande && window.FX) FX.burst(P.x, P.y - alt(), 26, 6);
  }
  function carinho() {
    P.festa = Math.max(P.festa, 0.9);
    if (window.FX) FX.float('❤', P.x / K, (P.y - alt() - 8) / K, '#ff6b9d');
    if (window.SFX) SFX.play('pop');
    if (Math.random() < 0.6) diz(um(F.carinho));
  }

  // ----- onde ele pode pisar: a borda de cima dos quadros, o fundo de dentro dos quadros grandes e o chão -----
  const SEL = '#view .card, #view .panel, #view .hero, #view .qc, #view .task, #view .stat, #view .cnx, #view .quest, #nav button, #btnNew, '
    + '#view .dia, #view .ia-compor, #view .ia-msg, #view .ia-item, #view .ia-pede, #view .ia-permissoes, #view .ia-cartao, #view .ia-topo, #view .vd-pasta, #view .vd-detalhe, #view .vd-cartao';
  const ROLOS = '.ia-rolo, .vd-rolo, .ia-lista, .vd-lista';
  const PULAVEL = '.panel,.hero,.qc,.stat,.card,.ia-compor,.ia-msg,.ia-item,.ia-cartao,.vd-pasta,.vd-detalhe,.vd-cartao';
  const SELM = '#overlay .modal';      // com janela aberta ele fica na beirada dela ou no chão, nunca por cima do conteúdo
  function piso() {
    const b = q('#bnav'), r = b && b.getBoundingClientRect();
    if (!r || !r.height) return innerHeight - 2;
    const caixa = q('#view .ia-compor'), c = caixa && caixa.getBoundingClientRect();
    return (c && c.height && c.top > 0 ? Math.min(r.top, c.top) : r.top) - 2;
  }
  // a caixa de escrever da IA é um degrau: o chão continua dos dois lados dela, nunca atrás
  function degrau() {
    const b = q('#bnav'), e = q('#view .ia-compor'); if (!e || (b && b.getBoundingClientRect().height)) return null;
    const r = e.getBoundingClientRect(); return r.height && r.top > 0 ? { el: e, k: 'topo', l: r.left, r: r.right, y: r.top + 4 } : null;
  }
  // a janela aberta que está mais à frente
  function janela() { if (!(M.modalOpen && M.modalOpen())) return null; const e = q(SELM), r = e && e.getBoundingClientRect(); return r && r.width ? { e, r } : null; }
  function tampaJanela() { const j = janela(), r = j && j.r; return !!r && !(P.surf && P.surf.el === j.e) && P.x + meia() > r.left && P.x - meia() < r.right && P.y > r.top + 2 && P.y - alt() < r.bottom; }
  function chaos() {
    const j = janela();
    if (j) {
      const y = piso(), tudo = { el: null, k: 'chao', l: 0, r: innerWidth, y }; if (j.r.bottom < y - alt()) return [tudo];
      const L = [{ ...tudo, r: j.r.left - 2 }, { ...tudo, l: j.r.right + 2 }].filter((o) => o.r - o.l > meia() * 2.2);
      return L.length ? L : [tudo];
    }
    const d = degrau(), y = piso(), min = meia() * 2.2; if (!d) return [{ el: null, k: 'chao', l: 0, r: innerWidth, y }];
    return [{ el: null, k: 'chao', l: 0, r: d.l - 2, y }, { el: null, k: 'chao', l: d.r + 2, r: innerWidth, y }].filter((o) => o.r - o.l > min);
  }
  // o que há atrás do mascote naquele ponto? (texto, botão, campo, imagem): é o que ele tenta não tampar
  function cobre(x, y) {
    const w = meia() * 0.8, h = alt(), r = { l: x - w, r: x + w, t: y - h * 0.92, b: y - 3 }, vistos = new Set();
    for (const px of [r.l, x, r.r]) for (const py of [r.t, (r.t + r.b) / 2, r.b]) {
      const e = document.elementsFromPoint(px, py).find((n) => !el.contains(n)); if (!e || vistos.has(e)) continue; vistos.add(e);
      if (e.closest('button,input,textarea,select,a,img,video,canvas:not(#fx),label,summary,[contenteditable="true"],[role=button],[role=tab]')) return true;
      for (const n of e.childNodes) {
        if (n.nodeType !== 3 || !n.data.trim()) continue;
        const g = document.createRange(); g.selectNodeContents(n);
        for (const q2 of g.getClientRects()) if (q2.left < r.r && q2.right > r.l && q2.top < r.b && q2.bottom > r.t) return true;
      }
    }
    return false;
  }
  // um ponto livre em cima da superfície (null se não houver)
  function livre(o) {
    const m = meia(), l = o.l + m, r = o.r - m; if (r < l) return null;
    for (let i = 0; i < 7; i++) { const x = i ? rnd(l, r) : lim(P.x, l, r); if (o.y - alt() > 0 && !cobre(x, o.y)) return x; }
    return null;
  }
  function superficies() {
    const out = [], vw = innerWidth, ch = piso(), view = q('#view'), vr = view ? view.getBoundingClientRect() : null, a = alt();
    const modal = !!(M.modalOpen && M.modalOpen());
    document.querySelectorAll(modal ? SELM : SEL).forEach((e) => {
      const r = e.getBoundingClientRect(); if (r.width < 44 || r.height < 12 || r.right < 44 || r.left > vw - 44) return;      // gaveta fechada fica fora da tela
      const rolo = modal ? null : e.closest(ROLOS), cl = rolo ? rolo.getBoundingClientRect() : !modal && vr && view.contains(e) ? vr : { top: 0, bottom: ch, left: 0, right: vw };
      if (e.matches('.ia-compor')) { const d = degrau(); if (d) out.push(d); return; }
      const l = Math.max(r.left, cl.left, 0), d = Math.min(r.right, cl.right, vw), fim = Math.min(cl.bottom, ch) - 6; if (d - l < 40) return;
      if (e.matches('.dia')) {
        if (r.bottom < fim && r.bottom > cl.top + a) out.push({ el: e, k: 'dentro', l: l + 4, r: d - 4, y: r.bottom - 3 });
        return;
      }
      if (r.top > cl.top + (ehModerno() ? a + 8 : 8) && r.top < fim) out.push({ el: e, k: 'topo', l, r: d, y: r.top });
      const y2 = r.bottom - 3;
      if (e.matches('.panel,.hero,.stat,.card,.cnx,.ia-cartao,.vd-pasta') && r.height > a + 16 && y2 > cl.top + a && y2 < fim) out.push({ el: e, k: 'dentro', l: l + 4, r: d - 4, y: y2 });
    });
    out.push(...chaos());
    return out;
  }
  const mesma = (a, b) => !!a && !!b && a.el === b.el && a.k === b.k && (a.k !== 'chao' || Math.abs(a.l - b.l) < 4);
  function apoioBarra() {
    const espaco = q('#hud .hud-grow');
    if (!espaco || !ehModerno()) return null;
    const livre = espaco.getBoundingClientRect(), barra = espaco.parentElement.getBoundingClientRect();
    const margem = livre.width > 150 ? 24 : 6;
    if (livre.width < 2 * (meia() + margem) || barra.height < alt() + 6) return null;
    return { el: espaco, k: 'barra', l: livre.left + margem, r: livre.right - margem, y: barra.bottom - 2 };
  }
  function atualiza(s) {
    if (s.k === 'barra') {
      const apoio = apoioBarra();
      if (!apoio) return false;
      Object.assign(s, apoio);
      P.x = lim(P.x, s.l + meia(), s.r - meia());
      return true;
    }
    if (s.k === 'chao') {
      const L = chaos(), m = meia() * 0.4, x = P.pulo ? P.pulo.x1 : P.x;
      const c = L.find((o) => x >= o.l - 2 && x <= o.r + m); if (!c) return false;
      s.y = c.y; s.l = c.l; s.r = c.r; return true;
    }
    if (!s.el.isConnected) return false;
    if (s.el.matches('.ia-compor')) { const d = degrau(); if (!d) return false; s.l = d.l; s.r = d.r; s.y = d.y; return true; }
    const r = s.el.getBoundingClientRect(); if (!r.width) return false;
    const rolo = s.el.closest('#overlay') ? null : s.el.closest(ROLOS), rr = rolo && rolo.getBoundingClientRect();
    const m = s.k === 'dentro' ? 4 : 0; s.y = s.k === 'topo' ? r.top : r.bottom - 3; s.l = Math.max(r.left, rr ? rr.left : 0, 0) + m; s.r = Math.min(r.right, rr ? rr.right : innerWidth, innerWidth) - m; if (s.r - s.l < 30) return false;
    const view = q('#view');
    if (view && view.contains(s.el)) { const vr = view.getBoundingClientRect(); if (s.y < vr.top + 8 || s.y > vr.bottom) return false; }
    if (rr && (s.y < rr.top + 8 || s.y > rr.bottom + 1)) return false;
    return s.y < piso() + 1;
  }
  function reage(s) {
    const e = s.el; let f = F.chao;
    if (e) {
      if (e.matches('.task')) f = F.tarefa;
      else if (e.matches('.cnx')) f = F.notas;
      else if (e.matches('#nav button')) f = ['Vamos pra ' + (e.textContent || '').replace(/[^\p{L} ]/gu, '').trim() + '?'];
      else if (e.matches('.ia-compor')) f = F.caixa;
      else if (e.matches('.ia-msg,.ia-pede')) f = F.conversa;
      else if (e.matches('.ia-item')) f = F.lista;
      else if (e.matches('.vd-pasta,.vd-detalhe,.vd-cartao')) f = F.edicao;
      else if (e.matches('.card.cli')) f = F.cliente;
      else if (e.matches('.card')) f = F.item;
      else f = s.k === 'dentro' ? F.dentro : F.quadro;
      e.classList.remove('pet-pisou'); void e.offsetWidth; e.classList.add('pet-pisou'); setTimeout(() => e.classList.remove('pet-pisou'), 500);
    }
    diz(um(f)); if (window.SFX) SFX.play('drop');
  }
  function pousa(s, quieto) {
    P.surf = s; P.y = s.y; P.vx = P.vy = 0; P.modo = 'parado'; P.tm = rnd(1.4, 3); P.esp = quieto ? 0.25 : 0.45; P.quiques = 0; P.pulo = null; P.pousou = P.solto ? performance.now() : performance.now() - 2500;
    el.classList.remove('pego');
    if (P.tontoPend) { P.tonto = 3.4; P.tontoPend = false; diz(um(F.tonto)); }
    else if (P.solto) reage(s);
    P.solto = false;
  }
  function cai(dt) {
    const m = meia(), y0 = P.y;
    P.vy += 2300 * K * dt; P.x += P.vx * dt; P.y += P.vy * dt;
    if (P.x < m) { P.x = m; P.vx = Math.abs(P.vx) * 0.5; } else if (P.x > innerWidth - m) { P.x = innerWidth - m; P.vx = -Math.abs(P.vx) * 0.5; }
    if (P.vy < 0 && P.y < alt()) { P.y = alt(); P.vy = Math.abs(P.vy) * 0.4; }
    if (P.vy <= 0) return;
    const now = performance.now(); if (now - listaT > 120) { lista = superficies(); listaT = now; }
    let s = null; for (const o of lista) if (P.x >= o.l - 2 && P.x <= o.r + 2 && y0 <= o.y + 1 && P.y >= o.y && (!s || o.y < s.y)) s = o;
    if (!s) {
      if (P.y <= piso()) return;
      s = superficies().filter((o) => o.k === 'chao').find((o) => P.x >= o.l - 2 && P.x <= o.r + 2);
      // caiu atrás da caixa de escrever: sobe para cima dela em vez de sumir
      if (!s) { const d = degrau(), o = d || { el: null, k: 'chao', l: 0, r: innerWidth, y: piso() }; P.y = piso(); P.vy = 0; if (d) { P.solto = false; pula(d, lim(P.x, d.l + m, d.r - m)); return; } s = o; }
    }
    P.y = s.y;
    if (P.vy > 560 * K && P.quiques < 2) { P.vy = -P.vy * 0.32; P.vx *= 0.6; P.quiques++; P.esp = 0.4; }
    else pousa(s);
  }
  function pula(o, x1) {
    const d = Math.hypot(x1 - P.x, o.y - P.y);
    P.pulo = { x0: P.x, y0: P.y, x1, o, t: 0, T: lim(d / (620 * K), 0.38, 0.85), h: 46 * K + Math.max(0, P.y - o.y) * 0.3 };
    P.modo = 'pulo'; P.surf = null; P.ultPulo = performance.now(); if (Math.abs(x1 - P.x) > 4) P.dir = x1 > P.x ? 1 : -1; P.esp = 0.3;
  }
  function voa(dt) {
    const j = P.pulo; if (!j || !atualiza(j.o)) { P.modo = 'cai'; P.vx = P.vy = 0; return; }
    j.t += dt; const k = Math.min(1, j.t / j.T);
    P.x = j.x0 + (lim(j.x1, j.o.l + 4, j.o.r - 4) - j.x0) * k; P.y = j.y0 + (j.o.y - j.y0) * k - 4 * j.h * k * (1 - k);
    if (k >= 1) pousa(j.o, true);
  }
  // outro lugar perto para pular, de preferência sem tampar nada
  function destino(s) {
    const m = meia(), L = superficies().filter((o) => !mesma(o, s) && o.r - o.l > m * 2.5 && (o.k === 'chao' || (o.k === 'topo' && o.el.matches(PULAVEL))));
    L.sort((a, b) => Math.hypot(lim(P.x, a.l, a.r) - P.x, a.y - P.y) - Math.hypot(lim(P.x, b.l, b.r) - P.x, b.y - P.y));
    for (const o of L.slice(0, 14)) { const x = livre(o); if (x != null) return { o, x }; }
    return null;
  }
  function sobCursor() {
    let s = null; for (const o of superficies()) if (mouse.x >= o.l && mouse.x <= o.r && o.y >= mouse.y - 10 && (!s || o.y < s.y)) s = o;
    return s;
  }
  function pensa(dt, now) {
    let s = P.surf; const m = meia();
    // abriu uma janela em cima de onde ele estava: passa para a beirada dela ou para o chão ao lado
    if (now - P.naJanela > 500 && P.modo !== 'pulo') {
      P.naJanela = now;
      if (tampaJanela()) {
        const L = superficies(), j = janela(), o = L.find((x) => x.el === j.e && x.y - alt() > 0) || L.find((x) => x.k === 'chao' && (P.x < (j.r.left + j.r.right) / 2 ? x.l === 0 : x.r === innerWidth)) || L[0];
        const x = o && lim(P.x, o.l + m, Math.max(o.l + m, o.r - m));
        if (o && !(mesma(o, s) && Math.abs(x - P.x) < 4)) { if (calmo) { P.x = x; P.y = o.y; P.surf = s = o; } else { pula(o, x); return; } }
        else P.leve = true;
      }
    }
    if (!s || !atualiza(s)) {
      const n = superficies().find((o) => o.k !== 'chao' && Math.abs(o.y - P.y) < 8 && P.x >= o.l && P.x <= o.r);
      if (n) s = P.surf = n; else { P.surf = null; P.modo = 'cai'; P.vx = P.vy = 0; return; }
    }
    P.y = s.y;
    let l = s.l + m * 0.6, r = s.r - m * 0.6; if (r < l) l = r = (s.l + s.r) / 2;
    if (P.x < s.l - 24 || P.x > s.r + 24) { P.surf = null; P.modo = 'cai'; P.vx = P.vy = 0; return; }
    P.x = lim(P.x, l, r); P.corre = false;
    if (P.tonto > 0) { P.tonto -= dt; return; }
    if (P.festa > 0 || now - ultTecla < 1600 || iaPend > 0) { if (P.modo === 'anda' || P.modo === 'dorme') P.modo = 'parado'; return; }
    // com o botão segurado em outro lugar, ele corre atrás do cursor (e pula para o quadro onde o cursor está)
    if (mouse.down && now - mouse.t0 > 280 && !calmo) {
      const dx = mouse.x - P.x; P.modo = 'parado'; P.tm = 1.5;
      if (Math.abs(dx) > 14) { P.dir = dx > 0 ? 1 : -1; const nx = lim(P.x + P.dir * 230 * K * dt, l, r); P.corre = Math.abs(nx - P.x) > 0.1; P.x = nx; }
      if (now - P.ultPulo > 900 && now - mouse.t0 > 620) { const o = sobCursor(); if (o && !mesma(o, s)) pula(o, lim(mouse.x, o.l + m * 0.6, o.r - m * 0.6)); }
      return;
    }
    // abriu uma gaveta por cima: sai da frente dos controles dela na hora
    const gav = !!q('.ml-video[data-gaveta], .ia-chat.aberto'); if (gav !== gaveta) { gaveta = gav; P.olhou = P.pousou = -1e9; if (P.modo === 'dorme') P.modo = 'parado'; }
    if (calmo && P.olhou < 0) { P.olhou = now; P.leve = false; if (cobre(P.x, P.y)) { const x = livre(s), o = x == null && destino(s); if (x != null) P.x = x; else if (o) { P.x = o.x; P.y = o.o.y; P.surf = o.o; } else P.leve = true; } return; }
    // parado na frente de um texto ou botão: procura outro lugar (quem foi solto ali pela pessoa fica um pouco antes de sair)
    if (!calmo && now - P.olhou > 1100 && P.modo !== 'dorme' && now - P.pousou > 3200) {
      P.olhou = now; P.leve = false;
      if (P.modo !== 'anda' && cobre(P.x, P.y)) {
        const x = livre(s); if (x != null && Math.abs(x - P.x) > 6) { P.modo = 'anda'; P.alvo = x; return; }
        const o = destino(s); if (o) { pula(o.o, o.x); return; }
        P.leve = true; P.olhou = now + 1400;      // sem lugar livre por perto: fica translúcido para dar para ler atrás
      }
    }
    if (P.modo === 'anda') {
      const dx = P.alvo - P.x;
      if (Math.abs(dx) < 3) { P.modo = 'parado'; P.tm = rnd(1.5, 5); } else { P.dir = dx > 0 ? 1 : -1; P.x = lim(P.x + P.dir * 46 * K * dt, l, r); if (P.x === l || P.x === r) P.alvo = P.x; }
      return;
    }
    if (P.modo === 'dorme') { if (now - ultAcao < 1500) { P.modo = 'parado'; P.tm = rnd(2, 4); diz(um(F.acorda)); } return; }
    P.tm -= dt; if (P.tm > 0) return;
    if (now - ultAcao > 90000) { P.modo = 'dorme'; return; }
    if (calmo) { P.modo = 'parado'; P.tm = 5; return; }
    if (s.k === 'barra' || foco() || !document.hasFocus()) { P.modo = 'senta'; P.tm = 6; return; }
    const z = Math.random();
    // na IA ele atravessa por cima da caixa: do chão sobe nela e, do outro lado, desce
    const dg = degrau(), pe = dg && (s.k === 'chao' || (s.el === dg.el));
    if (pe && z < 0.3 && now - P.ultPulo > 5000) {
      const o = s.k === 'chao' ? dg : um(chaos()), x = o && lim(P.x, o.l + m, o.r - m);
      if (o && Math.abs(x - P.x) > 150 * K) { P.modo = 'anda'; P.alvo = x > P.x ? r : l; P.tm = 0; return; }
      if (o && !cobre(x, o.y)) { pula(o, x); return; }
    }
    if (z < 0.5 && r - l > 30) { P.modo = 'anda'; P.alvo = rnd(l, r); if (cobre(P.alvo, s.y)) { const x = livre(s); if (x != null) P.alvo = x; } }
    else if (z < 0.68) { P.modo = 'senta'; P.tm = rnd(4, 9); }
    else if (z < 0.8 && now - P.ultPulo > 6000) {
      const L = superficies().filter((o) => !mesma(o, s) && o.r - o.l > m * 2.5 && Math.abs((o.l + o.r) / 2 - P.x) < 560 * K && (o.k === 'chao' || (o.k === 'topo' && o.el.matches(PULAVEL))));
      const o = L.length && um(L), x = o ? livre(o) : null;
      if (x != null) pula(o, x); else { P.modo = 'parado'; P.tm = 2; }
    } else { P.modo = 'parado'; P.tm = rnd(2, 5); }
  }

  // ----- pegar, balançar, chacoalhar e soltar -----
  function segura(dt) {
    const tx = mouse.x, ty = mouse.y + alt() * 0.82, k = Math.min(1, dt * 24);
    P.x += (tx - P.x) * k; P.y += (ty - P.y) * k;
    const alvo = lim(-mouse.vx * 0.0011 / K, -1.1, 1.1);
    P.av += ((alvo - P.ang) * 70 - P.av * 5) * dt; P.ang += P.av * dt;
    mouse.vx *= Math.exp(-dt * 8);
  }
  function ativa() {
    seg.ativo = true; P.surf = null; P.modo = 'parado'; P.tonto = 0; P.festa = 0; el.classList.add('pego');
    if (Math.random() < 0.5) diz(um(F.pega), 1200);
  }
  function larga(semJogar) {
    if (!seg) return; const s = seg; seg = null; clearTimeout(s.toque);
    try { hit.releasePointerCapture(s.id); } catch (_) {}
    if (!s.ativo) {
      if (semJogar || performance.now() - s.t0 >= 450) return;
      // nas listas o clique é do item que está atrás (para pegar o mascote, segurar e arrastar)
      const n = document.elementsFromPoint(s.x0, s.y0).find((x) => !el.contains(x)), b = n && n.closest('.ia-lista,.vd-lista') && n.closest('button,a,[role=button]');
      if (b && s.botao === 0) b.click(); else carinho();
      return;
    }
    let vx = 0, vy = 0; const h = mouse.hist, now = performance.now(), a = h.find((p) => now - p.t < 110), b = h[h.length - 1];
    if (!semJogar && a && b && b.t - a.t > 8) { vx = (b.x - a.x) / (b.t - a.t) * 1000; vy = (b.y - a.y) / (b.t - a.t) * 1000; }
    P.vx = lim(vx, -1600 * K, 1600 * K); P.vy = lim(vy, -1600 * K, 1600 * K); P.modo = 'cai'; P.surf = null; P.solto = true; P.quiques = 0; lista = []; listaT = 0;
  }
  function menu(e) {
    if (!M.ctxMenu) return;
    M.ctxMenu(e, [
      { sub: cfg().nome || 'Mascote' },
      { em: '🐾', icone: 'diversao', t: 'Trocar de mascote', fn: () => { M.ui.cfgSec = '🎮 Diversão'; M.go('cfg'); } },
      { em: '💤', icone: 'tema', t: P.modo === 'dorme' ? 'Acordar' : 'Colocar para dormir', fn: () => { if (P.modo === 'dorme') ultAcao = performance.now(); else if (P.surf) { P.modo = 'dorme'; ultAcao = performance.now() - 5000; } } },
      { em: '🙈', icone: 'esconder', t: 'Guardar o mascote', fn: () => { muda({ on: false }); M.toast('🐾 Mascote guardado. Para trazer de volta: Configurações → Diversão.'); } },
    ]);
  }
  function eventos() {
    hit.addEventListener('pointerdown', (e) => {
      if (e.button === 2 || seg) return;
      e.preventDefault(); e.stopPropagation(); try { hit.setPointerCapture(e.pointerId); } catch (_) {}
      const now = performance.now(); ultAcao = now;
      mouse.x = e.clientX; mouse.y = e.clientY; mouse.vx = 0; mouse.hist = [{ x: e.clientX, y: e.clientY, t: now }];
      seg = { id: e.pointerId, x0: e.clientX, y0: e.clientY, t0: now, botao: e.button, toca: e.pointerType === 'touch', ativo: false, sinal: 0, viradas: [] };
      seg.toque = setTimeout(() => { if (seg && !seg.ativo && e.pointerType !== 'mouse') { larga(true); menu(e); } }, 650);
    });
    hit.addEventListener('pointermove', (e) => {
      if (!seg || e.pointerId !== seg.id) return;
      const now = performance.now(), u = mouse.hist[mouse.hist.length - 1], dtm = Math.max(1, now - u.t), vx = (e.clientX - u.x) / dtm * 1000;
      mouse.x = e.clientX; mouse.y = e.clientY; mouse.vx = mouse.vx * 0.5 + vx * 0.5;
      mouse.hist.push({ x: e.clientX, y: e.clientY, t: now }); if (mouse.hist.length > 12) mouse.hist.shift();
      if (!seg.ativo && Math.hypot(e.clientX - seg.x0, e.clientY - seg.y0) > 6) ativa();
      if (seg.ativo && Math.abs(vx) > 650 * K && Math.sign(vx) !== seg.sinal) {
        seg.sinal = Math.sign(vx); seg.viradas.push(now); seg.viradas = seg.viradas.filter((t) => now - t < 1400);
        if (seg.viradas.length >= 6 && !P.tontoPend) { P.tontoPend = true; diz(um(F.chacoalha), 1500); }
      }
    });
    hit.addEventListener('pointerup', () => larga(false));
    hit.addEventListener('pointercancel', () => larga(true));
    hit.addEventListener('contextmenu', (e) => { e.preventDefault(); e.stopPropagation(); larga(true); menu(e); });
    document.addEventListener('pointerdown', (e) => { ultAcao = performance.now(); if (e.target === hit || e.button !== 0 || (e.target.closest && e.target.closest('input,select,textarea,[contenteditable="true"]'))) return; mouse.down = true; mouse.t0 = ultAcao; mouse.x = e.clientX; mouse.y = e.clientY; }, true);
    document.addEventListener('pointermove', (e) => { if (!seg) { mouse.x = e.clientX; mouse.y = e.clientY; } }, true);
    const sobe = () => { mouse.down = false; };
    document.addEventListener('pointerup', sobe, true); document.addEventListener('pointercancel', sobe, true); addEventListener('blur', sobe);
    document.addEventListener('keydown', (e) => {
      const now = performance.now(), t = e.target; ultAcao = now;
      if (!ligado || !t || !t.matches || e.ctrlKey || e.metaKey || e.altKey) return;
      if (!(t.matches('textarea,input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=color])') || t.isContentEditable)) return;
      if (e.key.length !== 1 && e.key !== 'Backspace' && e.key !== 'Enter') return;
      if (now - ultTecla > 9000 && Math.random() < 0.35) diz(um(F.digita), 1600);
      ultTecla = now;
    }, true);
    document.addEventListener('scroll', () => { listaT = 0; desperta(250); }, true);
    document.addEventListener('pointerdown', () => desperta(700), true);
    document.addEventListener('keydown', () => desperta(0), true);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) desperta(200); });
    addEventListener('focus', () => desperta(200));
    addEventListener('resize', () => { desperta(300); if (ligado) { mede(); P.x = lim(P.x, meia(), innerWidth - meia()); } });
  }

  // ----- poses -----
  function anim(now) {
    if (seg && seg.ativo) return 'pendurado';
    if (P.modo === 'cai' || P.modo === 'pulo') return 'cai';
    if (P.tonto > 0) return 'tonto';
    if (P.festa > 0) return 'festa';
    if (now - ultTecla < 1600) return 'digita';
    if (iaPend > 0) return 'pensa';
    if (P.corre) return 'corre';
    if (P.modo === 'anda') return 'anda';
    if (P.modo === 'dorme') return 'dorme';
    if (foco()) return 'digita';
    if (tocava) return 'danca';
    return P.modo === 'senta' ? 'senta' : 'parado';
  }
  const pose = (a, t) => window.PetModelos.pose(a, t, { lx: olhar.x, ly: olhar.y, beira: !!(P.surf && P.surf.k === 'topo'), tontoPend: P.tontoPend });
  function desenha(a, t) {
    const p = pose(a, t), L = ordena(modelo(tipo, gen, acento, p, t, ver)), chao = CH - BASE, oy = chao + apoio(L) * U, ox = CW / 2 - 3.5 * KX * U, pend = seg && seg.ativo;
    c2.setTransform(dpr, 0, 0, dpr, 0, 0); c2.clearRect(0, 0, CW, CH);
    if (P.surf && !P.salto) { c2.fillStyle = 'rgba(0,0,0,.3)'; c2.beginPath(); c2.ellipse(CW / 2, chao - U * 0.15, LG * U * 0.5, U * 0.55, 0, 0, 6.3); c2.fill(); } // sombra de contato
    for (const b of L) caixa(c2, b, U, ox, oy);
    if (p.extra === 'zzz') {
      c2.save(); if (P.dir > 0) { c2.translate(CW, 0); c2.scale(-1, 1); }
      c2.font = `700 ${(U * 3.4).toFixed(1)}px JBMono,monospace`; c2.fillStyle = '#9db4ff';
      for (let i = 0; i < 3; i++) { const k = (t * 0.45 + i / 3) % 1; c2.globalAlpha = 1 - k; c2.fillText('z', CW / 2 + U * (4 + k * 5), oy - TP * U * 0.8 - k * U * 6); }
      c2.restore();
    }
    const e = P.esp, sx = (1 + e * 0.5) * -P.dir, sy = 1 - e * 0.45; // o desenho base olha para a esquerda: espelha quando vai para a direita
    cv.style.transformOrigin = `50% ${pend ? CH - BASE - TP * U * 0.85 : CH - BASE}px`;
    cv.style.transform = `rotate(${(P.ang + (pend ? 0 : p.incl)).toFixed(3)}rad) scale(${sx.toFixed(3)},${sy.toFixed(3)})`;
  }
  // Ritmo do desenho: quadro a quadro só quando ele se mexe; parado respira devagar; dormindo ou com a janela em segundo plano, quase nada.
  const solta = () => { cancelAnimationFrame(raf); clearTimeout(espera); raf = espera = 0; };
  function agenda(now) {
    solta(); if (!ligado || guardado2 || document.hidden) return;
    const fora = !document.hasFocus();
    const mexe = (seg && seg.ativo) || P.modo === 'cai' || P.modo === 'pulo' || P.modo === 'anda' || P.corre || P.festa > 0 || Math.abs(P.esp) > 0.02 || Math.abs(P.ang) > 0.01 || now < ativoAte;
    if (mexe) { raf = requestAnimationFrame(quadro); return; }
    const ms = fora ? 400 : P.modo === 'dorme' ? 250 : P.tonto > 0 || tocava ? 50 : now - ultTecla < 1600 || iaPend > 0 || mouse.down ? 70 : 110;
    espera = setTimeout(() => { espera = 0; raf = requestAnimationFrame(quadro); }, ms);
  }
  // algo mudou na tela (clique, rolagem, janela): acompanha de perto por um instante
  function desperta(ms) { const now = performance.now(); ativoAte = Math.max(ativoAte, now + (ms || 0)); if (ligado && !guardado2 && !raf) { clearTimeout(espera); espera = 0; raf = requestAnimationFrame(quadro); } }
  function quadro(now) {
    raf = 0;
    const real = Math.min(0.5, (now - ult) / 1000 || 0), dt = Math.min(0.05, real); ult = now;
    if (document.hidden || !ligado || guardado2) return;
    P.tm -= real - dt;
    if (seg && !seg.ativo && !seg.toca && now - seg.t0 > 220) ativa(); // no toque, segurar parado abre o menu
    if (seg && seg.ativo) segura(dt);
    else {
      if (P.modo === 'cai') cai(dt); else if (P.modo === 'pulo') voa(dt); else if (!seg) pensa(dt, now);
      P.ang += (0 - P.ang) * Math.min(1, dt * 9); P.av = 0;
    }
    if (P.festa > 0) P.festa -= dt;
    P.esp += (0 - P.esp) * Math.min(1, dt * 9);
    const toca = !!(M.musica && M.musica.ligada()), fc = foco();
    if (toca && !tocava && P.surf) diz(um(F.musica)); tocava = toca;
    if (fc && !focava) diz(um(F.foco)); focava = fc;
    olhar.x += (lim((mouse.x - P.x) / 240, -1, 1) * -P.dir - olhar.x) * 0.2; olhar.y += (lim((P.y - alt() * 0.6 - mouse.y) / 240, -1, 1) - olhar.y) * 0.2;
    el.classList.toggle('leve', P.leve && !!P.surf && P.modo !== 'anda' && !seg);
    const a = anim(now), t = now / 1000;
    P.salto = a === 'festa' && P.surf ? Math.abs(Math.sin(t * 8)) * 5 * U * K : 0;
    poe();
    par = !par; if (par || a === 'pendurado' || a === 'cai' || real > 0.03) desenha(a, t);
    agenda(performance.now());
  }

  // ----- ligar, desligar e Configurações -----
  function aplica() {
    if (!M.db) return;
    if (!iniciou) { iniciou = true; entrada(); }
    const c = cfg(), g = M.db.settings.pet;
    // escolheram outro mascote numa versão antiga do app: a variante fica para trás e não volta sozinha depois
    if (g && g.de && g.tipo === c.tipo && g.de !== c.tipo + ':' + c.gen) { delete g.v; delete g.de; M.save(); }
    if (!c.on) { if (ligado) { ligado = false; solta(); el.hidden = true; larga(true); } return; }
    monta(); if (el.hidden) el.hidden = false; mede();
    if (!ligado) {
      ligado = true; P.x = Math.max(70, innerWidth - 120); P.y = alt() + 10; P.vx = P.vy = 0; P.modo = 'cai'; P.surf = null; P.dir = -1; P.tonto = 0; P.festa = 0;
      if (ehModerno()) requestAnimationFrame(() => {
        const paisagem = q('.dia-paisagem')?.getBoundingClientRect();
        if (paisagem && P.modo === 'cai' && !seg) P.x = paisagem.right - meia() - 20;
      });
      ult = performance.now(); ultAcao = ult; desperta(600);
      setTimeout(() => { if (ligado && !ehModerno()) diz(c.nome ? `Oi! Eu sou ${c.nome}!` : 'Oi!'); }, 900);
    }
  }
  document.addEventListener('myloot:appearance', () => aplica());
  function muda(patch) { M.db.settings.pet = Object.assign(guardado(), patch); M.save(); aplica(); }
  function retrato(c, k, a, t, g = generoOriginal(k), cor = '', v = '') {
    const x = c.getContext('2d'), u = Math.min(c.width / 28, c.height / (medidas(k, g, v).topo + 6.6)), p = pose(a || 'parado', t || 1); p.lx = p.ly = 0; if (!a) p.olho = 'aberto';
    x.clearRect(0, 0, c.width, c.height);
    const L = ordena(modelo(k, g, cor, p, t || 1, v));
    for (const b of L) caixa(x, b, u, c.width / 2 - 3.5 * KX * u, c.height - u * 3.6 + apoio(L) * u);
  }
  function cfgHTML(semAbertura) {
    const c = cfg();
    const opcao = (k, n, g, v, rotulo) => {
      const on = c.tipo === k && c.gen === g && c.v === v;
      return `<button type="button" role="radio" aria-checked="${on}" aria-label="${n}, ${rotulo.replace('Fem.', 'Feminino').replace('Masc.', 'Masculino')}" tabindex="${on ? 0 : -1}" data-pet="${k}" data-gen="${g}" data-v="${v}" class="${on ? 'on' : ''}"><canvas width="104" height="104" aria-hidden="true"></canvas><span>${rotulo}</span></button>`;
    };
    const grupos = TIPOS.map(([k, n]) => `<div class="pet-grupo" role="group" aria-label="${n}"><b>${n}</b><div class="pet-par">
      ${classico(k) ? opcao(k, n, 'f', '', 'Feminino') + opcao(k, n, 'm', '', 'Masculino') : ''}${NOVOS[k] ? ['a', 'b'].map((v) => ['f', 'm'].map((g) => opcao(k, n, g, v, NOVOS[k][v + g].nome)).join('')).join('') : ''}</div></div>`).join('');
    return `<div class="cfg-row"><span class="l">Mascote ${M.hint('Um bichinho que mora na tela: escreve junto quando você digita e comemora quando você conclui uma tarefa. Dá para pegar, balançar e soltar em cima dos quadros.')}</span>${M.sw('cPet', c.on)}</div>
        <div class="pet-cfg" id="petCfg"${c.on ? '' : ' hidden'}>
          <div class="pet-esc pet-grupos" id="petEsc" role="radiogroup" aria-label="Escolha o mascote">${grupos}</div>
          <div class="cfg-row"><label class="l" for="petNome">Nome do mascote</label><input type="text" id="petNome" maxlength="16" placeholder="Dê um nome" value="${M.esc(c.nome)}"></div>
          <div class="cfg-row"><span class="l">Tamanho</span><div class="seg" id="petTam">${[[0.8, 'P'], [1, 'M'], [1.35, 'G']].map(([v, n]) => `<button data-t="${v}" class="${(+c.tam || 1) === v ? 'on' : ''}">${n}</button>`).join('')}</div></div>
          <div class="cfg-row"><label class="l" for="petCor">Cor do detalhe</label><select id="petCor">${CORES.map(([v, n]) => `<option value="${v}"${c.cor === v ? ' selected' : ''}>${n}</option>`).join('')}</select></div>
          <small class="pet-dica">Clique nele para fazer carinho. Segure para levantar, balance e solte em cima de uma tarefa ou de um quadro. Segure o botão do mouse em outro lugar e ele corre atrás. Com o botão direito você troca ou guarda.</small>
          ${semAbertura || calmo ? '' : '<button type="button" class="btn ghost sm" id="petOla" style="margin-top:10px">' + M.uiIc('play', '▶') + ' Ver a abertura dos mascotes</button>'}
        </div>`;
  }
  function cfgBind() {
    const sw = q('#cPet'); if (!sw) return;
    const esc = q('#petEsc'), botoes = [...esc.querySelectorAll('[data-pet]')];
    const pinta = () => {
      const { cor } = cfg();
      for (const b of botoes) retrato(b.querySelector('canvas'), b.dataset.pet, null, null, b.dataset.gen, cor, b.dataset.v);
    };
    pinta();
    sw.onchange = (e) => { muda({ on: e.target.checked }); q('#petCfg').hidden = !e.target.checked; if (window.SFX) SFX.play('coin'); };
    esc.onclick = (e) => {
      const b = e.target.closest('[data-pet]'); if (!b) return;
      muda({ tipo: b.dataset.pet, gen: b.dataset.gen, v: b.dataset.v, de: b.dataset.pet + ':' + b.dataset.gen });
      for (const x of botoes) { x.classList.toggle('on', x === b); x.setAttribute('aria-checked', String(x === b)); x.tabIndex = x === b ? 0 : -1; }
      festa(1); diz(um(F.escolhido));
    };
    esc.onkeydown = (e) => {
      const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key], i = botoes.indexOf(e.target);
      if (!d || i < 0) return;
      e.preventDefault();
      const b = botoes[(i + d + botoes.length) % botoes.length]; b.focus(); b.click();
    };
    q('#petCor').onchange = (e) => { muda({ cor: e.target.value }); pinta(); };
    q('#petNome').onchange = (e) => { muda({ nome: e.target.value.trim().slice(0, 16) }); if (cfg().nome) diz(cfg().nome + '? Gostei!'); };
    const ola = q('#petOla'); if (ola) ola.onclick = () => abertura();
    q('#petTam').onclick = (e) => { const b = e.target.closest('[data-t]'); if (!b) return; muda({ tam: +b.dataset.t }); [...b.parentNode.children].forEach((x) => x.classList.toggle('on', x === b)); };
  }

  // ----- boas-vindas: abertura animada (uma vez) e a escolha do mascote -----
  // Um de cada família aparece em roda, olhando para quem está na frente da tela; a câmera se afasta, eles acenam, entra a marca e abre o app.
  let pendente = true, tourAdiado = null, iniciou = false;
  function balaoC(x, txt, cx, cy, tam) {
    x.font = '700 ' + tam + 'px system-ui,sans-serif'; const w = x.measureText(txt).width + tam * 1.3, h = tam * 1.9;
    x.fillStyle = '#ffffff'; x.strokeStyle = '#141826'; x.lineWidth = 2; x.beginPath();
    if (x.roundRect) x.roundRect(cx - w / 2, cy - h, w, h, 8); else x.rect(cx - w / 2, cy - h, w, h);
    x.fill(); x.stroke(); x.fillStyle = '#141826'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(txt, cx, cy - h / 2);
  }
  function abertura(fim) {
    if (calmo || q('.pet-ola')) { if (fim) fim(); return; }
    const ov = document.createElement('div'); ov.className = 'pet-ola';
    ov.innerHTML = '<canvas></canvas><div class="pet-ola-logo"><div class="ln"><img class="ic" src="/icon.png" alt=""><b>MyLoot</b></div><small>by <img src="/prestes.png" alt=""> prestes design</small></div><span class="pet-ola-ver"></span><button type="button" class="pet-ola-pular">Pular</button>';
    document.body.appendChild(ov);
    const c = ov.firstChild, x = c.getContext('2d'), logo = ov.children[1], ks = TIPOS.map((a) => a[0]), n = ks.length, t0 = performance.now();
    pegaVersao().then((v) => { if (v) ov.querySelector('.pet-ola-ver').textContent = 'v' + v; });      // número da versão, discreto, no canto
    const FALAS = ['Oi!', 'Olá!', 'Boas-vindas!', 'Chegamos!', 'Oi, oi!', 'Bora!'];       // falam com quem abriu o app: sem gênero
    let W = 0, H = 0, d = 1, id = 0, fora = false;
    const mede2 = () => { d = Math.min(devicePixelRatio || 1, 2); W = innerWidth; H = innerHeight; c.width = W * d; c.height = H * d; };
    const tecla = (e) => { if (e.key === 'Escape' || e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); sai(); } };
    const sai = () => {
      if (fora) return; fora = true; ov.classList.add('sai'); document.removeEventListener('keydown', tecla, true);
      setTimeout(() => {
        cancelAnimationFrame(id); removeEventListener('resize', mede2); ov.remove();
        if (ligado) { Object.assign(P, { x: Math.max(70, innerWidth - 120), y: alt() + 10, vx: 0, vy: 0, modo: 'cai', surf: null, dir: -1 }); setTimeout(() => diz('Oi!'), 900); }
        if (fim) fim();
      }, 460);
    };
    mede2(); addEventListener('resize', mede2); ov.onclick = sai; document.addEventListener('keydown', tecla, true);
    const suave = (v) => { v = lim(v, 0, 1); return v * v * (3 - 2 * v); };
    const mola = (v) => (v <= 0 ? 0 : v >= 1 ? 1 : 1 + Math.pow(2, -9 * v) * Math.sin((v * 7 - 0.75) * 2.094));
    function passo(now) {
      id = requestAnimationFrame(passo);
      const t = (now - t0) / 1000, m = Math.min(W, H), z = suave((t - 2.7) / 1.2);        // z: 0 = roda de perto, 1 = fileira de longe
      x.setTransform(d, 0, 0, d, 0, 0); x.clearRect(0, 0, W, H);
      const cols = W < H * 0.8 ? Math.ceil(n / 2) : n, lin = Math.ceil(n / cols);                 // em tela em pé, duas fileiras
      const nR = Math.max(26, n * 3.9), u1 = m * 0.68 / nR, u2 = Math.min(W / (cols * 19.5), H / (lin > 1 ? 80 : 52)), u = u1 + (u2 - u1) * z, R = nR * u1, yFila = H * 0.74;
      for (let i = 0; i < n; i++) {
        const k = ks[i], a = -Math.PI / 2 + (i + 0.5) * 2 * Math.PI / n, ent = mola((t - 0.15 - i * 0.2) / 0.75);
        if (ent <= 0) continue;
        const acena = t > 4.0, tp = t + i * 0.37, p = pose(acena ? 'aceno' : 'parado', tp); p.lx = 0; p.ly = 0; p.beira = false;
        const sobe = acena ? Math.abs(Math.sin((t - 4.0) * 5 - i * 0.6)) * (t < 5.6 ? 1.6 : 0.5) * u : 0, longe = (1 - ent) * 13 * u1 * (1 - z);
        const cx = (W / 2 + Math.cos(a) * (R + longe)) * (1 - z) + (W / 2 + ((i % cols) - ((i < cols * (lin - 1) ? cols : n - cols * (lin - 1)) - 1) / 2) * 19 * u2) * z;
        const cy = (H / 2 + Math.sin(a) * (R + longe)) * (1 - z) + (yFila - (lin - 1 - Math.floor(i / cols)) * 25 * u2) * z - sobe;
        let r = a - Math.PI / 2; if (r > Math.PI) r -= 2 * Math.PI; if (r < -Math.PI) r += 2 * Math.PI;      // cabeça para o centro da roda
        const L = ordena(modelo(k, generoOriginal(k), '', p, tp)), g = apoio(L);
        x.save(); x.translate(cx, cy); x.rotate(r * (1 - z)); for (const b of L) caixa(x, b, u, -3.5 * KX * u, g * u); x.restore();
        if (acena && t > 4.1 + i * 0.12 && t < 5.7) balaoC(x, FALAS[i % FALAS.length], cx, cy - medidas(k, generoOriginal(k)).topo * u - 10, Math.max(11, u * 1.5));
      }
      if (t > 5.3) logo.classList.add('on');
      if (t > 7.6) sai();
    }
    id = requestAnimationFrame(passo);
  }
  function escolha(fim) {
    const feito = () => { M.db.settings.petVisto = true; M.save(); if (fim) fim(); };
    if (!M.modal || q('#cPet')) return feito();
    const m = M.modal(`<div class="modal-h"><h2>${M.uiIc('diversao', '🐾')} Você ganhou um mascote</h2><button class="icon-btn" id="x" aria-label="Fechar">${M.uiIc('fechar', '✕')}</button></div>
      <div class="modal-b pet-boas"><p>Ele mora na sua tela: digita junto com você, comemora cada tarefa e dá para pegar e soltar em cima dos quadros. Escolha o seu, ou desligue na chavinha.</p>
      ${cfgHTML(true)}<div class="row" style="justify-content:flex-end;margin-top:10px"><button class="btn" id="petOk" style="flex:none">Concluir</button></div></div>`, { small: true, onClose: feito });
    cfgBind(); m.querySelector('#x').onclick = M.closeModal; m.querySelector('#petOk').onclick = M.closeModal;
  }
  // A abertura é devida na primeira vez e uma vez depois de cada atualização (settings.petAbertura guarda a versão em que ela tocou).
  // No computador ela toca antes da janela de novidades (M.mostrarNovidades espera por ela); no celular, logo depois de carregar.
  // Nunca cobre uma janela aberta e não toca em navegador controlado por teste automático (navigator.webdriver), a não ser com window.__petIntro.
  let versaoApp = '', introP = null;
  const pegaVersao = async () => { if (!versaoApp) { try { versaoApp = String((await M.api('/api/versao')).versao || ''); } catch (_) {} } return versaoApp; };
  const emTeste = () => !!navigator.webdriver && !window.__petIntro;
  function intro() {
    return introP || (introP = (async () => {
      const st = M.db.settings, v = await pegaVersao();
      if (ehModerno() || emTeste() || (st.petVisto && (!v || st.petAbertura === v))) return false;
      if ((M.modalOpen && M.modalOpen()) || q('.pet-ola')) return false;         // fica para a próxima entrada
      await new Promise((r) => abertura(r));
      if (v) { st.petAbertura = v; M.save(); }
      return true;
    })());
  }
  if (typeof M.mostrarNovidades === 'function') { const mn = M.mostrarNovidades; M.mostrarNovidades = async function () { try { await intro(); } catch (_) {} return mn.apply(this, arguments); }; }
  // depois da abertura: na primeira vez, espera as janelas da entrada (novidades e IA) fecharem e abre a escolha; o tutorial fica para depois
  function entrada() {
    let livre = 0;
    const fim = () => { pendente = false; if (tourAdiado && M.tourTalvez) { const pg = tourAdiado; tourAdiado = null; M.tourTalvez(pg); } };
    const espera = () => {
      if ((M.modalOpen && M.modalOpen()) || q('.pet-ola')) { livre = 0; return setTimeout(espera, 700); }
      if (++livre < 2) return setTimeout(espera, 700);
      escolha(fim);
    };
    setTimeout(async () => {
      try { await intro(); } catch (_) {}
      if (ehModerno() || M.db.settings.petVisto || emTeste()) return fim();
      espera();
    }, 1500);
  }
  if (typeof M.tourTalvez === 'function') { const tt = M.tourTalvez; M.tourTalvez = function (pg) { if (pendente) { tourAdiado = pg; return; } return tt.apply(this, arguments); }; }

  // a logo do menu (cubinho + MYLOOT) é o botão da intro: toca a abertura de novo e volta para o Início
  const marca = q('#side .brand');
  if (marca) {
    marca.setAttribute('role', 'button'); marca.tabIndex = 0; marca.title = 'Ir para o Início';
    const intro = () => {
      if (ehModerno()) { document.body.classList.remove('menu'); if (M.go) M.go('home'); return; }
      if (q('.pet-ola') || (M.modalOpen && M.modalOpen())) return;
      abertura(() => { document.body.classList.remove('menu'); if (M.go) M.go('home'); });
    };
    marca.addEventListener('click', intro);
    marca.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); intro(); } });
  }

  // ----- reações ao uso: XP, tarefa concluída, subir de nível e IA trabalhando -----
  function embrulha(nome, depois) {
    const f = M[nome]; if (typeof f !== 'function') return;
    M[nome] = function () { const r = f.apply(this, arguments); try { if (ligado) depois(r, arguments); } catch (_) {} return r; };
  }
  embrulha('award', (dado, a) => { festa(a[0] === 'task' ? 1.8 : 1); if (a[0] === 'task' || Math.random() < 0.3) diz(um(a[0] === 'task' ? F.tarefaFeita : F.xp)); });
  embrulha('levelUp', () => { festa(4, true); diz(um(F.nivel), 3500); });
  embrulha('api', (r, a) => {
    if (a[0] !== '/api/ai' || !r || !r.finally) return;
    iaPend++; if (iaPend === 1) diz(um(F.ia));
    r.finally(() => { iaPend = Math.max(0, iaPend - 1); }).catch(() => {});
  });

  // durante a conversa por voz o mascote vira o controle flutuante (voz-vivo.js): o daqui se recolhe e volta no fim
  const naVoz = (on) => { guardado2 = !!on; if (el) el.classList.toggle('na-voz', guardado2); if (guardado2) solta(); else { ult = performance.now(); desperta(300); } };
  const figura = (c, a, t) => { const k = cfg(); retrato(c, k.tipo, a, t, k.gen, k.cor || '', k.v); };
  let ultimaPagina;
  function reposicionar(pagina) {
    if (pagina === ultimaPagina && P.surf?.el?.isConnected) return;
    ultimaPagina = pagina;
    if (!ligado || seg || guardado2) return;
    requestAnimationFrame(() => {
      if (!ligado || seg || !ehModerno() || M.modalOpen() || pagina !== M.ui.page) return;
      P.olhou = P.pousou = -1e9;
      const paisagem = pagina === 'home' && superficies().find((local) => local.el?.matches('.dia'));
      const apoio = paisagem || apoioBarra();
      const direita = apoio && Math.max((apoio.l + apoio.r) / 2, apoio.r - meia() - 14);
      if (apoio && direita > apoio.l + meia() && !cobre(direita, apoio.y)) {
        P.x = direita;
        pousa(apoio, true);
      } else {
        for (const local of [...chaos(), ...superficies()]) {
          const ponto = livre(local);
          if (ponto == null) continue;
          P.x = ponto;
          pousa(local, true);
          break;
        }
      }
      desperta(180);
    });
  }
  M.pet = { TIPOS, aplica, reposicionar, diz, festa, cfgHTML, cfgBind, retrato, abertura, estado: P, naVoz, figura, ligado: () => ligado };
})();
