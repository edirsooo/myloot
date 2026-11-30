// Tela do MyLoot no celular. Fala só com a porta do celular (mobile/index.js).
// O que vem do computador entra na página como texto (createElement/textContent), nunca como HTML.
(function () {
  'use strict';
  const LS = { visual: 'ml.mobile.visual', theme: 'ml.mobile.theme' }, GUARDA = 'ml.mobile.rascunhos';
  const ler = (onde, k) => { try { return window[onde].getItem(k); } catch (_) { return null; } };
  const gravar = (onde, k, v) => { try { if (v === null) window[onde].removeItem(k); else window[onde].setItem(k, v); } catch (_) {} };
  const bytesDe = (s) => new TextEncoder().encode(String(s || '')).length;
  const espera = (ms) => new Promise((ok) => setTimeout(ok, ms));
  const $ = (sel) => document.querySelector(sel);
  const TEXTO_CHAT = 32 * 1024, TEXTO_VIDEO = 12000, PRAZO_REDE = 20000, SILENCIO = 35000, MINIMO = 12;
  const SEM_CONEXAO = 'Sem conexão com o computador. Confira o Tailscale e se o MyLoot está aberto.';
  const SAIU = 'A sessão deste aparelho terminou ou foi retirada no computador. Para voltar, pareie de novo.';

  function h(tag, attrs, ...filhos) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'value') el.value = v;
      else if (k === 'checked' || k === 'disabled') el[k] = !!v;
      else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else el.setAttribute(k, v === true ? '' : String(v));
    }
    for (const f of filhos.flat(Infinity)) if (f != null && f !== false) el.append(f);
    return el;
  }
  const bt = (texto, fn, cls = '', extra = {}) => h('button', { type: 'button', class: ('ml-btn ' + cls).trim(), onclick: fn, ...extra }, texto);

  // ---------- aparência ----------
  const CORES = { voxel: { dark: '#0b1122', light: '#ffffff' }, modern: { dark: '#1d2026', light: '#ffffff' } };
  const mqClaro = matchMedia('(prefers-color-scheme: light)');
  let prefVisual = ler('localStorage', LS.visual) === 'modern' ? 'modern' : 'voxel';
  let prefTema = ['light', 'dark'].includes(ler('localStorage', LS.theme)) ? ler('localStorage', LS.theme) : 'system';
  function aparencia() {
    const tema = prefTema === 'system' ? (mqClaro.matches ? 'light' : 'dark') : prefTema;
    Object.assign(document.documentElement.dataset, { visual: prefVisual, theme: tema });
    const m = $('meta[name="theme-color"]'); if (m) m.content = CORES[prefVisual][tema];
  }
  aparencia();
  mqClaro.addEventListener?.('change', aparencia);
  // No iPhone o teclado cobre a página em vez de encolher: a altura acompanha o que está visível.
  const vv = window.visualViewport;
  function altura() {
    if (!vv || vv.scale > 1.01) return; // com zoom, a página fica como está
    document.documentElement.style.setProperty('--alto', Math.round(vv.height) + 'px');
    if (vv.offsetTop > 0 || scrollY > 0) scrollTo(0, 0);
  }
  if (vv) { vv.addEventListener('resize', altura); vv.addEventListener('scroll', altura); altura(); }

  // ---------- estado ----------
  const S = {
    fase: 'carregando', // carregando | parear | pronto
    sessao: null, aviso: '', offline: false, voltando: false, aba: 'chat', saiuEm: 0, timer: null, recuo: 2000, desvio: 0,
    chat: { lista: null, id: null, detalhe: null, gen: 0, sse: null, enviando: false, erro: '' },
    video: { lista: null, id: null, detalhe: null, gen: 0, sse: null, enviando: false, erro: '', conflito: null },
    rasc: { chat: new Map(), video: new Map() }, rol: new Map(),
  };
  let W = null; // elementos da área de trabalho
  const pair = { esperando: null, erro: '', codigo: '', apelido: '', relogio: null, volta: null, gen: 0 };

  function toast(msg, ms = 4500) {
    const el = h('div', { class: 'ml-toast' }, msg), box = $('#toasts');
    while (box.childElementCount > 2) box.firstElementChild.remove();
    box.append(el);
    setTimeout(() => el.remove(), ms);
  }

  // ---------- rascunhos ----------
  // Ficam nesta aba do navegador (o iPhone recarrega a página sozinho), presos a este pareamento. Saem quando a sessão termina.
  function guardaRascunhos() {
    if (!S.sessao) return;
    const limpa = (M) => [...M].filter(([, r]) => r.texto || r.envio);
    const o = { de: S.sessao.criadoEm, chat: limpa(S.rasc.chat), video: limpa(S.rasc.video) };
    gravar('sessionStorage', GUARDA, o.chat.length || o.video.length ? JSON.stringify(o) : null);
  }
  function trazRascunhos() {
    try {
      const o = JSON.parse(ler('sessionStorage', GUARDA));
      if (!o || o.de !== S.sessao.criadoEm) return;
      for (const t of ['chat', 'video']) for (const [id, r] of o[t]) if (!S.rasc[t].has(id)) S.rasc[t].set(id, r);
    } catch (_) {}
  }
  function novoCodigo() {
    const b = crypto.getRandomValues(new Uint8Array(16)); b[6] = (b[6] & 15) | 64; b[8] = (b[8] & 63) | 128;
    const x = [...b].map((n) => n.toString(16).padStart(2, '0')).join('');
    return [x.slice(0, 8), x.slice(8, 12), x.slice(12, 16), x.slice(16, 20), x.slice(20)].join('-');
  }
  const camposDe = (r) => JSON.stringify([r.texto, r.para, r.escopo, r.t, r.tFim, r.rev]);
  // o mesmo pedido sai sempre com o mesmo código, até o computador confirmar; pedido diferente, código diferente
  function codigoDe(r, corpo) {
    const marca = JSON.stringify(corpo);
    if (!r.envio || r.envio.marca !== marca) r.envio = { id: novoCodigo(), marca };
    r.envio.campos = camposDe(r);
    guardaRascunhos();
    return r.envio.id;
  }
  // O computador já tem este pedido? Então o rascunho pode sair. O que ele recebeu mas não conseguiu mandar continua escrito.
  function confere(t, id, pedidos) {
    const r = S.rasc[t].get(id), p = r && r.envio && pedidos.find((x) => x.id === r.envio.id), aqui = S[t].id === id;
    if (!p) return;
    if (p.estado === 'interrompido') { if (aqui) S[t].erro = (p.motivo || 'O computador recebeu o pedido, mas não conseguiu mandar para a IA.') + ' O texto continua aqui para você tentar de novo.'; }
    else { if (camposDe(r) === r.envio.campos) { r.texto = ''; r.tocado = false; } if (aqui) S[t].erro = ''; } // mudou qualquer campo: o rascunho fica
    r.envio = null; guardaRascunhos();
    if (aqui) S[t].form?.atualiza(true);
  }

  // ---------- rede ----------
  class ApiErro extends Error { constructor(status, code, message, extra = {}) { super(message); Object.assign(this, { status, code, extra }); } }
  async function cru(metodo, rota, corpo) {
    const ac = new AbortController(), t = setTimeout(() => ac.abort(), PRAZO_REDE);
    const headers = metodo !== 'POST' ? {} : { 'Content-Type': 'application/json', 'X-MyLoot-Mobile': '1', ...(S.sessao ? { 'X-MyLoot-CSRF': S.sessao.csrf } : {}) };
    try {
      const res = await fetch('/api/mobile' + rota, { method: metodo, cache: 'no-store', credentials: 'same-origin', redirect: 'error', signal: ac.signal, headers, body: metodo === 'POST' ? JSON.stringify(corpo || {}) : undefined });
      const hora = Date.parse(res.headers.get('date')); if (hora) S.desvio = hora - Date.now(); // o prazo vale pelo relógio do computador
      const j = await res.json().catch((e) => { if (e instanceof SyntaxError) return null; throw e; });
      return { status: res.status, ok: res.ok && !!j, j };
    } catch (_) { return { status: 0, ok: false, j: null }; }
    finally { clearTimeout(t); }
  }
  // Outra aba pareou de novo enquanto esta estava parada: o que foi escrito no pareamento antigo sai e a página recomeça.
  function outroPareamento(s) {
    if (!S.sessao || S.sessao.criadoEm === s.criadoEm) return false;
    S.rasc.chat.clear(); S.rasc.video.clear(); gravar('sessionStorage', GUARDA, null);
    location.reload();
    return true;
  }
  async function api(metodo, rota, corpo) {
    let r = await cru(metodo, rota, corpo);
    if (r.status === 403 && r.j?.erro?.code === 'csrf') { // o MyLoot reabriu no computador: pega a senha nova e repete uma vez
      const s = await cru('GET', '/session');
      if (s.ok) {
        if (outroPareamento(s.j)) throw new ApiErro(401, 'session', SAIU); // nada do pareamento antigo é reenviado
        S.sessao = s.j; r = await cru(metodo, rota, corpo);
      } else r = s;
    }
    const e = r.j?.erro || {}, parear = rota.startsWith('/pair');
    if (r.ok) { if (!parear) marcaOffline(false); return r.j; }
    if (r.status === 401 && !parear) { encerra(S.fase === 'pronto' ? SAIU : ''); throw new ApiErro(401, 'session', SAIU); }
    if (!r.status || r.status === 502 || r.status === 504 || e.code === 'unavailable' || !r.j) { if (!parear) marcaOffline(true); throw new ApiErro(0, 'network', SEM_CONEXAO); }
    throw new ApiErro(r.status, e.code, String(e.message || 'O computador não conseguiu responder agora.'), e);
  }
  const avisa = (e) => { if (e.status && e.status !== 401) toast(e.message); };

  function marcaOffline(sim) {
    if (S.fase === 'parear') sim = false;
    if (!sim) { clearTimeout(S.timer); S.timer = null; S.recuo = 2000; }
    if (S.offline !== sim) { S.offline = sim; pintaConexao(); }
    if (sim && !S.timer && !S.voltando) { S.timer = setTimeout(() => { S.timer = null; reconectar(); }, S.recuo); S.recuo = Math.min(15000, S.recuo * 1.5); }
  }
  function pintaConexao() {
    const p = $('#connPill'), b = $('#btnReconectar');
    $('#offlineBar').hidden = !S.offline || S.fase !== 'pronto';
    b.disabled = S.voltando; b.textContent = S.voltando ? 'Tentando…' : 'Tentar reconectar';
    p.hidden = S.fase !== 'pronto';
    p.className = 'ml-pill ' + (S.offline ? 'err' : 'ok'); p.textContent = S.offline ? 'Sem conexão' : 'Conectado';
    for (const el of document.querySelectorAll('[data-acao-online]')) el.disabled = S.offline || el.dataset.travado === '1';
    $('#aparelhoInfo').textContent = S.sessao ? S.sessao.apelido : S.fase === 'parear' ? 'Aparelho ainda não pareado' : 'Conectando…';
  }
  async function reconectar() {
    if (S.voltando || S.fase === 'parear') return;
    clearTimeout(S.timer); S.timer = null; S.voltando = true; pintaConexao();
    let ok = false;
    try { await entrar(); ok = !S.offline; } catch (e) { if (S.fase === 'carregando') pintaSemEntrar(e); else avisa(e); }
    S.voltando = false;
    if (!ok && S.fase !== 'parear') marcaOffline(true);
    pintaConexao();
  }
  async function entrar() {
    const s = await api('GET', '/session'), novo = S.fase !== 'pronto' || !W;
    if (outroPareamento(s)) return;
    S.sessao = s; S.fase = 'pronto'; S.aviso = ''; trazRascunhos();
    if (novo) montaArea();
    pintaConexao();
    await retoma();
  }
  // volta da suspensão, da queda ou de outra aba: confere tudo de novo, sem mexer no que está escrito nem na posição
  async function retoma() {
    if (S.fase !== 'pronto') return;
    await Promise.all([carregaLista('chat'), carregaLista('video')]);
    const t = S.aba, id = S[t].id;
    if (id && (await refresca(t)) && S[t].id === id && S.aba === t) ligaFluxo(t, id);
  }
  function encerra(motivo) {
    fechaModal();
    for (const t of ['chat', 'video']) { paraFluxo(t); S[t].gen++; Object.assign(S[t], { id: null, detalhe: null, lista: null, form: null, rolo: null, enviando: false, erro: '', conflito: null }); }
    clearTimeout(S.timer);
    gravar('sessionStorage', GUARDA, null);
    Object.assign(S, { sessao: null, offline: false, timer: null, fase: 'parear', aviso: motivo || '' });
    S.rasc.chat.clear(); S.rasc.video.clear();
    S.rol.clear(); W = null;
    pintaPareamento(); pintaConexao();
  }
  function pintaSemEntrar(e) {
    $('#app').replaceChildren(h('div', { class: 'ml-pair-wrap' }, h('section', { class: 'ml-card', role: 'status' },
      h('h2', null, e.status ? 'O computador não deixou entrar' : 'Sem conexão com o computador'),
      h('p', null, e.status ? e.message : 'Confira, nesta ordem:'),
      e.status ? null : h('ol', { class: 'ml-passos' }, h('li', null, 'O Tailscale está ligado neste celular.'), h('li', null, 'O computador está ligado e acordado.'), h('li', null, 'O MyLoot está aberto no computador, com o acesso pelo celular ligado.')),
      bt('Tentar de novo', reconectar, '', { id: 'btnTentar' }), h('p', { class: 'ml-dica-pc' }, 'Esta tela também tenta sozinha de tempos em tempos.'))));
  }

  // ---------- texto com formatação simples ----------
  function inline(alvo, txt) {
    const re = /`([^`\n]+)`|\*\*([^*\n]+)\*\*|\[([^\]\n]+)\]\(([^)\s]+)\)/g;
    let i = 0, m;
    while ((m = re.exec(txt))) {
      if (m.index > i) alvo.append(txt.slice(i, m.index));
      if (m[1] != null) alvo.append(h('code', null, m[1]));
      else if (m[2] != null) alvo.append(h('strong', null, m[2]));
      else alvo.append(m[3] + ' (' + m[4] + ')');
      i = re.lastIndex;
    }
    if (i < txt.length) alvo.append(txt.slice(i));
    return alvo;
  }
  function formata(t) {
    const frag = document.createDocumentFragment(), L = String(t || '').split('\n');
    const cel = (l) => l.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
    const ITEM = /^\s*(?:[-*+]|\d+[.)])\s+/;
    for (let i = 0; i < L.length;) {
      const l = L[i]; let m;
      if ((m = /^\s*(`{3,}|~{3,})\s*([\w+#.-]*)/.exec(l))) {
        const b = [];
        for (i++; i < L.length && !L[i].trim().startsWith(m[1]); i++) b.push(L[i]);
        i++;
        const cod = b.join('\n');
        frag.append(h('div', { class: 'ml-cod' }, h('div', { class: 'ml-cod-h' }, h('span', null, m[2] || 'texto'), bt('Copiar', () => copia(cod), 'ghost')), h('pre', { tabindex: '0' }, h('code', null, cod))));
      } else if ((m = /^(#{1,6})\s+(.*)/.exec(l))) { frag.append(inline(h('h' + Math.min(5, m[1].length + 2)), m[2])); i++; }
      else if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(l)) { frag.append(h('hr')); i++; }
      else if (ITEM.test(l)) {
        const num = /^\s*\d/.test(l), ul = h(num ? 'ol' : 'ul', num ? { start: parseInt(l, 10) } : null);
        for (; i < L.length && ITEM.test(L[i]); i++) ul.append(inline(h('li'), L[i].replace(ITEM, '')));
        frag.append(ul);
      } else if (/^\s*\|.*\|\s*$/.test(l) && /^\s*\|[\s:|-]+$/.test(L[i + 1] || '')) {
        const corpo = h('tbody'), tb = h('table', null, h('thead', null, h('tr', null, cel(l).map((c) => inline(h('th'), c)))), corpo);
        for (i += 2; i < L.length && /^\s*\|/.test(L[i]); i++) corpo.append(h('tr', null, cel(L[i]).map((c) => inline(h('td'), c))));
        frag.append(h('div', { class: 'ml-tab-wrap', tabindex: '0' }, tb));
      } else if (/^\s*>/.test(l)) {
        const q = h('blockquote');
        for (; i < L.length && /^\s*>/.test(L[i]); i++) { inline(q, L[i].replace(/^\s*>\s?/, '')); q.append(h('br')); }
        frag.append(q);
      } else if (!l.trim()) i++;
      else {
        const p = h('p');
        for (let n = 0; i < L.length && (!n || (L[i].trim() && !/^\s*(`{3,}|~{3,}|#{1,6}\s|[-*+]\s|\d+[.)]\s|>|\|)/.test(L[i]))); n++, i++) { if (n) p.append(h('br')); inline(p, L[i]); }
        frag.append(p);
      }
    }
    return frag;
  }
  function copia(t) { (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(() => toast('Copiado.'), () => toast('Não deu para copiar.')); }
  const quando = (t) => { const d = new Date(t); return t && !isNaN(d) ? d.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : ''; };
  const tempo = (s) => { if (typeof s !== 'number' || !Number.isFinite(s)) return ''; const d = Math.round(s * 10); return Math.floor(d / 600) + ':' + String(Math.floor((d % 600) / 10)).padStart(2, '0') + ',' + (d % 10); };
  const emTexto = (s) => String(Math.round(s * 1000) / 1000).replace('.', ',');
  // aceita 12,5 · 12.5 · 1:02,5. Devolve null se não for um instante.
  function instante(t) {
    const m = /^(?:(\d{1,5}):(?=[0-5]?\d(?:[.,]|$)))?(\d{1,6}(?:[.,]\d+)?)$/.exec(String(t).trim());
    const s = m ? Number(m[1] || 0) * 60 + Number(m[2].replace(',', '.')) : NaN;
    return Number.isFinite(s) && s <= 7 * 86400 ? s : null;
  }

  const ESTADO = {
    recebido: ['Recebido no computador', 'info'], aguardando_confirmacao: ['Aguardando confirmação no computador', 'warn'], na_fila: ['Na fila', 'info'], respondendo: ['Respondendo…', 'info'],
    aguardando_resposta: ['Aguardando uma decisão', 'warn'], concluido: ['Concluído', 'ok'], falhou: ['Falhou', 'err'], cancelado: ['Cancelado', ''], interrompido: ['Interrompido', 'err'],
    recusado: ['Recusado no computador', 'err'], retirado: ['Retirado: o acesso mudou', 'err'], expirado: ['Expirou sem confirmação', 'err'],
  };
  const EM_CURSO = ['recebido', 'aguardando_confirmacao', 'na_fila', 'respondendo', 'aguardando_resposta'];
  const V_ESTADO = { idle: 'Pronto para começar', aguardando: 'Aguardando os primeiros quadros', running: 'Gerando o vídeo', parando: 'Parando', done: 'Vídeo pronto', failed: 'Terminou com erro', cancelled: 'Cancelado', interrompido: 'Interrompido' };
  const V_COR = { done: 'ok', failed: 'err', interrompido: 'err', running: 'info', aguardando: 'info' };
  const pilula = (t, cor) => h('span', { class: ('ml-pill ' + (cor || '')).trim() }, t);
  const pilulaPedido = (p) => pilula(...(ESTADO[p.estado] || [String(p.estado), '']));

  // ---------- aparência e conta ----------
  let focoAntes = null;
  function fechaModal() { const o = $('#modalOverlay'); if (o.hidden) return; o.hidden = true; o.replaceChildren(); $('#shell').inert = false; focoAntes?.focus?.(); focoAntes = null; }
  function abreModal() {
    const o = $('#modalOverlay');
    const grupo = (nome, L, atual, escolhe) => h('div', { class: 'ml-field', role: 'group', 'aria-label': nome }, h('span', null, nome), h('div', { class: 'ml-seg' }, L.map(([v, t]) =>
      bt(t, (e) => { escolhe(v); aparencia(); for (const b of e.currentTarget.parentElement.children) { const on = b === e.currentTarget; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); } }, 'ghost' + (atual === v ? ' on' : ''), { 'aria-pressed': String(atual === v) }))));
    const sair = bt('Desconectar este aparelho', async () => {
      if (!sair.dataset.certeza) { sair.dataset.certeza = '1'; sair.textContent = 'Toque de novo para desconectar'; return; }
      sair.disabled = true;
      try { await api('POST', '/logout', {}); S.rasc.chat.clear(); S.rasc.video.clear(); encerra('Este aparelho foi desconectado.'); }
      catch (e) { if (e.status !== 401) toast(e.message); sair.disabled = S.offline; }
    }, 'danger', { 'data-acao-online': '1', disabled: S.offline });
    const fechar = bt('Fechar', fechaModal, 'ghost');
    o.replaceChildren(h('section', { class: 'ml-modal', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Aparência e aparelho' },
      h('div', { class: 'ml-modal-h' }, h('h2', null, 'Aparência e aparelho'), fechar),
      grupo('Estilo', [['voxel', 'Voxel'], ['modern', 'Moderno']], prefVisual, (v) => { prefVisual = v; gravar('localStorage', LS.visual, v); }),
      grupo('Tema', [['system', 'Automático'], ['light', 'Claro'], ['dark', 'Escuro']], prefTema, (v) => { prefTema = v; gravar('localStorage', LS.theme, v); }),
      S.sessao ? h('div', { class: 'ml-field' }, h('span', null, 'Aparelho'), h('p', null, S.sessao.apelido + ' · vale até ' + new Date(S.sessao.expiraEm).toLocaleDateString('pt-BR')), sair) : null));
    focoAntes = document.activeElement; o.hidden = false; $('#shell').inert = true; fechar.focus();
  }

  // ---------- pareamento ----------
  function pintaPareamento() {
    clearInterval(pair.relogio); clearTimeout(pair.volta);
    const gen = ++pair.gen, app = $('#app'), erro = h('div', { class: 'ml-alerta', role: 'alert', hidden: !pair.erro }, pair.erro);
    const diz = (t) => { pair.erro = t; erro.textContent = t; erro.hidden = !t; };
    if (pair.esperando) {
      const falta = h('strong', null), e = pair.esperando;
      const anda = () => { const s = Math.max(0, Math.round((e.ate - Date.now()) / 1000)); falta.textContent = Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
      anda(); pair.relogio = setInterval(anda, 1000);
      app.replaceChildren(h('div', { class: 'ml-pair-wrap' }, h('section', { class: 'ml-card' },
        h('h2', null, 'Agora confirme no computador'),
        h('div', { class: 'ml-pair-wait' }, h('p', { role: 'status' }, 'Aguardando confirmação no computador'), h('strong', null, e.apelido),
          h('p', null, 'No MyLoot do computador, em Configurações → Acesso pelo celular, clique em "Confirmar este aparelho". Esta tela continua sozinha.'), h('p', null, 'Tempo restante: ', falta)),
        erro, bt('Voltar e digitar outro código', () => { pair.esperando = null; pair.erro = ''; pintaPareamento(); }, 'ghost'))));
      const ve = async () => {
        let r; try { r = await api('POST', '/pair/finish', {}); if (gen !== pair.gen) return; diz(''); }
        catch (x) { if (gen !== pair.gen) return; if (x.code === 'pair_closed') { pair.esperando = null; pair.erro = x.message; return pintaPareamento(); } diz(x.message); }
        if (r && r.estado === 'pronto') { pair.esperando = null; pair.gen++; clearInterval(pair.relogio); S.fase = 'carregando'; app.replaceChildren(h('p', { class: 'ml-carregando', role: 'status' }, 'Entrando…')); return reconectar(); }
        pair.volta = setTimeout(ve, 1500);
      };
      pair.volta = setTimeout(ve, 800);
      return;
    }
    const cod = h('input', { type: 'text', id: 'pairCodigo', class: 'ml-input ml-code-input', inputmode: 'numeric', autocomplete: 'one-time-code', placeholder: '0000 0000', maxlength: '12', value: pair.codigo, oninput: () => { pair.codigo = cod.value; } });
    const nome = h('input', { type: 'text', id: 'pairApelido', class: 'ml-input', maxlength: '40', autocomplete: 'off', placeholder: 'Ex.: Meu celular', value: pair.apelido, oninput: () => { pair.apelido = nome.value; } });
    const ir = h('button', { type: 'submit', class: 'ml-btn', id: 'btnParear' }, 'Parear aparelho');
    const manda = async (ev) => {
      ev.preventDefault();
      if (ir.disabled) return;
      const codigo = cod.value.replace(/\D/g, ''), apelido = nome.value.trim();
      if (codigo.length !== 8) { diz('Digite os 8 números que aparecem no computador.'); return cod.focus(); }
      if (!apelido) { diz('Dê um nome a este aparelho, para reconhecê-lo no computador.'); return nome.focus(); }
      ir.disabled = true; ir.textContent = 'Enviando…'; diz('');
      try {
        const r = await api('POST', '/pair', { codigo, apelido });
        if (gen !== pair.gen) return;
        S.aviso = ''; pair.codigo = ''; pair.esperando = { apelido: r.apelido, ate: r.expiraEm - S.desvio }; pintaPareamento();
      } catch (e) { diz(e.message); ir.disabled = false; ir.textContent = 'Parear aparelho'; }
    };
    app.replaceChildren(h('div', { class: 'ml-pair-wrap' }, h('form', { class: 'ml-card', novalidate: true, onsubmit: manda },
      h('h2', null, 'Parear este aparelho'),
      S.aviso ? h('div', { class: 'ml-alerta warn', role: 'status' }, S.aviso) : null,
      h('p', null, 'No computador, abra o MyLoot em Configurações → Acesso pelo celular e clique em "Parear aparelho". Digite aqui o código que aparecer.'),
      h('label', { class: 'ml-field' }, h('span', null, 'Código de 8 números'), cod), h('label', { class: 'ml-field' }, h('span', null, 'Nome deste aparelho'), nome), erro, ir,
      h('p', { class: 'ml-dica-pc' }, 'O computador precisa ficar ligado, acordado, com o Tailscale conectado e o MyLoot aberto.'))));
  }

  // ---------- área de trabalho ----------
  const TIPO = {
    chat: { tab: 'tabChat', rot: 'Conversas', vazio: 'Escolha uma conversa para acompanhar ou mandar pedidos.', nada: 'Nenhuma conversa liberada para este aparelho. No computador, em Configurações → Acesso pelo celular, clique em "O que ele vê".', foi: 'Esta conversa não está mais disponível para este aparelho.' },
    video: { tab: 'tabVideo', rot: 'Vídeos', vazio: 'Escolha um vídeo para acompanhar ou pedir correções.', nada: 'Nenhum vídeo liberado para este aparelho. No computador, em Configurações → Acesso pelo celular, clique em "O que ele vê".', foi: 'Este vídeo não está mais disponível para este aparelho.' },
  };
  function montaArea() {
    W = {};
    const abas = h('div', { class: 'ml-tabs', role: 'tablist', 'aria-label': 'Áreas', onkeydown: (e) => { if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { const t = S.aba === 'chat' ? 'video' : 'chat'; trocaAba(t); W[t].tab.focus(); } } });
    const paineis = Object.entries(TIPO).map(([t, T]) => {
      const x = W[t] = {};
      x.tab = h('button', { type: 'button', role: 'tab', id: T.tab, class: 'ml-tab', 'aria-controls': 'ws-' + t, onclick: () => trocaAba(t) }, (t === 'chat' ? '💬 ' : '🎬 ') + T.rot);
      x.lista = h('div', { class: 'ml-lista' }, h('p', { class: 'ml-vazio', role: 'status' }, 'Carregando…'));
      x.det = h('section', { class: 'ml-detail', 'aria-label': t === 'chat' ? 'Conversa aberta' : 'Vídeo aberto' }, h('p', { class: 'ml-vazio' }, T.vazio));
      x.ws = h('div', { class: 'ml-workspace', id: 'ws-' + t, role: 'tabpanel', 'aria-labelledby': T.tab, 'data-aberto': '0' },
        h('aside', { class: 'ml-sidebar' }, h('div', { class: 'ml-sidebar-top' }, h('h2', null, T.rot), bt('Atualizar', () => carregaLista(t), 'ghost')), x.lista), x.det);
      abas.append(x.tab);
      return x.ws;
    });
    $('#app').replaceChildren(abas, ...paineis);
    pintaAbas();
  }
  function pintaAbas() { for (const t of Object.keys(TIPO)) { const on = S.aba === t; W[t].tab.setAttribute('aria-selected', String(on)); W[t].tab.tabIndex = on ? 0 : -1; W[t].ws.hidden = !on; } }
  const noFim = (el) => el.scrollHeight - el.scrollTop - el.clientHeight < 90;
  // quem está no fim da conversa continua no fim quando o teclado abre ou a caixa de baixo cresce
  let preso = false;
  const ro = new ResizeObserver(() => { const r = S.chat.rolo; if (r && preso && r.clientHeight) r.scrollTop = r.scrollHeight; });
  const guardaRolagem = (t) => { const A = S[t]; if (A.id && A.rolo && A.rolo.clientHeight) S.rol.set(t + A.id, { y: A.rolo.scrollTop, fim: t === 'chat' && noFim(A.rolo) }); };
  const poeRolagem = (t) => { const A = S[t], r = S.rol.get(t + A.id); if (A.rolo) A.rolo.scrollTop = !r || r.fim ? (t === 'chat' ? A.rolo.scrollHeight : 0) : r.y; };
  async function trocaAba(t) {
    if (S.aba === t || !W) return;
    guardaRolagem(S.aba); paraFluxo(S.aba); S.aba = t; pintaAbas(); poeRolagem(t);
    carregaLista(t);
    const id = S[t].id;
    if (id && (await refresca(t)) && S.aba === t && S[t].id === id) ligaFluxo(t, id);
  }
  async function carregaLista(t) {
    if (!W) return;
    try { const r = await api('GET', '/' + t); if (!W) return; S[t].lista = r.itens; pintaLista(t); } catch (e) { avisa(e); }
  }
  function pintaLista(t) {
    const A = S[t], x = W && W[t]; if (!x || !A.lista) return;
    const marca = JSON.stringify([A.lista, A.id]); if (x.marca === marca) return; x.marca = marca;
    const foco = x.lista.contains(document.activeElement) ? document.activeElement.dataset.id : null;
    const sit = (c) => (t === 'video' ? [pilula('Revisão ' + c.revisao), pilula(V_ESTADO[c.situacao.estado] || c.situacao.estado, V_COR[c.situacao.estado])]
      : c.aguardando ? pilula('Aguardando uma decisão', 'warn') : c.respondendo ? pilula('Respondendo…', 'info') : c.estado !== 'active' ? pilula(c.estado === 'trashed' ? 'Na lixeira' : 'Arquivada') : null);
    x.lista.replaceChildren(...(A.lista.length ? A.lista.map((c) => h('button', { type: 'button', class: 'ml-item' + (c.id === A.id ? ' on' : ''), 'data-id': c.id, 'aria-current': c.id === A.id ? 'true' : null, onclick: () => abre(t, c.id) },
      h('span', { class: 'ml-item-tit' }, c.titulo), h('span', { class: 'ml-item-meta' }, sit(c), h('span', null, c.nivel === 'pedir' ? 'Pode pedir' : 'Só acompanhar'), h('span', null, quando(c.atualizadoEm))))) : [h('p', { class: 'ml-vazio' }, TIPO[t].nada)]));
    if (foco) [...x.lista.children].find((b) => b.dataset.id === foco)?.focus();
  }
  function fechaItem(t, motivo) {
    const A = S[t], id = A.id; guardaRolagem(t); paraFluxo(t); A.gen++; Object.assign(A, { id: null, detalhe: null, form: null, rolo: null, erro: '', conflito: null });
    if (!W) return;
    W[t].ws.dataset.aberto = '0'; W[t].det.replaceChildren(h('p', { class: 'ml-vazio' }, TIPO[t].vazio));
    pintaLista(t);
    if (motivo) toast(motivo); else [...W[t].lista.children].find((b) => b.dataset.id === id)?.focus();
    carregaLista(t);
  }
  const voltar = (t) => bt('← Voltar', () => fechaItem(t), 'ghost ml-voltar', { 'aria-label': 'Voltar para a lista' });

  async function abre(t, id) {
    const A = S[t];
    guardaRolagem(t); paraFluxo(t);
    const gen = ++A.gen, mesmo = A.id === id && A.detalhe;
    if (!mesmo) {
      Object.assign(A, { id, detalhe: null, form: null, rolo: null, erro: '', conflito: null });
      W[t].ws.dataset.aberto = '1';
      W[t].det.replaceChildren(h('header', { class: 'ml-detail-top' }, voltar(t)), h('p', { class: 'ml-vazio', role: 'status' }, 'Carregando…'));
      pintaLista(t);
    }
    try {
      const d = await api('GET', '/' + t + '/' + id);
      const hist = t === 'chat' ? await historia(id, d.ultimoEvento + 1, () => gen === A.gen) : null;
      if (gen !== A.gen) return;
      if (hist?.erro && !hist.itens.length) throw hist.erro;
      A.detalhe = d;
      confere(t, id, d.pedidos);
      if (t === 'chat') montaChat(hist); else montaVideo();
      poeRolagem(t);
      if (S.aba === t) ligaFluxo(t, id);
    } catch (e) {
      if (gen !== A.gen || e.status === 401) return;
      if (e.status === 404) return fechaItem(t, TIPO[t].foi);
      if (!mesmo) W[t].det.replaceChildren(h('header', { class: 'ml-detail-top' }, voltar(t)), h('div', { class: 'ml-vazio', role: 'alert' }, h('p', null, e.message), bt('Tentar de novo', () => abre(t, id), 'ghost')));
      else avisa(e);
    }
  }
  // Estado de agora do item aberto, sem redesenhar a conversa. false = não dá para seguir (saiu, reabriu ou está sem conexão).
  async function refresca(t) {
    const A = S[t], { id, gen } = A;
    if (!id) return false;
    if (!A.detalhe) { abre(t, id); return false; }
    try {
      const d = await api('GET', '/' + t + '/' + id);
      if (gen !== A.gen) return false;
      if (d.nivel !== A.detalhe.nivel) { abre(t, id); return false; } // o que dá para fazer mudou: refaz os cartões
      A.detalhe = d;
      if (t === 'chat') { A.runs = new Map(d.respostas.map((r) => [r.id, r.estado])); A.abertas = new Set(d.aprovacoes.map((a) => a.dados.approvalId)); pintaChat(); } else pintaVideo();
      recebePedidos(t, d.pedidos);
      return true;
    } catch (e) {
      if (gen !== A.gen) return false;
      if (e.status === 404) fechaItem(t, TIPO[t].foi);
      return e.status !== 404 && e.status !== 401 && e.status !== 0;
    }
  }
  function recebePedidos(t, L) { const A = S[t]; if (!A.detalhe) return; A.detalhe.pedidos = L; confere(t, A.id, L); pintaPedidos(t); }
  function umPedido(t, id, p) { const A = S[t]; if (A.id !== id || !A.detalhe) return confere(t, id, [p]); recebePedidos(t, [...A.detalhe.pedidos.filter((x) => x.id !== p.id), p].sort((a, b) => a.criadoEm - b.criadoEm)); }

  // ---------- ao vivo ----------
  function paraFluxo(t) { const s = S[t].sse; S[t].sse = null; if (s) { s.vivo = false; s.ac?.abort(); } }
  async function ligaFluxo(t, id) {
    paraFluxo(t);
    const A = S[t], c = A.sse = { vivo: true, ac: null }, segue = () => c.vivo && A.id === id;
    for (let falhas = 0; segue();) {
      const ac = c.ac = new AbortController(); let vigia, status = 0, desde = 0;
      const bate = () => { clearTimeout(vigia); vigia = setTimeout(() => ac.abort(), SILENCIO); }; // o computador dá sinal a cada 15 s
      try {
        bate();
        const res = await fetch('/api/mobile/' + t + '/' + id + '/events' + (t === 'chat' ? '?after=' + A.seq : ''), { cache: 'no-store', credentials: 'same-origin', redirect: 'error', signal: ac.signal });
        status = res.status;
        if (!segue()) return;
        if (res.ok) {
          desde = Date.now(); marcaOffline(false);
          const leitor = res.body.getReader(), dec = new TextDecoder();
          for (let buf = ''; ;) {
            const { done, value } = await leitor.read();
            if (done || !segue()) break;
            bate(); buf += dec.decode(value, { stream: true });
            for (let i; segue() && (i = buf.indexOf('\n\n')) >= 0; buf = buf.slice(i + 2)) recebe(t, buf.slice(0, i));
          }
        }
      } catch (_) {} finally { clearTimeout(vigia); ac.abort(); }
      if (!segue()) return;
      if (status === 401) return encerra(SAIU);
      if (status === 404) return fechaItem(t, TIPO[t].foi);
      if (status === 409) return abre(t, id); // ficou longe demais: recarrega a conversa
      if (!status || status === 502 || status === 503 || status === 504) { A.sse = null; return marcaOffline(true); } // quem religa é a reconexão
      falhas = desde && Date.now() - desde > 10000 ? 0 : falhas + 1;
      await espera(Math.min(10000, 300 * 2 ** falhas));
      // caiu depois de aberta: pode ter mudado a permissão ou a sessão
      if (!segue()) return;
      if (!(await refresca(t))) { if (A.sse === c) A.sse = null; return; }
    }
  }
  function recebe(t, bloco) {
    let tipo = '', dados = '';
    for (const l of bloco.split('\n')) if (l.startsWith('event:')) tipo = l.slice(6).trim(); else if (l.startsWith('data:')) dados += l.slice(5).trim();
    let o; try { o = JSON.parse(dados); } catch (_) { return; }
    const A = S[t]; if (!A.detalhe) return;
    if (tipo === 'fim') fechaItem(t, TIPO[t].foi);
    else if (tipo === 'pedidos') recebePedidos(t, o); // retrato inteiro: não mexe na posição da conversa
    else if (tipo === 'chat' && o.seq > A.seq) { A.seq = o.seq; aoVivo(o); }
    else if (tipo === 'estado') { Object.assign(A.detalhe, { titulo: o.titulo || A.detalhe.titulo, revisao: o.revisao, situacao: o.situacao }); pintaVideo(); }
    else if (tipo === 'quadro') { A.detalhe.quadro = o; pintaVideo(); }
  }

  // ---------- conversa ----------
  const VISIVEL = new Set(['message.user', 'message.delta', 'message.final', 'approval.requested', 'tool.started', 'run.error']);
  // Uma página pode vir curta ou vazia e ainda ter "proximo": segue até juntar o bastante ou chegar ao começo (null).
  async function historia(id, cursor, segue) {
    const vistas = new Set(); let itens = [], proximo = String(cursor), erro = null;
    while (proximo !== null && vistas.size < MINIMO && segue()) {
      let r; try { r = await api('GET', '/chat/' + id + '/history?before=' + encodeURIComponent(proximo) + '&limit=50'); } catch (e) { erro = e; break; }
      for (const e of r.itens) if (VISIVEL.has(e.tipo)) vistas.add(e.dados.messageId || e.dados.itemId || e.seq);
      itens = r.itens.concat(itens); proximo = r.proximo;
    }
    return { itens, proximo, erro };
  }
  const autor = (p) => S.chat.detalhe?.participantes.find((x) => x.id === p)?.nome || 'IA';
  function montaChat(hist) {
    const A = S.chat, d = A.detalhe;
    Object.assign(A, { seq: d.ultimoEvento, proximo: hist.proximo, nos: new Map(), resolvidas: new Map(), sujos: new Set(), form: null, pedMarca: '',
      runs: new Map(d.respostas.map((r) => [r.id, r.estado])), abertas: new Set(d.aprovacoes.map((a) => a.dados.approvalId)) });
    A.tit = h('h2'); A.sub = h('small', { role: 'status' });
    A.mais = bt('Carregar mensagens anteriores', anteriores, 'ghost ml-mais', { hidden: A.proximo === null, 'data-acao-online': '1' });
    A.corpo = h('div', { class: 'ml-fio' });
    A.rolo = h('div', { class: 'ml-feed', role: 'log', 'aria-label': 'Mensagens', tabindex: '0' }, A.mais, A.corpo);
    preso = false; ro.disconnect(); ro.observe(A.rolo);
    A.rolo.addEventListener('scroll', () => { if (A.rolo.clientHeight) preso = noFim(A.rolo); }, { passive: true });
    A.ped = h('div', { class: 'ml-pedidos-box', hidden: true });
    A.caixa = h('div', { class: 'ml-compor' });
    W.chat.det.replaceChildren(h('header', { class: 'ml-detail-top' }, voltar('chat'), h('div', { class: 'ml-detail-tit' }, A.tit, A.sub)), A.rolo, A.ped, A.caixa);
    lote(hist.itens, A.corpo);
    for (const a of d.aprovacoes) if (!A.nos.has('a' + a.dados.approvalId)) poe(a, A.corpo);
    if (!A.corpo.childElementCount && A.proximo === null) A.corpo.append(h('p', { class: 'ml-vazio' }, 'Ainda não há mensagens aqui.'));
    pintaChat(); pintaPedidos('chat'); pintaConexao();
  }
  async function anteriores() {
    const A = S.chat, { id, gen, proximo: antes } = A;
    if (antes === null) return;
    A.mais.dataset.travado = '1'; A.mais.disabled = true; A.mais.textContent = 'Carregando…';
    const r = await historia(id, antes, () => gen === A.gen);
    if (gen !== A.gen) return;
    const alto = A.rolo.scrollHeight, y = A.rolo.scrollTop, frag = document.createDocumentFragment();
    lote(r.itens, frag, true);
    A.corpo.prepend(frag); A.proximo = r.proximo;
    A.mais.dataset.travado = '0'; A.mais.disabled = S.offline; A.mais.textContent = 'Carregar mensagens anteriores'; A.mais.hidden = r.proximo === null;
    A.rolo.scrollTop = y + A.rolo.scrollHeight - alto;
    if (r.erro) avisa(r.erro);
  }
  const chave = (e) => (e.tipo.startsWith('message.') ? 'm' + e.dados.messageId : e.tipo.startsWith('tool.') ? 'f' + (e.runId || '') + e.dados.itemId : e.tipo === 'approval.requested' ? 'a' + e.dados.approvalId : e.tipo.startsWith('run.') ? 'r' + e.runId : '');
  // Monta um trecho da conversa, do mais velho para o mais novo. "velho": entra antes do que já está na tela e não pode desfazer o que é mais novo.
  function lote(itens, alvo, velho) {
    const A = S.chat, jaTem = velho ? new Set(A.nos.keys()) : new Set(), inicio = new Map();
    for (const e of itens) {
      const k = chave(e);
      if (!jaTem.has(k)) poe(e, alvo);
      else if (e.tipo === 'message.delta' && !A.nos.get(k).final) inicio.set(k, (inicio.get(k) || '') + e.dados.trecho);
    }
    for (const [k, t] of inicio) { const n = A.nos.get(k); n.texto = t + n.texto; A.sujos.add(n); }
    escreve();
  }
  function poe(e, alvo) {
    const A = S.chat, d = e.dados, k = chave(e); let n = A.nos.get(k);
    const novo = (el, o = {}) => { n = { el, ...o }; A.nos.set(k, n); alvo.append(el); return n; };
    if (e.tipo === 'message.user') {
      if (!n) novo(h('article', { class: 'ml-msg sua' }, h('div', { class: 'ml-txt pre' }, d.texto), d.trechos.map((t) => h('details', null, h('summary', null, 'Trecho de ' + t.autor), h('pre', null, t.texto)))));
    } else if (e.tipo === 'message.delta' || e.tipo === 'message.final') {
      if (!n) { const txt = h('div', { class: 'ml-txt' }); novo(h('article', { class: 'ml-msg dela' }, h('div', { class: 'ml-quem' }, h('strong', null, autor(e.participantId)), bt('Copiar', () => copia(n.texto), 'ghost')), txt), { txt, texto: '' }); }
      if (e.tipo === 'message.final') { n.texto = d.texto; n.final = true; } else if (!n.final) n.texto += d.trecho;
      A.sujos.add(n);
    } else if (e.tipo.startsWith('tool.')) {
      if (!n) novo(h('div', { class: 'ml-tool' }));
      n.el.dataset.s = d.estado;
      n.el.replaceChildren(h('span', { 'aria-hidden': 'true' }, { done: '✔', error: '✖' }[d.estado] || '⏳'), h('strong', null, d.nome), h('span', null, { done: 'concluída', error: 'deu erro' }[d.estado] || 'em andamento'));
    } else if (e.tipo === 'approval.requested') { if (!n) cartao(e, novo); }
    else if (e.tipo === 'approval.resolved') { A.resolvidas.set(d.approvalId, d.estado); fechaCartao(d.approvalId, d.estado); }
    else if (e.tipo === 'run.error' || (e.tipo === 'run.state' && ['failed', 'cancelled', 'interrupted'].includes(d.estado))) {
      if (!n) novo(h('div', { class: 'ml-linha' + (d.estado === 'cancelled' ? '' : ' ruim') }, e.tipo === 'run.error' || d.estado === 'failed' ? 'A resposta terminou com erro. Veja os detalhes no computador.' : d.estado === 'cancelled' ? 'Resposta cancelada.' : 'Resposta interrompida.'));
    }
  }
  function escreve() { const A = S.chat; for (const n of A.sujos) n.txt.replaceChildren(formata(n.texto)); A.sujos.clear(); }
  // texto chegando aos pedaços: redesenha no máximo 8 vezes por segundo
  let pincel = null;
  function aoVivo(e) {
    const A = S.chat, d = e.dados, fim = noFim(A.rolo);
    if (e.tipo === 'session.changed') { A.detalhe.estado = d.estado; if (d.titulo) A.detalhe.titulo = d.titulo; carregaLista('chat'); }
    else {
      if (e.tipo === 'run.state') { if (['queued', 'running'].includes(d.estado)) A.runs.set(e.runId, d.estado); else { A.runs.delete(e.runId); carregaLista('chat'); } }
      if (e.tipo === 'message.user') for (const r of d.respostas) if (!A.runs.has(r.id)) A.runs.set(r.id, 'queued');
      if (e.tipo === 'approval.requested') A.abertas.add(d.approvalId);
      if (e.tipo === 'approval.resolved') A.abertas.delete(d.approvalId);
      A.corpo.querySelector(':scope > .ml-vazio')?.remove();
      poe(e, A.corpo);
      if (A.sujos.size && !pincel) pincel = setTimeout(() => { pincel = null; if (!A.rolo) return; const f = noFim(A.rolo); escreve(); if (f) A.rolo.scrollTop = A.rolo.scrollHeight; }, 120);
    }
    pintaChat();
    if (fim) A.rolo.scrollTop = A.rolo.scrollHeight;
  }
  function pintaChat() {
    const A = S.chat, d = A.detalhe, R = [...A.runs.values()];
    const sub = A.abertas.size ? 'Aguardando uma decisão' : R.includes('running') ? 'Respondendo…' : R.length ? 'Na fila' : d.naoGravadas?.length ? 'O computador ainda não gravou o fim da última resposta' : d.nivel === 'pedir' ? 'Acompanhar e mandar pedidos' : 'Somente acompanhar';
    if (A.sub.textContent !== sub) A.sub.textContent = sub;
    if (A.tit.textContent !== d.titulo) A.tit.textContent = d.titulo;
    const marca = JSON.stringify([d.id, d.nivel, d.estado, d.participantes]);
    if (A.form?.marca === marca) return A.form.atualiza();
    A.form = null;
    const ativos = d.participantes.filter((p) => p.ativo);
    const nao = d.nivel !== 'pedir' ? 'Este aparelho pode só acompanhar esta conversa.' : d.estado !== 'active' ? 'Esta conversa está arquivada ou na lixeira. Restaure no computador para mandar pedidos.' : !ativos.length ? 'Nenhuma IA ativa nesta conversa. Escolha uma no computador.' : '';
    if (nao) A.caixa.replaceChildren(h('p', { class: 'ml-linha' }, nao)); else formChat(ativos, marca);
  }
  function formChat(ativos, marca) {
    const A = S.chat, id = A.id, r = S.rasc.chat.get(id) || { texto: '', para: ativos.map((p) => p.id), envio: null };
    S.rasc.chat.set(id, r);
    r.para = r.para.filter((x) => ativos.some((p) => p.id === x));
    if (!r.para.length) r.para = ativos.map((p) => p.id);
    const ta = h('textarea', { class: 'ml-textarea', rows: '2', placeholder: 'Escreva o pedido para a IA…', 'aria-label': 'Pedido para a IA', value: r.texto });
    const erro = h('p', { class: 'ml-ped-motivo', role: 'alert', hidden: true }), conta = h('p', { class: 'ml-conta', hidden: true });
    const ir = bt('Enviar', () => enviaChat(id), '', { 'data-acao-online': '1', id: 'btnEnviarChat' });
    const atualiza = (texto) => {
      if (texto && ta.value !== r.texto) ta.value = r.texto;
      const b = bytesDe(r.texto), passou = b > TEXTO_CHAT;
      conta.textContent = passou ? 'Texto grande demais: ' + Math.ceil(b / 1024) + ' de 32 KB.' : !r.para.length ? 'Escolha quem vai responder.' : ''; conta.hidden = !conta.textContent;
      if (erro.textContent !== A.erro) erro.textContent = A.erro; erro.hidden = !A.erro;
      ir.dataset.travado = A.enviando || !r.texto.trim() || !r.para.length || passou ? '1' : '0';
      ir.disabled = S.offline || ir.dataset.travado === '1'; ir.textContent = A.enviando ? 'Enviando…' : r.envio && A.erro ? 'Enviar de novo' : 'Enviar';
    };
    ta.addEventListener('input', () => { r.texto = ta.value; A.erro = ''; guardaRascunhos(); atualiza(); });
    ta.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && !ir.disabled) enviaChat(id); });
    const quem = ativos.length < 2 ? null : h('div', { class: 'ml-parts', role: 'group', 'aria-label': 'Quem vai responder' }, ativos.map((p) => {
      const c = h('input', { type: 'checkbox', checked: r.para.includes(p.id), onchange: () => { r.para = ativos.map((x) => x.id).filter((x) => (x === p.id ? c.checked : r.para.includes(x))); guardaRascunhos(); atualiza(); } });
      return h('label', { class: 'ml-part-chk' }, c, h('span', null, p.nome));
    }));
    A.caixa.replaceChildren(...[quem, h('div', { class: 'ml-compor-row' }, ta, ir), erro, conta].filter(Boolean));
    A.form = { marca, atualiza }; atualiza();
  }
  async function enviaChat(id) {
    const A = S.chat, r = S.rasc.chat.get(id);
    if (A.enviando || S.offline || A.id !== id || !r.texto.trim()) return;
    const text = r.texto, participantIds = r.para.slice(), clientMessageId = codigoDe(r, [text, participantIds]);
    A.enviando = true; A.erro = ''; A.form?.atualiza();
    try { umPedido('chat', id, (await api('POST', '/chat/' + id + '/messages', { clientMessageId, text, participantIds })).pedido); }
    catch (e) { const m = motivo(e, r); if (A.id === id) A.erro = m; }
    A.enviando = false; guardaRascunhos();
    A.form?.atualiza(true);
  }
  function motivo(e, r) {
    if (!e.status) return 'Não deu para confirmar se o pedido chegou. O texto está guardado: quando a conexão voltar, toque em enviar de novo. Ele não vai repetido.';
    if (e.code === 'idempotency') { r.envio = null; return 'O computador já tinha recebido este pedido. Confira a conversa antes de enviar outra vez.'; }
    return e.message;
  }
  function pintaPedidos(t) {
    const A = S[t], d = A.detalhe, marca = JSON.stringify([d.pedidos, d.nivel]);
    if (!A.ped || A.pedMarca === marca) return;
    A.pedMarca = marca;
    const L = d.pedidos.slice().reverse(), curso = L.filter((p) => EM_CURSO.includes(p.estado)), fim = L.filter((p) => !EM_CURSO.includes(p.estado));
    const n = curso.length ? 0 : 1, mostra = [...curso, ...fim.slice(0, n)], resto = fim.slice(n);
    const um = (p) => h('div', { class: 'ml-ped', 'data-estado': p.estado }, h('div', { class: 'ml-ped-info' }, h('div', { class: 'ml-row' }, pilulaPedido(p), h('small', null, 'Seu pedido · ' + quando(p.criadoEm))),
      t === 'video' ? h('small', null, 'Revisão ' + p.revisao + ' · ' + (p.escopo === 'geral' ? 'Vídeo inteiro' : p.escopo === 'trecho' ? 'Trecho ' + tempo(p.t) + ' a ' + tempo(p.tFim) : 'Instante ' + tempo(p.t)) + (p.revisaoAplicada ? ' · aplicado na revisão ' + p.revisaoAplicada : '')) : null,
      p.texto ? h('small', null, p.texto.length > 120 ? p.texto.slice(0, 120) + '…' : p.texto) : null, p.motivo ? h('span', { class: 'ml-ped-motivo' }, p.motivo) : null),
    t === 'chat' && d.nivel === 'pedir' && EM_CURSO.includes(p.estado) ? bt('Cancelar pedido', async (e) => {
      const b = e.currentTarget, id = A.id; b.disabled = true; b.textContent = 'Cancelando…';
      try { umPedido('chat', id, (await api('POST', '/chat/' + id + '/runs/' + p.id + '/cancel', {})).pedido); } catch (x) { avisa(x); }
      if (b.isConnected) { b.disabled = S.offline; b.textContent = 'Cancelar pedido'; }
    }, 'ghost', { 'data-acao-online': '1', disabled: S.offline }) : null);
    const filhos = t === 'video' ? [h('h3', null, 'Seus pedidos de correção')] : [];
    if (t === 'video' && !L.length) filhos.push(h('p', { class: 'ml-dim' }, 'Nenhum pedido deste aparelho ainda.'));
    filhos.push(...mostra.map(um));
    if (t === 'video' && curso.length) filhos.push(h('p', { class: 'ml-dim' }, 'Para começar, mudar ou cancelar uma correção, use o computador.'));
    if (resto.length) filhos.push(h('details', { class: 'ml-antes', open: !!A.pedAberto, ontoggle: (e) => { A.pedAberto = e.currentTarget.open; } }, h('summary', null, 'Pedidos anteriores (' + resto.length + ')'), resto.map(um)));
    A.ped.hidden = t === 'chat' && !L.length;
    A.ped.replaceChildren(...filhos);
  }

  // ---------- perguntas e autorizações ----------
  // Pelo celular só dá para responder pergunta ou negar, e só nas respostas pedidas por este aparelho ("acoes" vem do computador).
  function cartao(e, novo) {
    const A = S.chat, d = e.dados, id = A.id, apr = d.approvalId, aberta = A.abertas.has(apr), pode = (x) => aberta && d.acoes.includes(x);
    const acoes = h('div', { class: 'ml-apr-acoes' }), erro = h('p', { class: 'ml-ped-motivo', role: 'alert', hidden: true }), pergunta = d.tipo === 'question' && d.perguntas.length > 0;
    const card = h('section', { class: 'ml-apr', 'aria-label': 'Pedido da IA' }, h('h3', null, pergunta ? 'Pergunta de ' + autor(e.participantId) : d.tipo === 'plan' ? 'Plano para aprovar' : 'Autorização: ' + d.titulo),
      aberta && d.expiraEm ? h('small', null, 'Vale até ' + quando(d.expiraEm)) : null);
    const diz = (t) => { erro.textContent = t; erro.hidden = !t; };
    const resolve = (estado) => { if (S.chat.id !== id || !S.chat.detalhe) return; S.chat.resolvidas.set(apr, estado); S.chat.abertas.delete(apr); fechaCartao(apr, estado); pintaChat(); };
    const manda = async (corpo) => {
      const mexe = (v) => { for (const x of card.querySelectorAll('button, input')) { if (x.dataset.acaoOnline) x.dataset.travado = v ? '1' : '0'; x.disabled = v || (!!x.dataset.acaoOnline && S.offline); } };
      diz(''); mexe(true);
      try { resolve((await api('POST', '/chat/' + id + '/approvals/' + apr, corpo)).estado); }
      catch (x) { if (x.code === 'approval_closed') resolve(x.extra.estado || 'expired'); else { mexe(false); if (x.status !== 401) diz(x.message); } }
    };
    const leitores = !pergunta ? [] : d.perguntas.map((q, i) => {
      const nome = 'apr-' + apr + '-' + i, tipo = q.varias ? 'checkbox' : 'radio', livre = !q.opcoes.length;
      const outra = h('input', { type: tipo, name: nome, disabled: !pode('responder') });
      const txt = h('input', { type: 'text', class: 'ml-input', maxlength: '3000', placeholder: livre ? 'Escreva a resposta' : 'Outra resposta', 'aria-label': 'Resposta escrita para: ' + q.pergunta, disabled: !pode('responder'), oninput: () => { if (txt.value.trim()) outra.checked = true; } });
      const ops = q.opcoes.map((o) => [h('input', { type: tipo, name: nome, disabled: !pode('responder') }), o]);
      card.append(h('fieldset', null, h('legend', null, q.pergunta), ops.map(([el, o]) => h('label', { class: 'ml-op' }, el, h('span', null, o.rotulo, o.descricao ? h('small', null, o.descricao) : null))),
        pode('responder') ? (livre ? txt : h('div', { class: 'ml-op-outra' }, h('label', { class: 'ml-op', 'aria-label': 'Outra resposta' }, outra), txt)) : null));
      return () => (livre ? [txt.value.trim()] : [...ops.filter(([el]) => el.checked).map(([, o]) => o.rotulo), ...(outra.checked ? [txt.value.trim()] : [])]).filter(Boolean).join(', ');
    });
    if (!pergunta && aberta) card.append(h('p', { class: 'ml-linha' }, 'Confirme no computador. Pelo celular não dá para permitir ferramentas nem mudanças' + (pode('negar') ? ', só negar.' : '.')));
    if (pode('responder') && pergunta) acoes.append(bt('Responder', () => {
      const R = leitores.map((f) => f());
      if (R.some((x) => !x)) return diz(R.length > 1 ? 'Responda todas as perguntas.' : 'Escolha ou escreva uma resposta.');
      manda({ answers: Object.fromEntries(d.perguntas.map((q, i) => [q.pergunta, R[i]])) });
    }, '', { 'data-acao-online': '1', disabled: S.offline }));
    if (pode('negar')) acoes.append(bt(pergunta ? 'Não responder' : 'Negar', () => manda({ decisionId: 'deny' }), pergunta ? 'ghost' : 'danger', { 'data-acao-online': '1', disabled: S.offline }));
    if (aberta && !acoes.childElementCount) acoes.append(pilula(pergunta ? 'Aguardando resposta no computador' : 'Aguardando decisão no computador', 'warn'));
    card.append(erro, acoes);
    novo(card, { acoes });
    if (!aberta) fechaCartao(apr, A.resolvidas.get(apr) || '');
  }
  function fechaCartao(apr, estado) {
    const n = S.chat.nos.get('a' + apr); if (!n) return;
    n.el.classList.add('feito');
    for (const x of n.el.querySelectorAll('input')) x.disabled = true;
    n.acoes.replaceChildren(pilula({ allowed: 'Permitido no computador', denied: 'Negado', answered: 'Respondido', expired: 'Prazo encerrado' }[estado] || 'Encerrado'));
  }

  // ---------- vídeo ----------
  function montaVideo() {
    const A = S.video, d = A.detalhe, R = A.refs = {};
    A.form = null; A.pedMarca = '';
    Object.assign(R, { tit: h('h2'), sub: h('small', { role: 'status' }), est: h('span'), tempo: h('span'), etapa: h('p', { class: 'ml-dim' }), prog: h('progress', { class: 'ml-vd-progress', max: '1', 'aria-label': 'Progresso' }), aviso: h('div', { class: 'ml-alerta', role: 'alert' }),
      img: h('img', { alt: 'Último quadro gerado', hidden: true }), nada: h('p', null, 'Os quadros aparecem aqui durante a geração.'), url: '' });
    R.usar = bt('Usar o instante deste quadro', () => { const q = A.detalhe.quadro, r = S.rasc.video.get(A.id); if (!q || !r) return; Object.assign(r, { t: emTexto(q.t), rev: q.rev, tocado: true }); A.conflito = null; guardaRascunhos(); A.form?.atualiza(true); }, 'ghost', { hidden: true });
    A.ped = h('section', { class: 'ml-vd-card' });
    A.caixa = h('section', { class: 'ml-vd-card' });
    A.rolo = h('div', { class: 'ml-vd-scroll' }, h('section', { class: 'ml-vd-card' }, h('div', { class: 'ml-vd-meta' }, R.est, R.tempo), h('div', { class: 'ml-vd-preview' }, R.nada, R.img), R.prog, R.etapa, R.aviso, R.usar), A.caixa, A.ped);
    W.video.det.replaceChildren(h('header', { class: 'ml-detail-top' }, voltar('video'), h('div', { class: 'ml-detail-tit' }, R.tit, R.sub)), A.rolo);
    if (d.nivel === 'pedir') formVideo(); else A.caixa.replaceChildren(h('p', { class: 'ml-linha' }, 'Este aparelho pode só acompanhar este vídeo.'));
    pintaVideo(); pintaPedidos('video'); pintaConexao();
  }
  function pintaVideo() {
    const A = S.video, d = A.detalhe, R = A.refs, s = d.situacao, q = d.quadro;
    const poe = (el, t) => { if (el.textContent !== t) el.textContent = t; el.hidden = !t; };
    poe(R.tit, d.titulo); poe(R.sub, 'Revisão ' + d.revisao + ' · ' + (d.nivel === 'pedir' ? 'Acompanhar e pedir correções' : 'Somente acompanhar'));
    R.est.className = 'ml-pill ' + (V_COR[s.estado] || ''); poe(R.est, V_ESTADO[s.estado] || s.estado);
    poe(R.tempo, q ? 'Quadro em ' + tempo(q.t) : tempo(s.tAtual)); poe(R.etapa, s.etapa || ''); poe(R.aviso, s.aviso || '');
    R.prog.hidden = typeof s.progresso !== 'number'; if (!R.prog.hidden) R.prog.value = s.progresso;
    const url = q ? '/api/mobile/video/' + d.id + '/frame?rev=' + q.rev + '&v=' + q.seq : '';
    if (!url) { R.img.hidden = true; R.nada.hidden = false; R.url = ''; }
    else if (R.url !== url) { // o quadro novo só entra quando chegou inteiro
      const n = h('img', { alt: 'Último quadro gerado, em ' + tempo(q.t) });
      R.url = url;
      n.onload = () => { if (R.url === url) { R.img.replaceWith(n); R.img = n; R.nada.hidden = true; } };
      n.onerror = () => { if (R.url === url) R.url = ''; };
      n.src = url;
    }
    R.usar.hidden = !q || d.nivel !== 'pedir';
    A.form?.atualiza();
  }
  function formVideo() {
    const A = S.video, id = A.id, r = S.rasc.video.get(id) || { texto: '', escopo: 'instante', t: '', tFim: '', rev: 0, tocado: false, envio: null };
    S.rasc.video.set(id, r);
    const op = (v, t) => h('option', { value: v }, t), sel = h('select', { class: 'ml-select' }, op('instante', 'Um instante'), op('trecho', 'Um trecho'), op('geral', 'O vídeo inteiro'));
    const num = (ex) => h('input', { type: 'text', autocomplete: 'off', class: 'ml-input', placeholder: ex });
    const t = num('Ex.: 12,5 ou 1:02'), f = num('Ex.: 18 ou 1:10'), ta = h('textarea', { class: 'ml-textarea', rows: '3', placeholder: 'Descreva o ajuste…', 'aria-label': 'O que precisa mudar' });
    const lt = h('label', { class: 'ml-field' }, h('span', null, 'Início'), t), lf = h('label', { class: 'ml-field' }, h('span', null, 'Fim'), f);
    const tit = h('h3'), erro = h('p', { class: 'ml-ped-motivo', role: 'alert' }), conf = h('div', { class: 'ml-alerta warn', role: 'alert' }), ir = bt('Enviar pedido de correção', () => enviaVideo(id, false), '', { 'data-acao-online': '1', id: 'btnEnviarVideo' });
    let confMarca = '';
    const atualiza = (tudo) => {
      const d = A.detalhe; if (!d) return;
      // enquanto ninguém escreveu, o pedido acompanha o quadro que está na tela; depois fica preso ao que a pessoa estava vendo
      if (!r.tocado && !r.envio) { r.rev = d.quadro?.rev || d.revisao; r.t = d.quadro ? emTexto(d.quadro.t) : ''; tudo = true; }
      if (tudo) { sel.value = r.escopo; for (const [el, v] of [[t, r.t], [f, r.tFim], [ta, r.texto]]) if (el.value !== v) el.value = v; }
      tit.textContent = 'Pedir correção da revisão ' + r.rev;
      lt.hidden = r.escopo === 'geral'; lf.hidden = r.escopo !== 'trecho';
      const grande = bytesDe(r.texto) > TEXTO_VIDEO, aviso = grande ? 'Texto grande demais: o limite é de 12 mil caracteres (letra com acento conta como duas).' : A.erro;
      if (erro.textContent !== aviso) erro.textContent = aviso; erro.hidden = !aviso;
      const c = A.conflito, m = c ? c.nova + '/' + c.vista : '';
      if (m !== confMarca) {
        confMarca = m;
        conf.replaceChildren(...(c ? [h('p', null, 'O vídeo já está na revisão ' + c.nova + '. Seu pedido é sobre a revisão ' + c.vista + ', que você estava vendo?'), h('div', { class: 'ml-row' },
          bt('Sim, enviar para a revisão ' + c.vista, () => enviaVideo(id, true), '', { 'data-acao-online': '1' }), bt('Mudar para a revisão ' + c.nova, () => { r.rev = c.nova; guarda(); }, 'ghost'))] : []));
      }
      conf.hidden = !c; ir.hidden = !!c;
      for (const b of [ir, ...conf.querySelectorAll('[data-acao-online]')]) { b.dataset.travado = A.enviando || !r.texto.trim() || grande ? '1' : '0'; b.disabled = S.offline || b.dataset.travado === '1'; }
      ir.textContent = A.enviando ? 'Enviando…' : r.envio && A.erro ? 'Enviar de novo' : 'Enviar pedido de correção';
    };
    const guarda = () => { r.tocado = true; A.erro = ''; A.conflito = null; guardaRascunhos(); atualiza(); };
    sel.onchange = () => { r.escopo = sel.value; guarda(); };
    t.oninput = () => { r.t = t.value; guarda(); }; f.oninput = () => { r.tFim = f.value; guarda(); }; ta.oninput = () => { r.texto = ta.value; guarda(); };
    A.caixa.replaceChildren(tit, h('div', { class: 'ml-vd-grid' }, h('label', { class: 'ml-field' }, h('span', null, 'Sobre'), sel), lt, lf), h('label', { class: 'ml-field' }, h('span', null, 'O que precisa mudar?'), ta), erro, conf, ir);
    A.form = { atualiza }; atualiza(true);
  }
  async function enviaVideo(id, confirma) {
    const A = S.video, r = S.rasc.video.get(id);
    if (A.enviando || S.offline || A.id !== id || !r.texto.trim()) return;
    const { texto, escopo, rev } = r, t = instante(r.t), fim = instante(r.tFim), diz = (x) => { A.erro = x; A.form.atualiza(); };
    if (escopo !== 'geral' && t === null) return diz('Escreva o instante em segundos (12,5) ou em minutos e segundos (1:02).');
    if (escopo === 'trecho' && (fim === null || fim <= t)) return diz('O fim do trecho precisa ser depois do início.');
    const pedido = { texto, rev, escopo, ...(escopo !== 'geral' ? { t } : {}), ...(escopo === 'trecho' ? { tFim: fim } : {}) };
    const corpo = { id: codigoDe(r, pedido), ...pedido, ...(confirma ? { confirmaRevisao: true } : {}) };
    A.enviando = true; A.erro = ''; A.form?.atualiza();
    try { const x = (await api('POST', '/video/' + id + '/requests', corpo)).pedido; if (A.id === id) A.conflito = null; umPedido('video', id, x); if (x.estado !== 'interrompido') toast('Pedido recebido no computador.'); }
    catch (e) {
      const m = motivo(e, r);
      if (A.id === id) {
        if (e.status) A.conflito = null; // sem rede, a pergunta da revisão continua valendo para o reenvio
        if (e.code === 'revision_changed') A.conflito = { nova: e.extra.revisao, vista: rev };
        else if (e.code === 'revision_gone') { r.envio = null; await refresca('video'); if (A.detalhe) r.rev = A.detalhe.revisao; A.erro = 'A revisão ' + rev + ' não existe mais no computador. O pedido passou para a revisão atual: confira o quadro e o instante antes de enviar.'; }
        else A.erro = m;
      }
    }
    A.enviando = false; guardaRascunhos();
    A.form?.atualiza(true);
  }

  // ---------- começo ----------
  async function iniciar() {
    navigator.serviceWorker?.register('/sw.js').catch(() => {});
    $('#btnAparencia').onclick = abreModal;
    $('#btnReconectar').onclick = reconectar;
    $('#modalOverlay').onclick = (e) => { if (e.target === e.currentTarget) fechaModal(); };
    addEventListener('keydown', (e) => { if (e.key === 'Escape') fechaModal(); });
    addEventListener('online', reconectar);
    addEventListener('offline', () => marcaOffline(true));
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) { S.saiuEm = Date.now(); return; }
      if (S.offline || Date.now() - S.saiuEm > 5000) reconectar(); // a tela apagou ou o app ficou atrás: não confia na conexão antiga
    });
    setInterval(() => { if (S.fase === 'pronto' && !S.offline && !document.hidden) { carregaLista(S.aba); if (S.aba === 'video' && S.video.detalhe && !S.video.refs.url) pintaVideo(); } }, 15000);
    try { await entrar(); }
    catch (e) {
      if (e.status !== 401) { pintaSemEntrar(e); marcaOffline(true); return pintaConexao(); }
      // a página recarregou enquanto esperava a confirmação no computador?
      const gen = pair.gen;
      try {
        const r = await api('POST', '/pair/finish', {});
        if (gen !== pair.gen) return;
        if (r.estado === 'pronto') { S.fase = 'carregando'; return reconectar(); }
        pair.esperando = { apelido: r.apelido, ate: r.expiraEm - S.desvio }; pintaPareamento();
      } catch (_) {}
    }
  }
  iniciar();
})();
