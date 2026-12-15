// Núcleo: estado, API, utilitários e gamificação.
(function () {
  const M = (window.M = { db: null, ui: { page: 'home', q: '', type: '', cat: '', status: '', tag: '', fav: false, sort: { k: 'updated', d: -1 }, calMonth: null } });

  // M.TYPES (tipos de item, visíveis) e M.type(id) moram em opcoes.js: a pessoa muda nome, emoji, cor, ordem e esconde
  // M.STATUS (status dos itens) e M.PRIOS (prioridades) são listas da pessoa: ver opcoes.js
  M.cat = (id) => M.db.categories.find((c) => c.id === id);

  // ----- utilitários -----
  M.uid = () => Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-4);
  const pad = (n) => String(n).padStart(2, '0');
  M.ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  M.today = () => M.ymd(new Date());
  M.addDays = (s, n) => { const d = new Date((M.dia(s) || M.today()) + 'T12:00:00'); d.setDate(d.getDate() + n); return M.ymd(d); };
  M.esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  // datas e horas guardadas de outro jeito ("2026-11-01T10:00", "9:00") continuam como a pessoa salvou; estas duas só leem o valor:
  // o dia como aaaa-mm-dd e a hora como hh:mm, ou '' quando não dá para entender
  M.dia = (v) => {
    const m = /^(\d{4})-(\d\d)-(\d\d)(?=$|[T ])/.exec(String(v == null ? '' : v).trim()); if (!m) return '';
    const d = new Date(+m[1], +m[2] - 1, +m[3], 12); return d.getMonth() === +m[2] - 1 && d.getDate() === +m[3] ? m[0] : '';
  };
  M.hhmm = (v) => { const m = /^(\d{1,2}):(\d\d)(?::\d\d(?:\.\d+)?)?$/.exec(String(v == null ? '' : v).trim()); return m && +m[1] < 24 && +m[2] < 60 ? pad(+m[1]) + ':' + m[2] : ''; };
  M.diaOrd = (v) => M.dia(v) || String(v == null ? '' : v); // para comparar e ordenar
  // texto da data, já escapado (vai direto no HTML): 01/11/26, 01/11/26 10:00 ou, se não der para entender, o que está guardado
  M.fmtDate = (s) => {
    const t = String(s == null ? '' : s).trim(), k = M.dia(t);
    if (!k) return M.esc(t);
    const [y, m, d] = k.split('-'), h = /^[T ](\d\d:\d\d)/.exec(t.slice(10));
    return d + '/' + m + '/' + y.slice(2) + (h ? ' ' + h[1] : '');
  };
  // campos de data e hora das janelas: mostram o que dá para entender, e salvar sem mexer no campo devolve o valor original
  M.cru = (v, lido) => { const t = String(v == null ? '' : v); return !t || t === lido ? '' : '<small class="val-cru">Guardado: <b>' + M.esc(t) + '</b> <button type="button" class="xbtn" data-cru-x title="Apagar este valor" aria-label="Apagar o valor guardado">✕</button></small>'; };
  M.mantem = (el, orig) => (!el.dataset.limpar && el.value === (el.getAttribute('value') || '') ? (orig == null ? '' : orig) : el.value);
  document.addEventListener('click', (e) => {
    const b = e.target.closest && e.target.closest('[data-cru-x]'); if (!b) return;
    const n = b.closest('.val-cru'), el = n.parentElement.querySelector('input[type=date],input[type=time]'); n.remove();
    if (el) { el.dataset.limpar = '1'; el.value = ''; ['input', 'change'].forEach((t) => el.dispatchEvent(new Event(t, { bubbles: true }))); }
  });
  // endereço vindo de fora (Trello, Notion): só http(s) (ou mailto:/tel: quando pedido) vira link clicável; o resto fica inerte
  M.urlOk = (u, extra) => {
    const s = String(u == null ? '' : u).replace(/[\x00-\x1f\x7f]/g, '').trim();
    if (!s) return '';
    return (extra ? /^(https?:\/\/|mailto:|tel:)\S/i : /^https?:\/\/\S/i).test(s) ? s : '';
  };
  // endereço que a pessoa guardou (links, ferramentas, clientes): devolve o que pode ser aberto, ou ''. Além da internet, só programas
  // conhecidos por abrirem notas e conversas (lista fechada). O que não está aqui continua guardado e aparece escrito, sem clique.
  const URL_APPS = /^(obsidian|notion|logseq|evernote|onenote|joplin|zotero|things|todoist|bear|craftdocs|trello|figma|slack|discord|msteams|zoommtg|zoomus|whatsapp|tg|spotify|webcal|geo|sms):\S/i;
  M.URL_RUIM = /^(javascript|data|vbscript|blob|file):/i;
  M.urlAbre = (u) => {
    const s = String(u == null ? '' : u).replace(/[\x00-\x1f\x7f]/g, '').trim();
    if (M.urlOk(s, true) || URL_APPS.test(s)) return s;
    return /^([\w-]+\.)+[a-z\d-]{2,}(:\d+)?([/?#]\S*)?$/i.test(s) || /^localhost(:\d+)?([/?#]\S*)?$/i.test(s) ? M.urlOk('https://' + s) : '';
  };
  M.norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  M.$ = (s, r) => (r || document).querySelector(s);
  M.$$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  M.size = (n) => (n > 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB');
  M.fileIcon = (a) => {
    const n = (a.name || '').toLowerCase();
    if (/\.pdf$/.test(n)) return '📕';
    if (/\.(png|jpe?g|gif|webp|svg)$/.test(n)) return '🖼️';
    if (/\.(mp3|wav|ogg|m4a)$/.test(n)) return '🎵';
    if (/\.(mp4|webm|mov|mkv)$/.test(n)) return '🎬';
    if (/\.(zip|rar|7z)$/.test(n)) return '🗜️';
    if (/\.(md|markdown|txt)$/.test(n)) return '📖';
    if (/\.(docx?|odt)$/.test(n)) return '📘';
    if (/\.(xlsx?|csv)$/.test(n)) return '📗';
    return '📄';
  };

  // ----- API -----
  const H = { 'X-MyLoot': '1' };
  M.api = async (path, opt) => {
    let r;
    try { r = await fetch(path, Object.assign({ headers: H }, opt)); }
    catch (_) { throw new Error(M.remoto ? 'Sem conexão com o computador. Confira se o MyLoot está aberto lá e se o celular está na mesma rede.' : 'O MyLoot não respondeu. Confira se ele continua aberto (baú perto do relógio).'); }
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.erro || 'erro ' + r.status);
    return j;
  };
  // ----- sincronia entre aparelhos (PC e celular abertos ao mesmo tempo) -----
  // Cada gravação no servidor tem uma REV. Se outro aparelho salvou antes, o servidor recusa (409) e o app junta:
  // o que só mudou lá entra aqui, o que só mudou aqui vai junto, e o que mudou nos dois fica com a versão daqui.
  M.rev = '';
  let base = null; // como o banco estava na última vez que este aparelho e o servidor concordaram
  const J = (o) => JSON.stringify(o);
  const chave = (k, o) => (k === 'trash' ? o && o.data && (o.kind + ':' + o.data.id + ':' + o.at) : o && o.id);
  const ehLista = (k, a) => Array.isArray(a) && a.length > 0 && a.every((o) => o && typeof o === 'object' && chave(k, o));
  const troca = (alvo, novo) => { for (const x of Object.keys(alvo)) if (!(x in novo)) delete alvo[x]; Object.assign(alvo, novo); };
  // mudou nos dois aparelhos: o texto do mesmo campo fica com a versão daqui, mas anexo não se troca. O que um deles juntou à ficha continua nela, também
  // dentro do rascunho e da versão salva (senão salvar ou descartar o rascunho tiraria o anexo do outro)
  function somarAnexos(lo, antes, bo, so) {
    const abre = (t) => { try { const o = JSON.parse(t); return o && typeof o === 'object' ? o : null; } catch (_) { return null; } };
    const camadas = (o) => (o ? [o, ...['_salvo', 'rascunho'].map((f) => (typeof o[f] === 'string' ? abre(o[f]) : null))] : []).filter((x) => x && Array.isArray(x.attachments));
    const anexos = (o) => camadas(o).flatMap((x) => x.attachments).filter((a) => a && a.file);
    const naBase = new Set(anexos(bo).map((a) => a.file)), novos = (o) => anexos(o).filter((a) => !naBase.has(a.file));
    const soma = (L, de) => { let n = 0; for (const a of novos(de)) if (!L.some((x) => x && x.file === a.file)) { const c = JSON.parse(J(a)); while (L.some((x) => x && x.id === c.id)) c.id += '-2'; L.push(c); n++; } return n; };
    const doOutro = (f) => (J(lo[f]) === J(antes[f]) ? so : antes);
    // anexo que este aparelho não tocou fica como o outro salvou (ex.: o nome trocado lá)
    if (bo && Array.isArray(lo.attachments)) for (const a of lo.attachments) {
      const acha = (o) => a && (o && Array.isArray(o.attachments) ? o.attachments : []).find((x) => x && x.file === a.file);
      const b = acha(bo), s = acha(so);
      if (b && s && J(a) === J(b) && J(s) !== J(b)) troca(a, JSON.parse(J(s)));
    }
    if (Array.isArray(lo.attachments)) soma(lo.attachments, doOutro('attachments'));
    for (const f of ['_salvo', 'rascunho']) { const d = typeof lo[f] === 'string' ? abre(lo[f]) : null; if (d && Array.isArray(d.attachments) && soma(d.attachments, doOutro(f))) lo[f] = J(d); }
  }
  function somarBaixas(lo, antes, bo, so) {
    if (!lo || typeof lo !== 'object') return;
    const fc = typeof FIN_CALC !== 'undefined' ? FIN_CALC : null;
    const delSet = new Set([
      ...(Array.isArray(bo?.baixasDel) ? bo.baixasDel : []),
      ...(Array.isArray(antes?.baixasDel) ? antes.baixasDel : []),
      ...(Array.isArray(so?.baixasDel) ? so.baixasDel : []),
    ].filter((x) => typeof x === 'string' && x));
    const temArr = (o) => !!(o && Array.isArray(o.baixas));
    const lTem = temArr(antes), sTem = temArr(so);
    if (!lTem && !sTem) {
      if (delSet.size) lo.baixasDel = [...delSet].sort().slice(-100);
      return;
    }
    if (!lTem && sTem && (!bo || !!antes?.pago === !!bo.pago)) {
      if (delSet.size) lo.baixasDel = [...delSet].sort().slice(-100);
      if (fc) fc.recalcularPago(lo);
      return;
    }
    if (lTem && !sTem && (!bo || !!so?.pago === !!bo.pago)) {
      if (delSet.size) lo.baixasDel = [...delSet].sort().slice(-100);
      if (fc) fc.recalcularPago(lo);
      return;
    }
    const leg = (o) => {
      if (!o) return [];
      if (Array.isArray(o.baixas)) return o.baixas;
      if (!o.pago || o.dispensado) return [];
      const c = Math.max(0, Math.round((Number(o.valor) || 0) * 100));
      return c > 0 ? [{ id: 'legado-' + (o.id || lo.id), data: o.pagoEm || o.data || '', centavos: c }] : [];
    };
    const bArr = temArr(bo) ? bo.baixas : (lTem && sTem ? leg(bo) : []);
    const lArr = lTem ? antes.baixas : leg(antes);
    const sArr = sTem ? so.baixas : leg(so);
    const mapear = (arr) => new Map((arr || []).filter((x) => x && x.id).map((x) => [String(x.id), x]));
    const bm = mapear(bArr), lm = mapear(lArr), sm = mapear(sArr);
    for (const id of bm.keys()) {
      if (!lm.has(id) || !sm.has(id)) delSet.add(id);
    }
    const out = [], vistos = new Set();
    const copia = (x) => ({ id: String(x.id), data: String(x.data || ''), centavos: Math.max(0, Math.round(Number(x.centavos) || 0)) });
    for (const [id, lx] of lm) {
      if (delSet.has(id) || vistos.has(id)) continue;
      const bx = bm.get(id), sx = sm.get(id);
      if (bx && sx && J(lx) === J(bx) && J(sx) !== J(bx)) out.push(copia(sx));
      else out.push(copia(lx));
      vistos.add(id);
    }
    for (const [id, sx] of sm) {
      if (delSet.has(id) || vistos.has(id)) continue;
      if (!bm.has(id)) {
        out.push(copia(sx));
        vistos.add(id);
      }
    }
    lo.baixas = out.filter((b) => b.centavos > 0);
    if (delSet.size) lo.baixasDel = [...delSet].sort().slice(-100);
    else delete lo.baixasDel;
    if (fc) fc.recalcularPago(lo);
  }
  function juntarCamposCliente(original, local, remoto) {
    const inicio = original.extra || {}, daqui = local.extra || {}, deFora = remoto.extra || {};
    const campos = { ...daqui };
    let conflito = false;
    for (const campo of new Set([...Object.keys(inicio), ...Object.keys(deFora)])) {
      if (deFora[campo] === inicio[campo] || daqui[campo] === deFora[campo]) continue;
      if (daqui[campo] !== inicio[campo]) { conflito = true; continue; }
      if (Object.hasOwn(deFora, campo)) campos[campo] = deFora[campo];
      else delete campos[campo];
    }
    local.extra = campos;
    if (conflito) M.toast('⚠️ O mesmo campo do cliente mudou em outra janela. Mantive o valor desta janela.');
  }
  function juntarLista(k, b, l, s) {
    const bm = new Map((b || []).map((o) => [chave(k, o), o])), lm = new Map((l || []).map((o) => [chave(k, o), o])), sm = new Set();
    const out = [];
    for (const so of s || []) {
      const id = chave(k, so); sm.add(id);
      const lo = lm.get(id), bo = bm.get(id);
      if (lo) {
        const antes = k !== 'trash' && J(so) !== J(bo) && (!bo || J(lo) !== J(bo)) && J(lo) !== J(so) ? JSON.parse(J(lo)) : null;
        // mantém o mesmo objeto (a janela aberta continua apontando para ele)
        if (bo && J(lo) === J(bo)) troca(lo, so);
        // mudou nos dois aparelhos: junta campo a campo (o título mudado lá e a descrição mudada aqui ficam os dois);
        // se foi o mesmo campo, vale o daqui
        else if (bo && k !== 'trash' && J(so) !== J(bo)) { for (const x of new Set([...Object.keys(so), ...Object.keys(lo)])) if (J(lo[x]) === J(bo[x]) && J(so[x]) !== J(bo[x])) { if (x in so) lo[x] = so[x]; else delete lo[x]; } }
        if (antes) {
          somarAnexos(lo, antes, bo, so);
          if (k === 'fin') somarBaixas(lo, antes, bo, so);
        }
        if (k === 'clients' && bo && (lo.extra || so.extra || bo.extra)) juntarCamposCliente(bo, lo, so);
        out.push(lo);
      }
      else if (!bo) out.push(so); // novo no outro aparelho
      // se estava na base e sumiu daqui, foi apagado aqui: fica apagado
    }
    for (const lo of l || []) {
      const id = chave(k, lo); if (sm.has(id)) continue;
      const bo = bm.get(id);
      if (!bo || J(lo) !== J(bo)) out.push(lo); // novo aqui, ou mudou aqui depois de apagado lá
    }
    if (k === 'trash') out.sort((x, y) => (y.at || 0) - (x.at || 0));
    return out;
  }
  // temas próprios não têm Lixeira: mudança feita lá nunca some. O tema apagado aqui e mudado lá volta; a mesma cor mudada nos dois vira dois temas
  function juntarTemas(b, l, s) {
    const arr = (a) => (Array.isArray(a) ? a : []), bom = (t) => t && typeof t === 'object' && typeof t.id === 'string';
    const [B, L, S] = [b, l, s].map((a) => arr(a).filter(bom)), de = (A, id) => A.find((t) => t.id === id);
    const mais = [];
    for (const so of S) {
      const bo = de(B, so.id), lo = de(L, so.id);
      if (!bo || J(so) === J(bo)) { if (bo || !lo || J(lo) === J(so)) continue; }
      if (!lo) { mais.push(JSON.parse(J(so))); continue; }
      const choque = ['nome', 'claro', 'escuro'].some((x) => lo[x] !== so[x] && (!bo || (lo[x] !== bo[x] && so[x] !== bo[x])));
      if (!choque) continue;
      let h = 0; for (const c of J(so)) h = (h * 31 + c.charCodeAt(0)) >>> 0;
      mais.push({ ...JSON.parse(J(so)), id: so.id.slice(0, 60) + '-' + h.toString(36), nome: String(so.nome).slice(0, 32) + ' (cópia)' });
    }
    const out = juntarLista('temasProprios', B, L, S);
    for (const t of mais) if (!de(out, t.id)) out.push(t);
    for (const t of [...arr(l), ...arr(s)]) if (!bom(t) && !out.some((o) => J(o) === J(t))) out.push(t);
    return out;
  }
  function juntar(b, l, s) { // b = base, l = este aparelho (mudado no lugar), s = servidor
    for (const k of new Set([...Object.keys(s), ...Object.keys(l)])) {
      const bv = b[k], lv = l[k], sv = s[k];
      if (!(k in s)) continue;
      if (J(lv) === J(sv)) continue;
      // só o outro aparelho mudou: listas são trocadas objeto a objeto (a ficha aberta continua apontando para o objeto certo)
      if (J(lv) === J(bv)) { l[k] = (ehLista(k, lv) || ehLista(k, sv)) ? juntarLista(k, bv, lv, sv) : sv; continue; }
      if (J(sv) === J(bv)) continue;
      if (ehLista(k, lv) || ehLista(k, sv)) l[k] = juntarLista(k, bv, lv, sv);
      else if (lv && sv && typeof lv === 'object' && typeof sv === 'object' && !Array.isArray(lv)) {
        for (const x of new Set([...Object.keys(sv), ...Object.keys(lv)])) {
          const bb = (bv || {})[x];
          if (k === 'settings' && x === 'temasProprios' && (Array.isArray(lv[x]) || Array.isArray(sv[x]))) {
            if (J(sv[x]) !== J(bb)) lv[x] = juntarTemas(bb, lv[x], sv[x]);
          } else if (k === 'settings' && x === 'finFiltros' &&
            [bb, lv[x], sv[x]].every((a) => a == null || Array.isArray(a))) {
            lv[x] = juntarLista(x, bb, lv[x], sv[x]);
          } else if (J(lv[x]) === J(bb) && x in sv) lv[x] = sv[x];
        }
      }
    }
  }
  async function lerServidor() {
    const r = await fetch('/api/db', { headers: H, cache: 'no-store' });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error(j.erro || 'erro ' + r.status), { status: r.status });
    return { db: j, rev: r.headers.get('X-Rev') || '' };
  }
  // tem mudança nesta tela que o servidor ainda não confirmou?
  M.naoSalvo = () => !!M.db && !!base && J(M.db) !== J(base);
  // lê o banco do servidor. Mudança daqui que ainda não foi gravada nunca é trocada pelo que estava lá: as duas são juntadas e a daqui vai ser salva.
  // `junta`: mantém os objetos desta tela mesmo sem mudança (ficha minimizada continua apontando para o registro certo)
  M.load = async (junta) => {
    const r = await lerServidor();
    if (M.db && base && (junta || M.naoSalvo())) {
      for (const k of Object.keys(M.db)) if (!(k in r.db) && J(M.db[k]) === J(base[k])) delete M.db[k];
      const doServidor = J(r.db);
      juntar(base, M.db, r.db); base = JSON.parse(doServidor); M.rev = r.rev;
      if (J(M.db) !== doServidor) M.save(true);
    } else { M.db = r.db; M.rev = r.rev; base = JSON.parse(J(r.db)); }
  };
  // busca o que mudou no servidor e junta com o que está aqui; devolve true se trouxe novidade
  let sincronizando = null;
  M.sincronizar = () => sincronizando || (sincronizando = (async () => {
    try {
      const r = await lerServidor();
      const antes = J(M.db), doServidor = J(r.db);
      if (base) juntar(base, M.db, r.db); else Object.assign(M.db, r.db);
      base = JSON.parse(doServidor); M.rev = r.rev;
      const agora = J(M.db);
      if (agora !== doServidor) M.save(true); // ainda tem mudança daqui para mandar
      return agora !== antes;
    } finally { sincronizando = null; }
  })());
  let enviando = false;
  async function enviar(tentativa = 0) {
    const corpo = J(M.db);
    const r = await fetch('/api/db', { method: 'PUT', headers: Object.assign({ 'X-Rev': M.rev }, H), body: corpo });
    const j = await r.json().catch(() => ({}));
    if (r.status === 409 && tentativa < 3) { await M.sincronizar(); return enviar(tentativa + 1); }
    if (!r.ok) throw new Error(j.erro || 'erro ' + r.status);
    M.rev = j.rev || M.rev; base = JSON.parse(corpo);
  }
  M.salvando = () => !!saveT || enviando || !!retryT;
  // grava agora e só responde true quando o servidor confirmou TUDO o que está nesta tela (até 15 s, com as novas tentativas no meio). Quem vai
  // recarregar ou trocar o banco (Juntar, Substituir, restaurar, atualizar, desligar) só segue com true; com false nada pode ser recarregado
  M.gravado = async () => {
    M.$$('[data-nota][data-sujo]').forEach((t) => t.onblur && t.onblur()); // bloco de notas ainda esperando a pessoa parar de digitar
    if (M.anexando && M.anexando()) return false;
    const t0 = Date.now(); M.save(true);
    for (;;) {
      await new Promise((ok) => setTimeout(ok, 60));
      if (!M.salvando() && !sincronizando) { if (!falhas && !M.naoSalvo()) return true; M.save(true); }
      if (Date.now() - t0 > 15000) return false;
    }
  };
  // recusa por não ter salvado aparece numa janela (a faixa de «não salvo» cobre os avisos que somem); o resto, no aviso de sempre
  M.mostraErro = (e) => { SFX.play('error'); if (e.naoSalvo) M.escolha(e.message, [{ k: 'ok', t: 'Entendi' }], '⚠️ Ainda não salvei'); else M.toast('⚠️ ' + e.message); };
  M.exigeSalvo = async (feito) => {
    const av = setTimeout(() => M.toast('💾 Salvando as últimas mudanças antes de continuar…'), 700);
    try { if (await M.gravado()) return; } finally { clearTimeout(av); }
    const erro = (t) => Object.assign(new Error(t), { naoSalvo: true });
    if (M.anexando && M.anexando()) throw erro('Um anexo ainda está chegando, então ' + feito + '. Espere terminar e tente de novo.');
    throw erro('As últimas mudanças ainda não foram salvas, então ' + feito + '. Elas continuam aqui' + (semCopia ? '' : ' e numa cópia neste navegador') + ', e o MyLoot segue tentando salvar. Tente de novo em instantes.');
  };
  // olha o servidor a cada 4 s (só com a aba visível e sem janela aberta) e na volta para a aba
  let mudouFora = false;
  const ocupado = () => M.modalOpen() || (/^(INPUT|TEXTAREA|SELECT)$/.test((document.activeElement || {}).tagName || '') && document.activeElement.value);
  async function olhar() {
    if (document.hidden || !base || M.salvando() || (M.modalOpen && M.modalOpen())) return;
    try {
      const { rev } = await M.api('/api/rev');
      if (rev && rev !== M.rev && !M.salvando()) mudouFora = (await M.sincronizar()) || mudouFora;
    } catch (_) { return; }
    if (mudouFora && !ocupado() && M.render) {
      mudouFora = false;
      // redesenhar a tela não pode apagar o que a pessoa já digitou nos campos (ex.: a tarefa nova antes de clicar em Adicionar)
      const guardados = M.$$('#view input[id], #view textarea[id], #view select[id]').filter((e) => e.type !== 'checkbox' && e.type !== 'file' && !(e.dataset.nota && !e.dataset.sujo)).map((e) => [e.id, e.value]); // bloco de notas sem digitação aqui: vale o texto novo
      const foco = document.activeElement && document.activeElement.id;
      M.render();
      for (const [id, v] of guardados) { const e = document.getElementById(id); if (e && v && e.value !== v) e.value = v; }
      if (foco) { const e = document.getElementById(foco); if (e && e.closest('#view')) e.focus(); }
      if (M.aoSincronizar) M.aoSincronizar();
    }
  }
  setInterval(olhar, 4000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) olhar(); });
  window.addEventListener('focus', olhar);

  // ----- gravação: se falhar, o app avisa numa faixa que não some, tenta de novo sozinho e guarda uma cópia neste navegador -----
  var saveT = 0, driveT = 0, retryT = 0, falhas = 0;
  const PEND = 'myloot-nao-salvo';
  M.estadoSalvar = 'ok'; // 'ok' ou 'erro'
  function faixaSalvar(erro, quando) {
    M.estadoSalvar = erro ? 'erro' : 'ok';
    const b = M.$('#saveState'); if (!b) return;
    b.hidden = !erro;
    if (erro) b.innerHTML = `<span>⚠️ As últimas mudanças ainda não foram salvas${quando ? `. Nova tentativa em ${quando} s` : ''}.${semCopia ? ' Os dados são grandes demais para guardar uma cópia neste navegador: não feche o MyLoot até salvar.' : ''}</span><button type="button" class="btn sm" id="saveAgora">Tentar agora</button>`;
  }
  // cópia neste navegador: com a base (junta melhor) ou, se não couber, só o banco; se nem assim couber, a faixa avisa.
  // Ela é de uma aba e de um banco (aba, dono): só sai quando o servidor confirma ESTE banco, com aquela mudança dentro. A cópia de outra aba, ou a
  // que ficou da última vez e a pessoa ainda não respondeu, muda de nome em vez de ser trocada.
  let semCopia = false, dono = null;
  const ABA = M.uid(), lePend = (k) => { try { const p = JSON.parse(localStorage.getItem(k) || 'null'); return p && p.db ? p : null; } catch (_) { return null; } };
  const guardaLocal = () => {
    const velho = localStorage.getItem(PEND), p = velho ? lePend(PEND) : null;
    if (p && (p.aba !== ABA || (dono && dono !== M.db))) {
      localStorage.removeItem(PEND); // troca de nome (tirar antes: as duas juntas podem não caber)
      try { localStorage.setItem(PEND + ':' + (p.aba || '') + ':' + p.at, velho); } catch (_) { try { localStorage.setItem(PEND, velho); } catch (_) {} semCopia = true; return; }
    }
    semCopia = false;
    const o = { at: Date.now(), aba: ABA, db: M.db };
    try { localStorage.setItem(PEND, J(Object.assign({ base }, o))); dono = M.db; return; } catch (_) {}
    try { localStorage.setItem(PEND, J(o)); dono = M.db; return; } catch (_) {}
    semCopia = true; // a cópia anterior (menor) continua guardada
  };
  const largaLocal = () => { if (!dono || dono !== M.db) return; const p = lePend(PEND); if (p && p.aba === ABA) localStorage.removeItem(PEND); dono = null; };
  M.save = (quick) => {
    clearTimeout(saveT); clearTimeout(retryT); retryT = 0;
    saveT = setTimeout(async () => {
      saveT = 0;
      if (enviando) { M.save(); return; } // espera a gravação anterior terminar
      enviando = true;
      try {
        await enviar();
        const dot = M.$('#savedot'); if (dot) { dot.classList.add('on'); setTimeout(() => dot.classList.remove('on'), 900); }
        largaLocal();
        if (falhas) M.toast('✅ Tudo salvo de novo');
        falhas = 0; faixaSalvar(false);
        const d = M.db.settings.drive;
        if (d && d.on && d.path) { clearTimeout(driveT); driveT = setTimeout(() => M.api('/api/drive/sync', { method: 'POST' }).catch(() => {}), 4000); }
      } catch (e) {
        falhas++;
        if (falhas === 1) M.toast('⚠️ Não consegui salvar: ' + e.message);
        guardaLocal();
        const espera = Math.min(30, 3 * 2 ** Math.min(falhas - 1, 4)); // 3, 6, 12, 24, 30 s
        faixaSalvar(true, espera);
        retryT = setTimeout(() => { retryT = 0; M.save(true); }, espera * 1000);
      }
      finally { enviando = false; }
    }, quick ? 0 : 350);
  };
  document.addEventListener('click', (e) => { if (e.target.id === 'saveAgora') { faixaSalvar(true); M.save(true); } });
  // fechar ou recarregar com mudança ainda não gravada: o navegador pergunta antes
  addEventListener('pagehide', () => { if ((M.estadoSalvar === 'erro' || saveT || enviando) && M.naoSalvo()) guardaLocal(); }); // saindo mesmo assim: a cópia leva a última mudança
  addEventListener('beforeunload', (e) => { if (M.estadoSalvar === 'erro' || saveT || enviando || (M.anexando && M.anexando())) { e.preventDefault(); e.returnValue = ''; } });
  // ao abrir: se da última vez ficou mudança sem salvar guardada neste navegador, oferece juntar com o que está no servidor
  const ordem = (v) => (Array.isArray(v) ? v.map(ordem) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, ordem(v[k])])) : v);
  M.recuperarNaoSalvo = async () => {
    let recuperou = false;
    for (const ch of Object.keys(localStorage).filter((k) => k === PEND || k.startsWith(PEND + ':'))) {
      const p = lePend(ch); if (!p || p.aba === ABA) continue;
      const larga = () => { const q = lePend(ch); if (q && q.at === p.at && q.aba === p.aba) localStorage.removeItem(ch); };
      // sem a base (cópia guardada só com o banco): junta pela união, valendo o daqui em cada ficha e sem perder o que veio de outro aparelho
      const une = () => { const meu = JSON.parse(J(p.db)); juntar(p.base || {}, meu, M.db); return meu; };
      if (J(ordem(une())) === J(ordem(M.db))) { larga(); continue; } // tudo o que está nela já foi gravado
      const quando = new Date(p.at).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
      const r = await M.escolha(`Da última vez (${quando}) algumas mudanças não chegaram a ser salvas. Elas ficaram guardadas neste navegador.`, [{ k: 'sim', t: '↩ Recuperar essas mudanças' }, { k: 'nao', t: 'Descartar', fraco: true }], 'Mudanças não salvas');
      if (r === 'nao') larga();
      if (r !== 'sim') continue;
      troca(M.db, une()); M.save(true); M.render(); recuperou = true;
      // a cópia só sai depois que o servidor confirmar; se não confirmar, ela continua guardada e é oferecida de novo
      if (await M.gravado()) { larga(); M.toast('✅ Mudanças recuperadas'); } else M.toast('⚠️ As mudanças voltaram para a tela, mas ainda não foram salvas. A cópia continua guardada neste navegador.');
    }
    return recuperou;
  };
  M.upload = async (file) => {
    const r = await fetch('/api/attach?name=' + encodeURIComponent(file.name), { method: 'POST', headers: Object.assign({ 'Content-Type': file.type || 'application/octet-stream' }, H), body: file });
    const j = await r.json();
    if (!r.ok) throw new Error(j.erro);
    return { id: M.uid(), name: j.name, file: j.file, size: j.size, mime: j.mime };
  };

  // o botão Abrir só aparece para estes tipos (quem decide de verdade é o servidor: ABRE_DIRETO em server.js); o resto só se mostra na pasta
  const ABRE = new Set('pdf png jpg jpeg jfif gif webp bmp tif tiff heic heif avif ico mp3 wav ogg oga opus m4a aac flac aif aiff wma mp4 m4v webm mov mkv avi mpg mpeg 3gp wmv txt md markdown log srt vtt csv tsv docx xlsx pptx ppsx'.split(' '));
  M.abreDireto = (a) => ABRE.has((/\.([a-z0-9]+)$/i.exec(String((a && a.file) || '')) || ['', ''])[1].toLowerCase());

  // ----- gamificação -----
  const LEVELS = ['Novato Pixel', 'Aprendiz de Bloco', 'Coletor de Cubos', 'Minerador', 'Artesão', 'Construtor', 'Explorador de Cavernas', 'Engenheiro Redstone', 'Mestre dos Blocos', 'Arquiteto Voxel', 'Domador de Creepers', 'Lenda do Loot'];
  M.levelOf = (xp) => Math.floor(Math.sqrt(xp / 40)) + 1;
  M.levelXp = (l) => 40 * (l - 1) * (l - 1);
  M.levelName = (l) => LEVELS[Math.min(l - 1, LEVELS.length - 1)];

  // quanto cada ação vale e o limite por dia (anti-farm)
  const RULES = { item: { xp: 10, cap: 100 }, task: { xp: 15, cap: 150 }, check: { xp: 2, cap: 20 }, copy: { xp: 3, cap: 15 }, attach: { xp: 5, cap: 25 }, focus: { xp: 20, cap: 80 }, bonus: { xp: 25, cap: 25 }, habit: { xp: 5, cap: 40 }, goal: { xp: 25, cap: 50 } };

  M.ACH = [
    { id: 'first', em: '🌱', n: 'Primeiro bloco', d: 'Crie seu primeiro item', t: (g) => g.counters.item >= 1 },
    { id: 'items10', em: '🧱', n: 'Pilha de blocos', d: 'Crie 10 itens', t: (g) => g.counters.item >= 10 },
    { id: 'items50', em: '🏰', n: 'Castelo', d: 'Crie 50 itens', t: (g) => g.counters.item >= 50 },
    { id: 'task1', em: '🎯', n: 'Missão cumprida', d: 'Conclua 1 tarefa', t: (g) => g.counters.task >= 1 },
    { id: 'task10', em: '⚔️', n: 'Aventureiro', d: 'Conclua 10 tarefas', t: (g) => g.counters.task >= 10 },
    { id: 'task50', em: '👑', n: 'Herói das tarefas', d: 'Conclua 50 tarefas', t: (g) => g.counters.task >= 50 },
    { id: 'streak3', em: '🔥', n: 'Pegando fogo', d: '3 dias seguidos', t: (g) => g.streak.count >= 3 },
    { id: 'streak7', em: '☄️', n: 'Imparável', d: '7 dias seguidos', t: (g) => g.streak.count >= 7 },
    { id: 'copy10', em: '🪄', n: 'Mago dos prompts', d: 'Copie 10 prompts', t: (g) => g.counters.copy >= 10 },
    { id: 'check25', em: '☑️', n: 'Mestre da lista', d: 'Marque 25 itens de checklist', t: (g) => g.counters.check >= 25 },
    { id: 'goal', em: '⭐', n: 'Meta batida', d: 'Bata a meta do dia', t: (g) => g.goalDays >= 1 },
    { id: 'lvl5', em: '💎', n: 'Diamante', d: 'Chegue ao nível 5', t: (g) => M.levelOf(g.xp) >= 5 },
    { id: 'attach', em: '📎', n: 'Colecionador', d: 'Anexe um arquivo', t: (g) => g.counters.attach >= 1 },
    { id: 'hab1', em: '🌱', n: 'Primeiro passo', d: 'Marque um hábito como feito', t: (g) => g.counters.habit >= 1 },
    { id: 'hab7', em: '🔥', n: 'Hábito de ferro', d: 'Cumpra um hábito 7 dias seguidos', t: () => !!M.rotinaMaiorSeq && M.rotinaMaiorSeq() >= 7 },
    { id: 'meta1', em: '🏆', n: 'Meta batida', d: 'Chegue a 100% numa meta', t: (g) => g.counters.goal >= 1 },
  ];

  M.dayLog = () => {
    const g = M.db.game, k = M.today();
    return g.log[k] || (g.log[k] = { xp: 0, by: {} });
  };

  // concede XP; retorna quanto realmente deu (0 se bateu o limite)
  M.award = (kind, at) => {
    const g = M.db.game;
    g.counters[kind] = (g.counters[kind] || 0) + 1;
    const dl = M.dayLog(); dl.n = dl.n || {}; dl.n[kind] = (dl.n[kind] || 0) + 1;
    const modern = typeof document !== 'undefined' && document.documentElement?.dataset?.visual === 'modern';
    if (kind !== 'bonus' && M.checkQuests) M.checkQuests();
    let given = 0;
    if (M.db.settings.gamify && !modern) {
      const r = RULES[kind], log = M.dayLog();
      const used = log.by[kind] || 0;
      given = Math.max(0, Math.min(r.xp, r.cap - used));
      if (given > 0) {
        const before = M.levelOf(g.xp), goalBefore = log.xp >= M.db.settings.dailyGoal;
        g.xp += given; log.xp += given; log.by[kind] = used + given;
        touchStreak();
        if (at) FX.float('+' + given + ' XP', at.x, at.y);
        else FX.float('+' + given + ' XP', innerWidth - 120, 70);
        SFX.play(kind === 'task' ? 'done' : kind === 'check' ? 'check' : kind === 'copy' ? 'copy' : 'coin');
        const after = M.levelOf(g.xp);
        if (after > before) setTimeout(() => M.levelUp(after), 250);
        if (!goalBefore && log.xp >= M.db.settings.dailyGoal) {
          g.goalDays++; setTimeout(() => { SFX.play('goal'); FX.burst(null, null, 70); M.toast('⭐ Meta do dia batida!'); }, 400);
        }
      }
    } else {
      SFX.play(kind === 'task' ? 'done' : kind === 'check' ? 'check' : kind === 'copy' ? 'copy' : 'coin');
    }
    M.checkAch();
    M.renderHud();
    M.save();
    return given;
  };

  function touchStreak() {
    const s = M.db.game.streak, t = M.today();
    if (s.last === t) return;
    s.count = s.last === M.addDays(t, -1) ? s.count + 1 : 1;
    s.last = t;
  }

  M.checkAch = () => {
    const g = M.db.game;
    const modern = typeof document !== 'undefined' && document.documentElement?.dataset?.visual === 'modern';
    M.ACH.forEach((a) => {
      if (!g.achievements[a.id] && a.t(g)) {
        g.achievements[a.id] = M.today();
        if (!modern) setTimeout(() => { SFX.play('ach'); FX.burst(null, null, 40, 7); M.toast(`🏆 Conquista: ${a.em} ${a.n}`); }, 700);
      }
    });
  };

  M.levelUp = (lvl) => {
    const modern = document.documentElement.dataset.visual === 'modern';
    if (modern) return;
    el.classList.toggle('mc-level', modern);
    el.innerHTML = modern
      ? `<div class="lu"><h2>${M.uiIc('ach')} Você subiu de nível</h2>
        <p>Nível ${M.esc(lvl)} · ${M.esc(M.levelName(lvl))} · ${M.esc(M.db.game.xp)} XP</p>
        <button type="button" class="btn ghost">Dispensar</button></div>`
      : `<div class="lu"><div class="big">LEVEL UP!</div><div class="lvbox">${lvl}</div><div class="nm">${M.esc(M.levelName(lvl))}</div></div>`;
    el.hidden = false;
    SFX.play('level');
    if (modern) {
      const card = el.firstElementChild.getBoundingClientRect();
      FX.burst(card.left, card.top + card.height / 2);
    } else {
      FX.burst(innerWidth / 2, innerHeight / 2, 140, 13);
      setTimeout(() => FX.rain(), 300);
    }
    const close = () => { el.hidden = true; el.onclick = null; };
    el.onclick = close;
    if (modern) el.querySelector('button').addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { e.stopPropagation(); close(); }
    });
    setTimeout(close, 3600);
    M.checkAch();
  };

  document.addEventListener('myloot:appearance', () => {
    if (M.db?.game) M.renderHud();
  });

  M.renderHud = () => {
    const g = M.db.game, xp = g.xp, lv = M.levelOf(xp);
    const modern = document.documentElement.dataset.visual === 'modern';
    document.body.classList.toggle('nogame', !M.db.settings.gamify || modern);
    const from = M.levelXp(lv), to = M.levelXp(lv + 1), pct = (xp - from) / (to - from);
    M.$('#lvlBadge').textContent = lv;
    M.$('#lvlName').textContent = modern ? `Nível ${lv} · ${xp} XP` : M.levelName(lv);
    M.$('#xpbar').innerHTML = Array.from({ length: 12 }, (_, i) => `<i class="${i < Math.floor(pct * 12) ? 'on' : ''}"></i>`).join('');
    M.$('#xpText').textContent = `${xp - from} / ${to - from} XP`;
    const live = g.streak.last === M.today() || g.streak.last === M.addDays(M.today(), -1) ? g.streak.count : 0;
    M.$('#hudStreak b').textContent = live;
    M.$('#hudStreak .hud-streak-label').textContent = Number(live) === 1 ? ' dia seguido' : ' dias seguidos';
    const day = (g.log[M.today()] || { xp: 0 }).xp, goal = M.db.settings.dailyGoal || 50;
    const on = Math.min(8, Math.floor((day / goal) * 8));
    M.$('#goalSlots').innerHTML = Array.from({ length: 8 }, (_, i) => `<i class="${i < on ? 'on' : ''}"></i>`).join('');
    M.$('#hudGoal').title = `Meta de hoje: ${day} / ${goal} XP. Ganhe XP concluindo tarefas, hábitos e guardando itens.`;
    if (M.$('#goalTxt')) M.$('#goalTxt').textContent = `${Math.min(day, goal)}/${goal} XP`;
    for (const [id, value, maximum, label] of [
      ['xpbar', xp - from, to - from, 'Progresso para o próximo nível'],
      ['goalSlots', Math.min(day, goal), goal, 'Meta do dia em XP'],
    ]) {
      const bar = M.$('#' + id);
      const attributes = { role: 'progressbar', 'aria-valuemin': '0', 'aria-valuenow': value,
        'aria-valuemax': maximum, 'aria-label': label };
      for (const [key, val] of Object.entries(attributes)) {
        if (modern) bar.setAttribute(key, val);
        else bar.removeAttribute(key);
      }
      if (modern) bar.innerHTML = `<i style="width:${Math.min(100, Math.max(0, 100 * value / maximum))}%"></i>`;
    }
    if (M._lastXp != null && xp > M._lastXp) { const b = M.$('#lvlBadge'); b.classList.remove('bump'); void b.offsetWidth; b.classList.add('bump'); }
    M._lastXp = xp;
  };

  // ----- ações sobre itens/tarefas (com lixeira) -----
  // tipos que a Lixeira guarda e a lista do banco de onde cada um saiu
  // o mesmo registro em duas versões (versoes.js): os ids que entram nas contas, e se este entra
  M.valem = (k) => VERSOES.valem(M.db[k]);
  M.conta = (k, o) => M.valem(k).has(o.id);
  // já deu pontos em outro computador (db.pontuadas vem do «Juntar»)? Vale também para as outras versões do mesmo registro
  M.pontuada = (k, id) => (M.db.pontuadas && Object.prototype.hasOwnProperty.call(M.db.pontuadas, k + ':' + id) ? M.db.pontuadas[k + ':' + id] : 0);
  M.LIXO = { item: 'items', task: 'tasks', client: 'clients', opp: 'opps', fin: 'fin', cartao: 'cartoes', habit: 'habits', goal: 'goals', tool: 'tools' };
  // tira o objeto da sua lista e põe na Lixeira (quem chama salva, avisa e redesenha)
  M.paraLixeira = (kind, o) => { const k = M.LIXO[kind]; M.db[k] = (M.db[k] || []).filter((x) => x.id !== o.id); M.db.trash.unshift({ kind, data: o, at: Date.now() }); };
  M.newItem = (o) => {
    const t = Date.now();
    return Object.assign({ id: M.uid(), type: 'nota', title: '', desc: '', content: '', checklist: [], links: [], attachments: [], cat: '', status: 'ver', tags: [], date: '', fav: false, created: t, updated: t }, o);
  };
  M.trashItem = (it) => {
    M.db.items = M.db.items.filter((x) => x.id !== it.id);
    M.db.trash.unshift({ kind: 'item', data: it, at: Date.now() });
    M.save(); SFX.play('trash');
    M.toast('🗑️ Item para a lixeira', () => M.restoreFromTrash(it.id, true));
    M.render();
  };
  M.trashTask = (t) => {
    M.db.tasks = M.db.tasks.filter((x) => x.id !== t.id);
    M.db.trash.unshift({ kind: 'task', data: t, at: Date.now() });
    M.save(); SFX.play('trash');
    M.toast('🗑️ Tarefa para a lixeira', () => M.restoreFromTrash(t.id, true));
    M.render();
  };
  // ficha que volta da Lixeira (pode ter vindo de um backup de fora): completa o que falta para as telas não quebrarem; não tira nada
  M.arruma = (kind, o) => {
    const lista = (k) => { if (!Array.isArray(o[k])) o[k] = []; };
    if (kind === 'item') ['tags', 'checklist', 'links', 'attachments'].forEach(lista);
    else if (kind === 'client') { lista('tags'); lista('contatos'); ['nome', 'empresa', 'email', 'whats', 'insta', 'site', 'trello', 'pasta', 'notas'].forEach((k) => { if (o[k] == null) o[k] = ''; }); }
    else if (kind === 'opp') { o.valor = Number(o.valor) || 0; o.titulo = o.titulo || ''; o.obs = o.obs || ''; }
    else if (kind === 'fin') {
      if (M.dia(o.data) !== o.data) o.data = M.dia(o.data) || M.today();
      o.tipo = o.tipo === 'saida' ? 'saida' : 'entrada';
      o.valor = Number(o.valor) || 0;
      if (o.escopo != null && o.escopo !== '') o.escopo = o.escopo === 'pessoal' ? 'pessoal' : 'empresa';
      if (Array.isArray(o.baixas) && typeof FIN_CALC !== 'undefined') FIN_CALC.recalcularPago(o);
    } else if (kind === 'cartao') {
      o.nome = String(o.nome || '');
      o.fechamento = Math.min(31, Math.max(1, Math.trunc(Number(o.fechamento) || 1)));
      o.vencimento = Math.min(31, Math.max(1, Math.trunc(Number(o.vencimento) || 10)));
      o.escopo = o.escopo === 'empresa' ? 'empresa' : 'pessoal';
    }
  };
  M.restoreFromTrash = (alvo, silent) => {
    const i = M.db.trash.findIndex((x) => x === alvo || x.data.id === alvo);
    if (i < 0) return;
    const [e] = M.db.trash.splice(i, 1);
    const k = M.LIXO[e.kind] || 'tasks'; (M.db[k] || (M.db[k] = [])).push(e.data);
    M.arruma(e.kind, e.data);
    M.save(); SFX.play('undo'); M.render();
    if (!silent) M.toast('↩️ Restaurado');
  };

  M.allTags = () => {
    const s = new Set();
    M.db.items.forEach((i) => i.tags.forEach((t) => s.add(t)));
    return [...s].sort((a, b) => a.localeCompare(b));
  };
})();
