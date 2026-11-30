// Chat da aba IA: o que fica guardado (projetos, perfis, conversas, diário de eventos e lixeira).
// Mora em data/chat/v1, separado do db.json. Nada aqui apaga conversa: a lixeira é uma troca de pasta, com volta.
'use strict';
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const { WIN, ChatError, ehUuid, novoId, sha, chaveCaminho, gravarAtomico } = require('./util');

const TIPOS = new Set(['message.user', 'message.delta', 'message.final', 'run.state', 'run.error', 'tool.started', 'tool.updated', 'tool.finished', 'approval.requested', 'approval.resolved', 'session.changed']);
const TERMINAL = new Set(['completed', 'failed', 'cancelled', 'interrupted']);
const MAC = process.platform === 'darwin';
// abrir com uso exclusivo: o sistema segura o arquivo enquanto o dono vive e solta sozinho quando ele termina (a prova de que terminou)
const EXCLUSIVO = WIN ? 0x10000000 : MAC ? 0x20 | fs.constants.O_NONBLOCK : 0;
const inoDe = (f) => { try { return String(fs.statSync(f, { bigint: true }).ino); } catch (_) { return ''; } };
const bootId = () => { try { return fs.readFileSync('/proc/sys/kernel/random/boot_id', 'utf8').trim(); } catch (_) { return ''; } };
const inicioDe = (pid) => { try { const s = fs.readFileSync('/proc/' + pid + '/stat', 'utf8'); return s.slice(s.lastIndexOf(')') + 2).split(' ')[19] || ''; } catch (_) { return ''; } };

module.exports = function createStore(dir, { logger = () => {} } = {}) {
  const V1 = path.join(dir, 'v1');
  const P = { proj: path.join(V1, 'projects'), perf: path.join(V1, 'profiles'), conv: path.join(V1, 'conversations'), lixo: path.join(V1, 'trash'), tmp: path.join(V1, 'importing'), lock: path.join(V1, 'lock.json') };
  const projetos = new Map(), perfis = new Map(), metas = new Map();
  const abertas = new Map(); // id -> { events, seq, fd, ruim, uso }
  let aberto = false, perdida = false, batida = null, segredo = null, guardaFd = null, guardaArq = '', ilegiveis = 0;
  const avisadas = new Set();
  const eu = Object.assign({ pid: process.pid, nonce: novoId(), startedAt: new Date().toISOString(), host: os.hostname() }, EXCLUSIVO ? {} : { boot: bootId(), ini: inicioDe(process.pid) });

  // ---------- um servidor por pasta ----------
  const lerTrava = () => { try { return JSON.parse(fs.readFileSync(P.lock, 'utf8')); } catch (_) { return null; } };
  const vivo = (pid) => { if (!Number.isInteger(pid) || pid <= 0) return false; try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };
  // prova de que o dono da trava terminou. Tempo sem sinal de vida não é prova: o computador pode só ter dormido
  function terminou(d) {
    if (guardaFd != null && d.guarda && d.guarda === guardaArq) return true; // o sistema só entrega a guarda exclusiva depois que o dono sai
    if (d.host && d.host !== eu.host) return !!d.ino && d.ino !== inoDe(P.lock); // de outro computador: só vale se a pasta foi copiada de lá
    if (d.boot && d.ini && eu.boot) { // Linux: a hora em que o processo nasceu separa o dono de outro programa com o mesmo número
      if (d.boot !== eu.boot) return true;
      return !(d.pid === process.pid && d.ini === eu.ini) && inicioDe(d.pid) !== d.ini;
    }
    return Number.isInteger(d.pid) && d.pid > 0 && d.pid !== process.pid && !vivo(d.pid);
  }
  const ocupado = () => new ChatError(503, 'store_locked', 'O chat já está aberto em outro MyLoot deste computador. Feche o outro e tente de novo.', true);
  const semDisco = () => new ChatError(503, 'disk_error', 'Não consegui gravar na pasta do chat. Confira o espaço em disco.', true);
  function travar() {
    if (EXCLUSIVO) {
      // fora da pasta de dados: um arquivo de uso exclusivo lá dentro atrapalharia quem copia a pasta com o MyLoot aberto
      guardaArq = path.join(os.tmpdir(), 'myloot-chat-' + sha(chaveCaminho(fs.realpathSync.native(V1))).slice(0, 24) + '.trava');
      try { guardaFd = fs.openSync(guardaArq, fs.constants.O_RDWR | fs.constants.O_CREAT | EXCLUSIVO, 0o600); }
      catch (e) {
        if (['EBUSY', 'EAGAIN', 'EWOULDBLOCK', 'EACCES', 'EPERM'].includes(e.code)) throw ocupado();
        if (['ENOSPC', 'EROFS', 'EIO', 'EDQUOT'].includes(e.code)) throw semDisco();
        logger('chat: guarda exclusiva indisponível aqui (' + e.code + ')'); // sem ela, só um dono que não existe mais libera a trava
      }
    }
    for (let i = 0; i < 3; i++) {
      try {
        const fd = fs.openSync(P.lock, 'wx', 0o600);
        try { fs.writeFileSync(fd, JSON.stringify(Object.assign({}, eu, { guarda: guardaFd != null ? guardaArq : '', ino: String(fs.fstatSync(fd, { bigint: true }).ino) }))); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
        return;
      } catch (e) { if (e.code !== 'EEXIST') throw semDisco(); }
      let dono = null, resto = false;
      try { const t = fs.readFileSync(P.lock, 'utf8'); resto = Date.now() - fs.statSync(P.lock).mtimeMs > 10000; try { dono = JSON.parse(t); } catch (_) {} }
      catch (e) { if (e.code === 'ENOENT') continue; throw ocupado(); }
      // sem dono legível: o arquivo é escrito de uma vez só, então vazio ou cortado há tempo é resto de uma abertura que falhou
      if (!(dono && typeof dono === 'object' ? terminou(dono) : resto)) throw ocupado();
      const velho = P.lock + '.antiga';
      try {
        fs.renameSync(P.lock, velho);
        const tirei = JSON.parse(fs.readFileSync(velho, 'utf8') || 'null');
        if (tirei && (!dono || tirei.nonce !== dono.nonce)) { try { fs.linkSync(velho, P.lock); } catch (_) {} } // outro chegou antes: devolve
      } catch (_) {}
    }
    throw new ChatError(503, 'store_locked', 'O chat está sendo aberto por outro MyLoot. Tente de novo.', true);
  }
  // toda gravação confere antes se esta cópia ainda é a dona da pasta
  function exigeDono() {
    if (!aberto) throw new ChatError(503, 'closing', 'O MyLoot está fechando.', true);
    if (!perdida) {
      let d = null;
      try { d = JSON.parse(fs.readFileSync(P.lock, 'utf8')); }
      catch (e) { if (e.code && e.code !== 'ENOENT') { if (guardaFd != null) return; throw semDisco(); } } // leitura barrada por um instante (antivírus)
      if (!d || d.nonce !== eu.nonce) perdida = true;
    }
    if (perdida) throw new ChatError(503, 'store_locked', 'Outro MyLoot assumiu o chat. Feche um deles e abra de novo.', true);
  }
  const souDono = () => { try { exigeDono(); return true; } catch (_) { return false; } };

  const lerJson = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
  function carregarPasta(d, mapa) {
    for (const f of fs.readdirSync(d)) {
      const id = f.slice(0, -5);
      if (!f.endsWith('.json') || !ehUuid(id)) continue;
      try { const o = lerJson(path.join(d, f)); if (o && o.id === id) mapa.set(id, o); } catch (e) { logger('chat: não li ' + f + ' (' + e.message + ')'); }
    }
  }
  function abrir() {
    if (aberto) return;
    try { for (const d of [P.proj, P.perf, P.conv, P.lixo, P.tmp]) fs.mkdirSync(d, { recursive: true, mode: 0o700 }); }
    catch (_) { throw new ChatError(503, 'disk_error', 'Não consegui criar a pasta do chat. Confira o espaço em disco.', true); }
    try { travar(); } catch (e) { soltar(); throw e; }
    perdida = false; ilegiveis = 0;
    try {
      carregarPasta(P.proj, projetos); carregarPasta(P.perf, perfis);
      for (const [d, lixo] of [[P.conv, false], [P.lixo, true]]) {
        for (const id of fs.readdirSync(d)) {
          if (!ehUuid(id)) continue;
          try { const m = lerJson(path.join(d, id, 'meta.json')); if (!m || m.id !== id || !Array.isArray(m.participants)) throw new Error('formato'); if (lixo) m.state = 'trashed'; else if (m.state === 'trashed') m.state = 'archived'; metas.set(id, m); }
          catch (e) { ilegiveis++; logger('chat: conversa ' + id + ' ilegível, ficou guardada como está (' + e.message + ')'); }
        }
      }
    } catch (e) { soltar(); throw e; }
    aberto = true;
    batida = setInterval(() => { const d = lerTrava(); if (!d) return; if (d.nonce !== eu.nonce) { perdida = true; return; } try { const t = new Date(); fs.utimesSync(P.lock, t, t); } catch (_) {} }, 20000);
    batida.unref();
    recuperar();
  }
  // turno que ficou sem o final gravado (o MyLoot fechou, caiu ou o disco encheu): vence as aprovações e grava o final.
  // emCurso(id): ainda está rodando, não mexe. finalDe(id): o final já conhecido. A marca só sai depois que tudo foi gravado.
  function recuperar({ emCurso = () => false, finalDe = () => null, gravar = gravarEvento, so } = {}) {
    for (const m of so ? [so] : metas.values()) {
      const pend = new Set((Array.isArray(m.pendingRuns) ? m.pendingRuns : []).filter((id) => !emCurso(id)));
      if (!pend.size) continue;
      try {
        exigeDono();
        const c = conversa(m.id), abertos = new Map(), apr = new Map(), erros = new Set();
        for (const e of c.events) {
          if (e.type === 'message.user') for (const r of e.data.runs || []) if (pend.has(r.id)) abertos.set(r.id, r.participantId);
          if (e.type === 'run.state' && TERMINAL.has(e.data.status)) abertos.delete(e.runId);
          if (e.type === 'run.error') erros.add(e.runId);
          if (e.type === 'approval.requested' && pend.has(e.runId)) apr.set(e.data.approvalId, e);
          if (e.type === 'approval.resolved') apr.delete(e.data.approvalId);
        }
        for (const [id, e] of apr) gravar(m.id, { runId: e.runId, participantId: e.participantId, type: 'approval.resolved', data: Object.assign({ approvalId: id }, ((finalDe(e.runId) || {}).decididos || {})[id] || { status: 'expired' }) }, true);
        for (const [runId, participantId] of abertos) {
          const f = finalDe(runId) || { status: 'interrupted', reason: 'O MyLoot foi fechado no meio da resposta.' };
          if (f.error && !erros.has(runId)) gravar(m.id, { runId, participantId, type: 'run.error', data: f.error });
          gravar(m.id, { runId, participantId, type: 'run.state', data: Object.assign({ status: f.status }, f.reason ? { reason: f.reason } : {}) }, true);
        }
        const novo = Object.assign({}, m, { pendingRuns: m.pendingRuns.filter((id) => !pend.has(id)) });
        salvarMeta(novo); m.pendingRuns = novo.pendingRuns; avisadas.delete(m.id);
      } catch (e) { if (!avisadas.has(m.id)) { avisadas.add(m.id); logger('chat: ainda não gravei o fim do turno de ' + m.id + ': ' + e.message); } }
    }
  }
  function soltar() {
    try { const d = lerTrava(); if (d && d.nonce === eu.nonce) fs.renameSync(P.lock, P.lock + '.solta'); } catch (_) {}
    if (guardaFd != null) { try { fs.closeSync(guardaFd); } catch (_) {} guardaFd = null; }
  }
  // manter: um programa nosso ainda não confirmou que saiu; a pasta só libera quando este processo terminar
  function fechar(manter) {
    clearInterval(batida);
    for (const c of abertas.values()) fechaFd(c);
    abertas.clear();
    if (aberto && !manter) soltar();
    aberto = false;
  }

  // ---------- projetos e perfis ----------
  const salvarProjeto = (o) => { exigeDono(); gravarAtomico(path.join(P.proj, o.id + '.json'), JSON.stringify(o)); projetos.set(o.id, o); return o; };
  const salvarPerfil = (o) => { exigeDono(); gravarAtomico(path.join(P.perf, o.id + '.json'), JSON.stringify(o)); perfis.set(o.id, o); return o; };
  // segredo só desta cópia: serve para comparar a conta logada sem guardar e-mail nem código de conta
  function marcaConta(txt) {
    if (!txt) return null;
    const f = path.join(V1, 'conta.key');
    if (!segredo) { try { segredo = fs.readFileSync(f, 'utf8').trim(); } catch (_) {} }
    if (!/^[0-9a-f]{64}$/.test(segredo || '')) { exigeDono(); const s = crypto.randomBytes(32).toString('hex'); gravarAtomico(f, s); segredo = s; }
    return crypto.createHmac('sha256', segredo).update(txt).digest('hex');
  }

  // ---------- conversas ----------
  const pastaDe = (m) => path.join(m.state === 'trashed' ? P.lixo : P.conv, m.id);
  const salvarMeta = (m) => { exigeDono(); gravarAtomico(path.join(pastaDe(m), 'meta.json'), JSON.stringify(m)); return m; };
  function criar(m) {
    exigeDono();
    const d = path.join(P.conv, m.id);
    fs.mkdirSync(d, { mode: 0o700 });
    fs.writeFileSync(path.join(d, 'events.ndjson'), '', { mode: 0o600 });
    salvarMeta(m); metas.set(m.id, m);
    return m;
  }
  function fechaFd(c) { if (c && c.fd != null) { try { fs.closeSync(c.fd); } catch (_) {} c.fd = null; } }
  // lê o diário; a última linha cortada (queda de energia) vira cópia ao lado e sai do arquivo, sem perder as anteriores
  function lerDiario(f, id, consertar) {
    let b; try { b = fs.readFileSync(f); } catch (e) { if (e.code === 'ENOENT') return { events: [], seq: 0 }; throw e; }
    const events = []; let i = 0, seq = 0, ruim = false;
    while (i < b.length) {
      let fim = b.indexOf(10, i);
      const semFim = fim < 0; if (semFim) fim = b.length;
      const txt = b.subarray(i, fim).toString('utf8').trim();
      let e = null; if (txt) { try { e = JSON.parse(txt); } catch (_) {} }
      const bom = e && Number.isInteger(e.seq) && e.seq > seq && TIPOS.has(e.type) && e.data && typeof e.data === 'object';
      if (semFim && consertar) {
        try {
          if (bom) fs.appendFileSync(f, '\n');
          else { fs.writeFileSync(path.join(path.dirname(f), 'events.corrompido-' + i + '-' + sha(b.subarray(i)).slice(0, 12) + '.txt'), b.subarray(i)); fs.truncateSync(f, i); logger('chat: conversa ' + id + ' tinha a última linha cortada; guardei uma cópia do trecho.'); }
        } catch (e) { ruim = true; logger('chat: conserto de ' + id + ': ' + e.message); } // disco cheio: dá para ler, mas não para gravar até consertar
      }
      if (bom) { events.push(e); seq = e.seq; }
      i = fim + 1;
    }
    return { events, seq, ruim };
  }
  function conversa(id) {
    const m = metas.get(id);
    if (!m) throw new ChatError(404, 'not_found', 'Não achei essa conversa.');
    let c = abertas.get(id);
    if (c?.rollback != null) {
      try { fs.truncateSync(path.join(pastaDe(m), 'events.ndjson'), c.rollback); c.rollback = null; } catch (_) {}
    }
    if (c?.ruim && c.rollback == null) { fechaFd(c); abertas.delete(id); c = null; }
    if (!c) {
      let r; try { r = lerDiario(path.join(pastaDe(m), 'events.ndjson'), id, souDono()); } // só o dono conserta o arquivo
      catch (_) { throw new ChatError(503, 'disk_error', 'Não consegui ler essa conversa no disco.', true); }
      c = { events: r.events, seq: r.seq, fd: null, ruim: !!r.ruim, uso: 0 };
      abertas.set(id, c);
    }
    c.uso = Date.now();
    return c;
  }
  // ---------- leitura por pedaços ----------
  // o acesso pelo celular lê só o trecho de que precisa: a conversa fechada no computador não é carregada inteira para mostrar uma página
  function comArquivo(id, fn) {
    const m = metas.get(id);
    if (!m) throw new ChatError(404, 'not_found', 'Não achei essa conversa.');
    if (abertas.has(id)) return fn(null, conversa(id));
    let fd = null;
    try { fd = fs.openSync(path.join(pastaDe(m), 'events.ndjson'), 'r'); }
    catch (e) { if (e.code === 'ENOENT') return fn(null, { events: [], seq: 0 }); throw new ChatError(503, 'disk_error', 'Não consegui ler essa conversa no disco.', true); }
    try { return fn(fd, null); }
    catch (e) { if (e instanceof ChatError) throw e; throw new ChatError(503, 'disk_error', 'Não consegui ler essa conversa no disco.', true); }
    finally { fs.closeSync(fd); }
  }
  // um pedaço do diário depois (ou antes) de um evento, em ordem. pos, devolvido, poupa a procura do pedaço seguinte. mais = há outros adiante (ou antes) além dos devolvidos
  const pagina = (id, o) => comArquivo(id, (fd, c) => (c ? fatia(c, o) : fatiaArquivo(fd, o)));
  const ultimoSeq = (id) => comArquivo(id, (fd, c) => { if (c) return c.seq; const L = fatiaArquivo(fd, { antes: Infinity, bytes: 1 }).events; return L.length ? L.at(-1).seq : 0; });
  // do fim para o começo, sem guardar nada, até fn devolver true
  function procurarDoFim(id, fn) {
    for (let antes = Infinity, pos, mais = true; mais;) {
      const p = pagina(id, { antes, pos, bytes: BLOCO * 4 }); pos = p.pos;
      for (let i = p.events.length - 1; i >= 0; i--) if (fn(p.events[i])) return;
      mais = p.mais && p.events.length > 0; antes = p.events.length ? p.events[0].seq : antes;
    }
  }
  // conversas paradas há um tempo saem da memória (o disco tem tudo)
  function enxugar(emUso) {
    for (const [id, c] of abertas) if (c.rollback == null && !emUso(id) && Date.now() - c.uso > 5 * 60e3) { fechaFd(c); abertas.delete(id); }
  }
  // grava primeiro no disco; só depois quem chamou publica para a tela
  function gravarEvento(id, e, sync) {
    exigeDono();
    const m = metas.get(id), c = conversa(id);
    const ev = Object.assign({ v: 1, seq: c.seq + 1, ts: new Date().toISOString(), sessionId: id }, e.runId ? { runId: e.runId } : {}, e.participantId ? { participantId: e.participantId } : {}, { type: e.type, data: e.data });
    const buf = Buffer.from(JSON.stringify(ev) + '\n');
    if (c.ruim) throw new ChatError(503, 'disk_error', 'Não consegui gravar a conversa no disco. Confira o espaço livre e tente de novo.', true);
    let antes = null;
    try {
      if (c.fd == null) c.fd = fs.openSync(path.join(pastaDe(m), 'events.ndjson'), 'a', 0o600);
      antes = fs.fstatSync(c.fd).size;
      let n = 0; while (n < buf.length) n += fs.writeSync(c.fd, buf, n, buf.length - n);
      if (sync) fs.fsyncSync(c.fd);
    } catch (err) {
      // Preserve a parte confirmada do diário e não releia uma linha cujo sync falhou.
      if (antes != null) {
        try { fs.ftruncateSync(c.fd, antes); }
        catch (_) {
          fechaFd(c);
          try { fs.truncateSync(path.join(pastaDe(m), 'events.ndjson'), antes); }
          catch (_) { c.rollback = antes; }
        }
      }
      c.ruim = true;
      fechaFd(c);
      throw new ChatError(503, 'disk_error', 'Não consegui gravar a conversa no disco. Confira o espaço livre e tente de novo.', true);
    }
    c.events.push(ev); c.seq = ev.seq;
    return ev;
  }
  // arquivar e tirar da lixeira só mudam o estado; a lixeira é uma troca de pasta atômica
  function mudarEstado(id, estado) {
    const m = metas.get(id), antes = m.state;
    if (antes === estado) return m;
    exigeDono();
    const de = pastaDe(m), c = abertas.get(id);
    const novo = Object.assign({}, m, { state: estado, revision: m.revision + 1, updatedAt: new Date().toISOString() });
    const para = pastaDe(novo);
    if (de !== para) {
      fechaFd(c); abertas.delete(id);
      if (fs.existsSync(para)) throw new ChatError(409, 'conflict', 'Já existe uma conversa guardada com esse código.');
      try { fs.renameSync(de, para); } catch (_) { throw new ChatError(503, 'disk_error', 'Não consegui mover a conversa agora. Tente de novo.', true); }
    }
    // a partir daqui a pasta já está no lugar novo: se o manifesto falhar, a próxima abertura corrige pelo lugar
    Object.assign(m, novo);
    salvarMeta(m);
    return m;
  }

  // ---------- importação de backup: prepara numa pasta de trabalho e só então entra na lista ----------
  function importar(m, events) {
    exigeDono();
    const t = path.join(P.tmp, novoId());
    fs.mkdirSync(t, { recursive: true, mode: 0o700 });
    const fd = fs.openSync(path.join(t, 'events.ndjson'), 'w', 0o600);
    try { for (const e of events) fs.writeFileSync(fd, JSON.stringify(e) + '\n'); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
    gravarAtomico(path.join(t, 'meta.json'), JSON.stringify(m));
    exigeDono(); // a preparação pode demorar
    fs.renameSync(t, pastaDe(m));
    metas.set(m.id, m);
  }

  return { abrir, fechar, get aberto() { return aberto; }, get ilegiveis() { return ilegiveis; }, exigeDono, recuperar, pastaNeutra: P.tmp, projetos, perfis, metas, salvarProjeto, salvarPerfil, marcaConta, criar, salvarMeta, conversa, pagina, ultimoSeq, procurarDoFim, gravarEvento, mudarEstado, importar, enxugar };
};

const BLOCO = 64 * 1024, MAX_FATIA = 2000;
const eventoBom = (e) => !!e && Number.isInteger(e.seq) && TIPOS.has(e.type) && !!e.data && typeof e.data === 'object';
// { depois, antes, bytes }: o mesmo pedaço, de uma conversa que já está na memória
function fatia(c, { depois, antes }) {
  const L = c.events, tras = antes !== undefined, marco = tras ? antes : depois + 1;
  let a = 0, b = L.length; // primeiro evento com seq >= marco
  while (a < b) { const k = (a + b) >> 1; if (L[k].seq >= marco) b = k; else a = k + 1; }
  return tras ? { events: L.slice(Math.max(0, a - MAX_FATIA), a), mais: a > MAX_FATIA } : { events: L.slice(a, a + MAX_FATIA), mais: L.length > a + MAX_FATIA };
}
// o mesmo, lendo só os blocos necessários do arquivo. O começo é achado por busca binária: os eventos ficam em ordem de seq, um por linha
function fatiaArquivo(fd, { depois, antes, pos: ponto, bytes = BLOCO * 4 }) {
  const tam = fs.fstatSync(fd).size, tras = antes !== undefined, marco = tras ? antes : depois + 1;
  const ler = (pos, n) => { const b = Buffer.alloc(Math.max(0, Math.min(n, tam - pos))); let k = 0; while (k < b.length) { const r = fs.readSync(fd, b, k, b.length - k, pos + k); if (!r) break; k += r; } return b.subarray(0, k); };
  // de pos até o fim do bloco dele; o último bloco lido fica à mão, porque as linhas são curtas e vêm em seguida
  let bloco = null, qual = -1;
  const daqui = (pos) => { const k = Math.floor(pos / BLOCO); if (k !== qual) { bloco = ler(k * BLOCO, BLOCO); qual = k; } return bloco.subarray(pos - k * BLOCO); };
  // começo da primeira linha em pos ou depois
  function comeco(pos) {
    if (pos <= 0) return 0;
    for (let p = pos - 1, b; p < tam && (b = daqui(p)).length; p += b.length) { const i = b.indexOf(10); if (i >= 0) return p + i + 1; }
    return tam;
  }
  function linhaEm(pos) { // linha que começa em pos: { txt, fim }
    const P = [];
    for (let p = pos, b; p < tam && (b = daqui(p)).length; p += b.length) { const i = b.indexOf(10); if (i >= 0) { P.push(b.subarray(0, i)); return { txt: Buffer.concat(P).toString('utf8'), fim: p + i + 1 }; } P.push(b); }
    return { txt: Buffer.concat(P).toString('utf8'), fim: tam };
  }
  const evento = (t) => { try { const e = JSON.parse(t); return eventoBom(e) ? e : null; } catch (_) { return null; } };
  const inicio = (pos) => { const b = daqui(pos); return (b.length < 40 && pos + b.length < tam ? Buffer.concat([b, daqui(pos + b.length)]) : b).toString('latin1', 0, 40); };
  // seq da primeira linha boa a partir de pos (que é começo de linha)
  function seqEm(pos) {
    while (pos < tam) {
      const m = /^\{"v":1,"seq":(\d{1,15}),/.exec(inicio(pos));
      if (m) return { seq: Number(m[1]), pos };
      const l = linhaEm(pos), e = evento(l.txt);
      if (e) return { seq: e.seq, pos };
      pos = l.fim;
    }
    return null;
  }
  let lo = 0, hi = tam; // a linha em lo tem seq < marco (ou lo = 0); a partir de hi, todas têm seq >= marco (ou hi = fim)
  if (ponto !== undefined) lo = ponto;
  else if (marco === Infinity) lo = tam;
  else while (hi - lo > BLOCO) {
    const meio = Math.floor((lo + hi) / 2), x = seqEm(comeco(meio));
    if (!x || x.pos >= hi) { hi = meio; continue; }
    if (x.seq >= marco) hi = Math.min(meio, x.pos); else lo = x.pos;
  }
  let pos = lo; // daqui para a frente, linha a linha, até o primeiro evento com seq >= marco
  if (ponto === undefined && marco !== Infinity) for (pos = comeco(lo); pos < tam;) { const x = seqEm(pos); if (!x) { pos = tam; break; } if (x.seq >= marco) { pos = x.pos; break; } pos = linhaEm(x.pos).fim; }
  const events = []; let lido = 0;
  if (!tras) {
    let ult = marco - 1;
    while (pos < tam && !(lido >= bytes && events.length) && events.length < MAX_FATIA) {
      const l = linhaEm(pos), e = evento(l.txt);
      if (e && e.seq > ult) { events.push(e); ult = e.seq; }
      lido += l.fim - pos; pos = l.fim;
    }
    return { events, mais: pos < tam, pos };
  }
  // para trás: junta blocos até ter o orçamento, sempre em linhas inteiras
  let resto = Buffer.alloc(0), ini = pos;
  const poe = (b) => { const e = b.length ? evento(b.toString('utf8')) : null; if (e && e.seq < marco && (!events.length || e.seq < events.at(-1).seq)) events.push(e); };
  while (ini > 0 && !(lido >= bytes && events.length) && events.length < MAX_FATIA) {
    const n = Math.min(BLOCO, ini); ini -= n;
    const b = Buffer.concat([ler(ini, n), resto]); let f = b.length, i;
    while (f > 0 && (i = b.lastIndexOf(10, f - 1)) >= 0) { poe(b.subarray(i + 1, f)); f = i; }
    resto = b.subarray(0, f); lido += n;
  }
  if (ini === 0) poe(resto);
  return { events: events.reverse(), mais: ini > 0, pos: ini + resto.length };
}
module.exports.fatia = fatia;
module.exports.TIPOS = TIPOS;
module.exports.TERMINAL = TERMINAL;
