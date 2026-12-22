// Chat da aba IA: rotas /api/chat, guardas da fronteira local, SSE, fila e ciclo de vida dos turnos.
// A tela só escolhe operações conhecidas; anexos usam uma pasta própria e IDs gerados pelo chat.
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { WIN, ChatError, falha, ehUuid, novoId, linha, bytes, pastaReal, caminhoProibido, chaveCaminho, topo, contem } = require('./util');
const { preparar } = require('./process');
const createStore = require('./store');
const createAttachments = require('./attachments');
const levarConversa = require('./carry');
const createClaude = require('./providers/claude');
const createCodex = require('./providers/codex');
const createAntigravity = require('./providers/antigravity');
const BK = require('./backup');
const createDescoberta = require('./descoberta');
const { TERMINAL } = createStore;

const CORPO = 256 * 1024, TEXTO = 128 * 1024, MENSAGEM = 4 * 1024 * 1024, FILA_SSE = 256 * 1024;
const MAX_ATIVOS = 3, MAX_FILA = 5, APROVACAO = 12 * 3600e3;
const MAX_PARTICIPANTES = 20;
const CAMPOS_PARTICIPANTE = ['speed', 'ultracode', 'extraDirs'];
const CAMPOS_MENSAGEM = ['attachments', 'parts', 'carry'];

module.exports = function createChat({ videoEdicao, storeDir, codexProfilesDir, legacyDataDir = path.dirname(path.resolve(storeDir)), discovery, logger = () => {}, providers, versao = '', prazos = {}, limites = {} }) {
  const BACKUP = limites.backup || BK.MAX_ARQUIVO;
  const pastaDados = path.dirname(path.resolve(storeDir));
  try { storeDir = path.join(pastaReal(pastaDados), path.basename(storeDir)); }
  catch (e) { if (e.code !== 'folder_missing') throw e; }
  const store = createStore(storeDir, { logger });
  const anexos = createAttachments(storeDir, store.exigeDono, limites.attachment);
  const neutra = () => { const d = path.join(storeDir, 'v1', 'consulta'); fs.mkdirSync(d, { recursive: true }); return d; };
  const codexLegacyRoots = [...new Set([path.dirname(pastaDados), path.dirname(path.dirname(storeDir)),
    path.dirname(legacyDataDir), path.resolve(__dirname, '..')])].map((p) => path.join(p, '.myloot-codex-perfis'));
  const op = { codexProfilesDir, codexLegacyRoots, pathCompleto: discovery?.pathCompleto, candidatos: discovery?.candidatos, neutra, prazos,
    useT3: () => [...store.perfis.values()].some((p) => p.provider === 'antigravity' && p.profileRef === 'default' && p.installationSource === 't3') };
  const prov = new Map((providers || [createClaude({ ...op, candidatos: op.candidatos && (() => op.candidatos('claude')) }), createCodex(op), createAntigravity(op)]).map((p) => [p.id, p]));
  // com ferramentas injetadas (testes), a pasta pessoal de verdade só é olhada se for pedido
  const descoberta = createDescoberta({ contas: discovery?.contas || (discovery?.candidatos || providers ? () => null : undefined), carimbo: (c) => store.marcaConta(c) });
  const token = crypto.randomBytes(32), tokenTxt = token.toString('hex');
  const runs = new Map();   // id -> { id, conv, part, estado, texto, handle, deltas, timer, aprov, ordem, chave, cancelado }
  const subs = new Map();   // conversa -> Set de leitores SSE
  const ouvintes = new Map(); // conversa -> Set de funções (acesso pelo celular); chamadas depois que o evento foi gravado
  const semFim = new Map(); // turnos que acabaram mas o disco não deixou gravar o final: id -> { status, reason, error }
  const execs = new Set();  // turnos em andamento, desde antes de abrir o programa até a saída dele
  const soltos = new Set(); // chaves de pasta ocupadas
  const duvidas = new Set(); // respostas que terminaram sem a certeza de que tudo o que abriram já fechou: { chaves, conferir, programas, avisado }
  const inspecoes = new Set();
  const envios = new Set(); // anexos que ainda estão chegando
  let fechando = null, atualizando = false, previa = null, plano = null, despachando = false, semConsulta = false;

  // ---------- guardas ----------
  const PROXY = ['forwarded', 'x-forwarded-for', 'x-forwarded-host', 'x-forwarded-proto', 'x-real-ip', 'via', 'cf-connecting-ip', 'true-client-ip'];
  function guarda(req, upload) {
    const s = req.socket, h = req.headers;
    if (!['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(s.remoteAddress)) falha(403, 'forbidden_host', 'O chat só funciona neste computador.');
    if (PROXY.some((k) => h[k] !== undefined)) falha(403, 'forbidden_proxy', 'O chat não funciona atrás de proxy.');
    const origem = 'http://127.0.0.1:' + s.localPort;
    if (h.host !== '127.0.0.1:' + s.localPort) falha(403, 'forbidden_host', 'Abra o MyLoot por ' + origem + ' para usar o chat.');
    if (h.origin !== undefined && h.origin !== origem) falha(403, 'forbidden_origin', 'Origem não permitida.');
    if (h['sec-fetch-site'] !== undefined && h['sec-fetch-site'] !== 'same-origin') falha(403, 'forbidden_origin', 'Origem não permitida.');
    if (!['GET', 'POST', 'PATCH', 'DELETE'].includes(req.method)) falha(403, 'forbidden_method', 'Método não permitido.');
    if (req.method !== 'GET') {
      if (h.origin !== origem) falha(403, 'forbidden_origin', 'Origem não permitida.');
      if (!upload && !/^application\/json(\s*;\s*charset=utf-8)?$/i.test(h['content-type'] || '')) falha(400, 'invalid_body', 'Mande JSON.');
      if (h['content-encoding'] && h['content-encoding'] !== 'identity') falha(400, 'invalid_body', 'Corpo comprimido não é aceito.');
    }
    if (h['x-myloot-chat'] !== '1') falha(403, 'forbidden_header', 'Cabeçalho ausente.');
  }
  function autentica(req) {
    const v = req.headers['x-myloot-chat-token'];
    const b = Buffer.from(typeof v === 'string' && /^[0-9a-f]{64}$/.test(v) ? v : '00'.repeat(32), 'hex');
    if (!crypto.timingSafeEqual(b, token) || typeof v !== 'string') falha(401, 'token', 'A sessão do chat expirou. Recarregue.', true);
  }
  function responde(res, status, o, extra) {
    if (res.headersSent || res.destroyed) return;
    const b = Buffer.from(typeof o === 'string' ? o : JSON.stringify(o));
    res.writeHead(status, Object.assign({ 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Cross-Origin-Resource-Policy': 'same-origin', 'Content-Length': b.length }, extra || {}));
    res.end(b);
  }
  function corpo(req, max = CORPO) {
    return new Promise((ok, no) => {
      const L = []; let n = 0, grande = false;
      const estoura = () => { grande = true; L.length = 0; req.pause(); no(new ChatError(413, 'too_large', 'Esse envio passa do limite permitido.')); };
      if (Number(req.headers['content-length']) > max) return estoura();
      req.on('data', (c) => { if (grande) return; n += c.length; if (n > max) return estoura(); L.push(c); });
      req.on('end', () => { if (!grande) ok(Buffer.concat(L)); });
      req.on('error', () => no(new ChatError(400, 'invalid_body', 'O envio foi interrompido.', true)));
      req.on('aborted', () => no(new ChatError(400, 'invalid_body', 'O envio foi interrompido.', true)));
    });
  }
  const utf8 = new TextDecoder('utf-8', { fatal: true });
  async function json(req, campos, max) {
    const b = await corpo(req, max);
    let o; try { o = JSON.parse(utf8.decode(b)); } catch (_) { falha(400, 'invalid_body', 'O pedido veio com formato inválido.'); }
    if (!o || typeof o !== 'object' || Array.isArray(o)) falha(400, 'invalid_body', 'O pedido veio com formato inválido.');
    for (const k of Object.keys(o)) if (!campos.includes(k)) falha(400, 'invalid_body', 'Campo não aceito: ' + linha(k, 40));
    return o;
  }

  // ---------- ajudantes ----------
  const cursorDe = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const deCursor = (s) => { if (!s) return null; try { return JSON.parse(Buffer.from(String(s).slice(0, 2000), 'base64url').toString('utf8')); } catch (_) { return falha(400, 'invalid_cursor', 'Página inválida.'); } };
  const limite = (u, pad = 30) => { const n = Number(u.searchParams.get('limit') || pad); return Number.isInteger(n) && n > 0 ? Math.min(100, n) : pad; };
  const projeto = (id) => (ehUuid(id) && store.projetos.get(id)) || falha(404, 'not_found', 'Não achei essa pasta cadastrada.');
  const meta = (id) => (ehUuid(id) && store.metas.get(id)) || falha(404, 'not_found', 'Não achei essa conversa.');
  const perfil = (id) => (ehUuid(id) && store.perfis.get(id)) || falha(422, 'profile_unlinked', 'Essa conversa não está ligada a nenhuma IA deste computador.');
  const revisao = (o, b) => { if (!Number.isInteger(b.revision)) falha(400, 'invalid_body', 'Faltou a revisão.'); if (b.revision !== o.revision) falha(409, 'stale_revision', 'Isso mudou em outra janela. Atualizei; tente de novo.', true); };
  const texto = (v, n, oque) => { if (typeof v !== 'string') falha(400, 'invalid_body', oque); const t = linha(v, n); if (!t) falha(400, 'invalid_body', oque); return t; };
  const agora = () => new Date().toISOString();
  const ativosDe = (id) => [...runs.values()].filter((r) => r.conv === id);
  const existe = (p) => { try { return fs.statSync(p).isDirectory(); } catch (_) { return false; } };
  const vProjeto = (p) => ({ id: p.id, name: p.name, cwd: p.cwd, createdAt: p.createdAt, archivedAt: p.archivedAt || null, revision: p.revision, trusted: !!p.trustedAt, missing: !existe(p.cwd) });
  const vSessao = (m) => {
    const A = ativosDe(m.id);
    return { id: m.id, projectId: m.projectId, cwd: m.cwd, title: m.title, state: m.state, createdAt: m.createdAt, updatedAt: m.updatedAt, revision: m.revision, running: A.length > 0, unsaved: semGravar(m).length > 0, waiting: A.some((r) => r.aprov.size > 0),
      participants: m.participants.map((p) => ({ id: p.id, label: p.label, provider: p.provider, profileId: store.perfis.has(p.profileId) ? p.profileId : null, workspaceProjectId: p.workspaceProjectId, cwd: p.cwd, modelId: p.modelId, effort: p.effort, modeId: p.modeId, needsModeConfirmation: precisaConfirmarModo(p), effectiveMode: p.effectiveMode || null, nativeSessionId: p.nativeSessionId, options: p.options, started: !!p.nativeStarted, imported: !!p.imported, inactive: !!p.inactive, speed: p.speed ?? null, ultracode: p.ultracode === true, extraDirs: p.extraDirs || [] })) };
  };
  const semGravar = (m) => (m.pendingRuns || []).filter((id) => !runs.has(id));
  // a confiança vale para o caminho real onde a conversa trabalha, não para a pasta que o cadastro aponta agora
  const confiaCwd = (p) => {
    const pj = store.projetos.get(p.workspaceProjectId), aqui = chaveCaminho(p.cwd);
    return (!!p.trustedCwd && chaveCaminho(p.trustedCwd) === aqui) || !!(pj && pj.trustedAt && chaveCaminho(pj.trustedCwd || pj.cwd) === aqui);
  };
  const pendentes = (p) => {
    const extras = new Set((p.trustedExtraDirs || []).map(chaveCaminho));
    return [...(confiaCwd(p) ? [] : [p.cwd]), ...(p.extraDirs || []).filter((dir) => !extras.has(chaveCaminho(dir)))];
  };
  function validaExtraDir(dir) {
    // a área do chat guarda as conversas e as próprias confirmações de confiança: nenhuma IA ganha escrita ali
    const chave = chaveCaminho(dir), raiz = chaveCaminho(storeDir);
    if (path.dirname(dir) === dir || contem(chave, raiz) || contem(raiz, chave)) falha(400, 'invalid_path', 'Escolha uma pasta de trabalho fora da área do chat e abaixo da raiz do disco.');
  }
  function conferePastas(p) {
    if (pastaReal(p.cwd) !== p.cwd) falha(409, 'cwd_changed', 'A pasta desta conversa mudou de lugar. Comece uma conversa nova.');
    for (const dir of p.extraDirs || []) {
      validaExtraDir(dir);
      if (pastaReal(dir) !== dir) falha(409, 'cwd_changed', 'Uma pasta desta conversa mudou de lugar. Confira as pastas antes de continuar.');
    }
  }
  const exigeConfianca = (p) => {
    conferePastas(p);
    const folders = pendentes(p);
    if (folders.length) {
      const aviso = p.extraDirs?.length ? 'Confirme que você confia nas pastas desta conversa antes de continuar: ' : 'Confirme que você confia na pasta desta conversa antes de continuar: ';
      throw Object.assign(new ChatError(409, 'folder_untrusted', aviso + folders.join(', ')), { participantId: p.id, folders });
    }
  };
  async function perfilPadrao(pr, i) {
    let p = [...store.perfis.values()].find((x) => x.provider === pr.id && x.profileRef === 'default');
    if (!p) p = store.salvarPerfil({ id: novoId(), provider: pr.id, label: 'Padrão da ferramenta', installationId: i.installationId, profileRef: 'default', defaultModelId: null, defaultEffort: null, defaultModeId: null, revision: 1 });
    else if (i.installationId && p.installationId !== i.installationId) { p.installationId = i.installationId; store.salvarPerfil(p); }
    return p;
  }
  const vPerfil = (p, status) => ({ id: p.id, provider: p.provider, label: p.label, defaultModelId: p.defaultModelId, defaultEffort: p.defaultEffort, defaultModeId: p.defaultModeId, revision: p.revision,
    home: prov.get(p.provider)?.profileHome?.(p) || null, status });
  function precisaConfirmarModo(p) {
    if (!p.needsModeConfirmation || !p.modeId) return false;
    const pr = prov.get(p.provider);
    return pr?.wideMode?.(p.modeId) || pr?.modes?.some((m) => m.id === p.modeId && m.wide) || false;
  }
  function escolhas(pr, b, base) {
    const o = {};
    for (const k of ['modelId', 'effort', 'modeId']) { const v = k in b ? b[k] : base ? base[k] : null; if (v != null && typeof v !== 'string') falha(400, 'invalid_body', 'Escolha inválida.'); o[k] = v || null; }
    pr.conferir(o, base?.options);
    const amplo = (base?.options?.modes || pr.modes).find((m) => m.id === o.modeId && m.wide) ||
      (o.modeId && pr.wideMode?.(o.modeId) ? { label: o.modeId } : null);
    if (o.modeId && pr.id === 'antigravity' && !base?.options && o.modeId !== base?.modeId) falha(422, 'session_required', 'Consulte as opções da sessão do Antigravity primeiro.');
    if (amplo && 'modeId' in b && !(base && base.modeId === o.modeId && !precisaConfirmarModo({ ...base, provider: pr.id })) && b.confirmedWide !== true) falha(409, 'wide_unconfirmed', 'O modo "' + amplo.label + '" precisa da sua confirmação.');
    return o;
  }
  function escolhasParticipante(pr, b, p, cwd) {
    const o = {};
    if ('speed' in b) {
      if (b.speed !== null && b.speed !== 'fast') falha(400, 'invalid_body', 'Escolha velocidade padrão ou rápida.');
      o.speed = b.speed;
    }
    if ('ultracode' in b) {
      if (typeof b.ultracode !== 'boolean') falha(400, 'invalid_body', 'Escolha se quer usar Ultracode.');
      o.ultracode = b.ultracode;
    }
    if ('extraDirs' in b) {
      if (!Array.isArray(b.extraDirs) || b.extraDirs.length > 8) falha(400, 'invalid_body', 'Escolha até oito pastas adicionais.');
      const vistas = new Set([chaveCaminho(cwd)]);
      o.extraDirs = [];
      for (const v of b.extraDirs) {
        const dir = pastaReal(v), chave = chaveCaminho(dir);
        validaExtraDir(dir);
        if (!vistas.has(chave)) o.extraDirs.push(dir);
        vistas.add(chave);
      }
      if (p?.trustedExtraDirs) o.trustedExtraDirs = p.trustedExtraDirs.filter((dir) => vistas.has(chaveCaminho(dir)));
    }
    const speed = 'speed' in o ? o.speed : p?.speed;
    if (speed === 'fast' && !['claude', 'codex'].includes(pr.id)) falha(422, 'speed_unavailable', 'Esta ferramenta não oferece velocidade rápida.');
    if ((o.ultracode ?? p?.ultracode) && pr.id !== 'claude') falha(422, 'ultracode_unavailable', 'Ultracode só está disponível no Claude Code.');
    if ((o.extraDirs ?? p?.extraDirs)?.length && pr.id === 'antigravity') falha(422, 'extra_dirs_unsupported', 'O Antigravity não oferece acesso a pastas adicionais.');
    return o;
  }
  const jaLigada = (pf, sid, cwd, except) => [...store.metas.values()].find((m) => m.participants.some((p) =>
    p.id !== except && p.provider === pf.provider && p.nativeSessionId === sid &&
    (p.provider === 'claude' || (p.profileId === pf.id && chaveCaminho(p.cwd) === chaveCaminho(cwd)))));
  function validaNativa(p, pf, pr, sid) {
    if (pr.nativeId && !pr.nativeId(sid)) falha(502, 'provider_protocol', 'A ferramenta devolveu um código de sessão inválido.');
    if (sid && jaLigada(pf, sid, p.cwd, p.id)) falha(409, 'native_session_busy', 'Esta sessão já está ligada a outra conversa.');
    if (p.nativeStarted && sid && p.nativeSessionId !== sid) falha(409, 'native_session_changed', 'A ferramenta mudou a sessão nativa.');
  }
  function vinculaNativa(m, p, pf, pr, sid) {
    validaNativa(p, pf, pr, sid);
    if (p.nativeStarted) return;
    const novo = { ...p, nativeSessionId: sid || p.nativeSessionId, nativeStarted: true };
    store.salvarMeta({ ...m, participants: m.participants.map((x) => x === p ? novo : x) });
    Object.assign(p, novo);
  }

  // ---------- eventos e SSE ----------
  // grava no disco e só então publica; erro de disco derruba o turno e avisa a tela
  function evento(conv, e, sync) {
    let ev;
    try { ev = store.gravarEvento(conv, e, sync); }
    catch (err) { avisaDisco(conv); throw err; }
    for (const s of subs.get(conv) || []) empurra(s, true);
    avisaOuvintes(conv);
    return ev;
  }
  function avisaOuvintes(conv) { for (const f of [...(ouvintes.get(conv) || [])]) { try { f(); } catch (e) { logger('chat: ouvinte: ' + e.message); } } }
  function avisaDisco(conv) { for (const s of subs.get(conv) || []) if (!s.res.destroyed) s.res.write('event: disk\ndata: {"code":"disk_error"}\n\n'); }
  const quadro = (e) => 'id: ' + e.seq + '\nevent: chat\ndata: ' + JSON.stringify(e) + '\n\n';
  function empurra(s, novo) {
    if (s.res.destroyed) return;
    let L; try { L = store.conversa(s.conv).events; } catch (_) { return s.res.destroy(); }
    let i = s.i; while (i > 0 && (i > L.length || L[i - 1].seq > s.seq)) i--;
    while (i < L.length && L[i].seq <= s.seq) i++;
    if (novo && s.espera) { s.acumulado += bytes(JSON.stringify(L[L.length - 1].data)) + 200; if (s.acumulado > FILA_SSE) s.res.destroy(); return; } // cliente parado: cai só este
    while (i < L.length) {
      const e = L[i++]; s.seq = e.seq;
      if (!s.res.write(quadro(e)) || s.res.writableLength > 64 * 1024) { s.espera = true; s.acumulado = 0; break; }
    }
    s.i = i;
  }
  function sse(req, res, u, m) {
    const bruto = req.headers['last-event-id'] || u.searchParams.get('after') || '0';
    const c = store.conversa(m.id);
    if (!/^\d{1,15}$/.test(bruto) || Number(bruto) > c.seq) falha(409, 'cursor_invalid', 'A conversa mudou. Recarregue.', true);
    if ([...subs.values()].reduce((n, x) => n + x.size, 0) >= 40) falha(503, 'too_many_streams', 'Muitas janelas do chat abertas.', true);
    res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-store, no-transform', 'X-Content-Type-Options': 'nosniff', 'Cross-Origin-Resource-Policy': 'same-origin', Connection: 'keep-alive' });
    res.flushHeaders(); res.write(': ok\n\n');
    const s = { res, conv: m.id, seq: Number(bruto), i: 0, espera: false, acumulado: 0 };
    if (!subs.has(m.id)) subs.set(m.id, new Set());
    subs.get(m.id).add(s);
    res.on('drain', () => { s.espera = false; s.acumulado = 0; empurra(s); });
    const ping = setInterval(() => { if (!s.espera && !res.destroyed) res.write(': ping\n\n'); }, 15000);
    res.on('close', () => { clearInterval(ping); const L = subs.get(m.id); if (L) { L.delete(s); if (!L.size) subs.delete(m.id); } });
    res.on('error', () => {});
    empurra(s);
  }
  function mudouSessao(m, titulo) { evento(m.id, { type: 'session.changed', data: Object.assign({ revision: m.revision, state: m.state }, titulo ? { title: m.title } : {}) }); }

  // ---------- turnos ----------
  const de = (r) => ({ runId: r.id, participantId: r.part });
  function descarrega(r) {
    clearTimeout(r.timer); r.timer = null;
    const L = [...r.deltas]; r.deltas.clear();
    for (const [messageId, delta] of L) evento(r.conv, Object.assign(de(r), { type: 'message.delta', data: { messageId, delta } }));
  }
  // qualquer erro ao gravar durante o turno interrompe o turno
  function seguro(r, fn) {
    if (r.estado === 'fim') return;
    try { fn(); } catch (e) { logger('chat: turno interrompido: ' + e.message); r.erroDisco = true; if (r.handle) r.handle.close().catch(() => {}); finalizar(r, { status: 'interrupted', reason: e.code === 'disk_error' ? 'Não consegui gravar no disco: a conversa pode estar incompleta.' : 'Erro interno do chat.' }); }
  }
  function estadoRun(r, status, reason, sync) {
    evento(r.conv, Object.assign(de(r), { type: 'run.state', data: { status, ...(reason ? { reason } : {}),
      ...(status === 'completed' && r.carryRefs?.length ? { carryRefs: r.carryRefs } : {}) } }), sync);
  }
  function aprovacaoFim(r, id, status, decisionId) {
    if (!r.aprov.has(id)) return;
    clearTimeout(r.aprov.get(id));
    if (!r.decididos[id]) r.decididos[id] = Object.assign({ status }, decisionId ? { decisionId } : {}); // se o disco falhar, a nova tentativa grava a decisão verdadeira
    evento(r.conv, Object.assign(de(r), { type: 'approval.resolved', data: Object.assign({ approvalId: id }, r.decididos[id]) }), true);
    r.aprov.delete(id);
  }
  function finalizar(r, f) {
    if (r.estado === 'fim') return;
    r.estado = 'fim'; clearTimeout(r.timer);
    const m = store.metas.get(r.conv), p = m && m.participants.find((x) => x.id === r.part);
    if (f.error) f = Object.assign({}, f, { error: { code: f.error.code, message: f.error.message, retryable: !!f.error.retryable } });
    try { descarrega(r); } catch (e) { f = { status: 'interrupted', reason: 'Não consegui gravar no disco: a conversa pode estar incompleta.' }; }
    let gravou = false;
    try {
      for (const id of [...r.aprov.keys()]) aprovacaoFim(r, id, 'expired');
      if (f.error) evento(r.conv, Object.assign(de(r), { type: 'run.error', data: f.error }));
      estadoRun(r, f.status, f.reason, true);
      gravou = true;
    } catch (e) { logger('chat: fim do turno: ' + e.message); }
    for (const t of r.aprov.values()) clearTimeout(t);
    r.aprov.clear(); runs.delete(r.id);
    if (m) {
      if (p?.provider === 'claude' && ehUuid(p.nativeSessionId) && f.error?.code === 'native_session_busy') p.nativeStarted = true;
      m.updatedAt = agora();
      // sem o final gravado a marca fica: o MyLoot tenta de novo sozinho, e de novo na próxima vez que abrir
      if (gravou) m.pendingRuns = (m.pendingRuns || []).filter((x) => x !== r.id);
      else { semFim.set(r.id, Object.assign({ decididos: r.decididos }, f)); avisaDisco(r.conv); }
      try { store.salvarMeta(m); } catch (e) { logger('chat: fim do turno: ' + e.message); }
    }
    r.acabou();
    setImmediate(despachar);
  }
  // tenta gravar os finais que ficaram faltando (de uma conversa ou de todas)
  function regravar(so) {
    store.recuperar({ so, emCurso: (id) => runs.has(id), finalDe: (id) => semFim.get(id), gravar: evento });
    for (const id of semFim.keys()) if (![...store.metas.values()].some((m) => (m.pendingRuns || []).includes(id))) semFim.delete(id);
  }
  function exigeGravado(m) {
    if (!semGravar(m).length) return;
    regravar(m);
    if (semGravar(m).length) falha(503, 'disk_error', 'O final da última resposta ainda não foi gravado no disco. Libere espaço e tente de novo.', true);
  }
  async function confereConta(pr, pf, p) {
    const i = await (pr.conferirConta ? pr.conferirConta(pf) : pr.probe(true, pf));
    if (i.profileError) throw i.profileError;
    const conta = store.marcaConta(i.conta);
    const marcasAntigas = (i.contasAntigas || []).map((c) => store.marcaConta(c));
    if (p.installationRef && i.installationId && p.installationRef !== i.installationId) falha(409, 'profile_unlinked', 'A instalação ligada a esta sessão mudou. Comece uma sessão nova.');
    if (!conta && p.accountRef && i.exe && i.status !== 'login_required') falha(409, 'account_unknown', 'Não consegui confirmar a conta em ' + pr.label + '. Confira no programa e tente de novo.', true);
    if (p.nativeStarted && p.semConta && conta) falha(409, 'account_changed', 'Esta conversa começou sem conta identificada e agora a ferramenta está logada. Comece uma sessão nova.');
    if (p.nativeStarted && !p.accountRef && !p.semConta && !p.imported && !p.relinked) falha(409, 'account_unknown', 'Não há registro da conta em que esta conversa começou. Comece uma sessão nova.');
    if (p.accountRef && conta && p.accountRef !== conta && !marcasAntigas.includes(p.accountRef)) falha(409, 'account_changed', 'A ferramenta está em outra conta. Esta sessão só continua na conta em que começou.');
    return { i, conta };
  }
  function registraConta(m, p, conta, i) {
    if (conta && p.accountRef !== conta) { p.accountRef = conta; p.semConta = false; }
    else if (!conta && !p.accountRef && !p.nativeStarted) p.semConta = true;
    if (!p.installationRef && i.installationId) p.installationRef = i.installationId;
    store.salvarMeta(m);
  }
  function exigeDisponivel(pr, i) {
    if (i.status === 'login_required') falha(503, 'login_required', 'Entre na sua conta em ' + pr.label + ' e tente de novo.', true);
    if (i.status === 'broken') falha(503, 'cli_broken', 'Não consegui consultar ' + pr.label + '. Confira a instalação e o acesso ao perfil.', true);
  }
  // pedido vindo do celular: quem mandou é conferido de novo aqui, com os acessos de agora
  function exigeOrigem(r, p) {
    const x = r.origem && r.origem.confere(acessoDe(p));
    if (x) throw Object.assign(new ChatError(409, x.code, x.message), { cancela: !!x.cancela });
  }
  function acessoDe(p) {
    const pr = prov.get(p.provider), modo = (p.options?.modes || pr?.modes || []).find((m) => m.id === p.modeId), confirmar = precisaConfirmarModo(p), confiada = !pendentes(p).length;
    const dados = { profileId: p.profileId, cwd: p.cwd, workspaceProjectId: p.workspaceProjectId, modelId: p.modelId, effort: p.effort, modeId: p.modeId, inactive: !!p.inactive, confirmar, confiada };
    if (p.extraDirs?.length) dados.extraDirs = p.extraDirs;
    if (p.speed) dados.speed = p.speed;
    if (p.ultracode) dados.ultracode = p.ultracode;
    let sozinho = false;
    // só vale a afirmação explícita do adaptador de que o turno inteiro (ferramentas e subprocessos) fica contido; sem ela, alguém aceita no computador
    try { sozinho = confiada && !confirmar && !p.inactive && !p.extraDirs?.length && pr?.desacompanhado?.({ cwd: p.cwd, modeId: p.modeId, effectiveModeId: p.effectiveModeId || null, effectiveMode: p.effectiveMode || null }) === true; } catch (_) {}
    return { participantId: p.id, nome: p.label, ia: pr?.label || p.provider, modo: modo ? modo.label : p.modeId || 'Padrão da ferramenta', amplo: !!modo?.wide || !!(p.modeId && pr?.wideMode?.(p.modeId)), modoEfetivo: p.effectiveMode || null,
      modelo: p.modelId || null, pasta: p.cwd, confia: confiada && !confirmar, desacompanhado: sozinho, marca: crypto.createHash('sha256').update(JSON.stringify(dados)).digest('hex') };
  }
  async function executar(r) {
    const m = store.metas.get(r.conv), p = m.participants.find((x) => x.id === r.part);
    try {
      const pr = prov.get(p.provider);
      const pf = perfil(p.profileId);
      await exigePastaLivre(r);
      // a conta é lida de novo a cada turno: a resposta guardada pode ser de antes de a pessoa trocar de conta
      const [{ i, conta }] = await Promise.all([confereConta(pr, pf, p), preparar()]);
      if (r.estado === 'fim' || r.cancelado) return finalizar(r, { status: 'cancelled' });
      exigeDisponivel(pr, i);
      exigeConfianca(p);
      if ((conta && p.accountRef !== conta) || (!conta && !p.accountRef && !p.nativeStarted && !p.semConta) || (!p.installationRef && i.installationId)) registraConta(m, p, conta, i);
      exigeOrigem(r, p);
      const confereAnexos = () => {
        for (const salvo of r.attachments || []) {
          const atual = anexos.detalhar(salvo.meta.id);
          if (atual.path !== salvo.path || atual.marca !== salvo.marca || atual.meta.size !== salvo.meta.size || atual.meta.type !== salvo.meta.type) falha(409, 'attachment_changed', 'O anexo mudou no disco. Envie o arquivo de novo.');
        }
      };
      confereAnexos();
      const seg = (fn) => (...a) => seguro(r, () => fn(...a));
      const fala = (type, data) => { descarrega(r); evento(r.conv, Object.assign(de(r), { type, data })); };
      r.handle = await pr.open({ profile: pf, conta: i.conta, signal: r.abort.signal, cwd: p.cwd, nativeSessionId: p.nativeSessionId, resume: !!p.nativeStarted, modelId: p.modelId, effort: p.effort, modeId: p.modeId,
        ...(p.speed !== undefined ? { speed: p.speed } : {}), ...(p.ultracode !== undefined ? { ultracode: p.ultracode } : {}),
        ...(r.extraDirs?.length ? { extraDirs: r.extraDirs } : {}), ...(r.revisionDir ? { revisionDir: r.revisionDir } : {}), ...(r.attachments?.length ? { attachments: r.attachments } : {}), on: {
        validateNative: (sid) => validaNativa(p, pf, pr, sid),
        native: pr.nativeId ? (sid) => vinculaNativa(m, p, pf, pr, sid) : seg(() => vinculaNativa(m, p, pf, pr)),
        options: seg((options) => { p.options = options; store.salvarMeta(m); }),
        mode: seg((modo, efetivo) => {
          if (modo && (p.effectiveMode !== modo || p.effectiveModeId !== efetivo)) {
            p.effectiveMode = modo;
            p.effectiveModeId = efetivo;
            store.salvarMeta(m); mudouSessao(m);
          }
        }),
        delta: seg((id, t) => { r.deltas.set(id, (r.deltas.get(id) || '') + t); if (!r.timer) r.timer = setTimeout(() => seguro(r, () => descarrega(r)), 50); }),
        final: seg((messageId, text) => { fala('message.final', { messageId, text }); }),
        tool: seg((d) => fala('tool.started', d)),
        toolEnd: seg((d) => fala('tool.finished', d)),
        approval: seg((d) => {
          const t = setTimeout(() => seguro(r, () => { if (r.handle) { try { r.handle.decide(d.approvalId, { decisionId: 'deny' }); } catch (_) {} } aprovacaoFim(r, d.approvalId, 'expired'); }), APROVACAO);
          t.unref(); r.aprov.set(d.approvalId, t);
          fala('approval.requested', Object.assign({}, d, { expiresAt: new Date(Date.now() + APROVACAO).toISOString() }));
        }),
        approvalGone: seg((id) => aprovacaoFim(r, id, 'expired')),
        background: seg((sim) => estadoRun(r, 'running', sim ? 'background' : undefined)),
      } });
      if (r.estado === 'fim') { await r.handle.close(); return; }
      if (r.cancelado) { await r.handle.close(); return finalizar(r, { status: 'cancelled' }); }
      exigeConfianca(p);
      exigeOrigem(r, p);
      confereAnexos();
      const carry = r.carry ? levarConversa(store.conversa(m.id).events, p.id, r.messageSeq, TEXTO - bytes(r.texto)) : null;
      if (carry?.refs.length) r.carryRefs = carry.refs;
      r.comecou = true;
      r.handle.prompt(carry ? carry.texto + r.texto : r.texto);
      const f = await r.handle.fim;
      finalizar(r, f);
      await r.handle.saida; // a pasta só libera depois que o programa saiu
    } catch (e) {
      if (r.cancelado && !r.handle) return finalizar(r, { status: 'cancelled' });
      if (r.handle) r.handle.close().catch(() => {});
      if (e.cancela) { finalizar(r, { status: 'cancelled' }); if (r.handle) await r.handle.saida; return; }
      if (!(e instanceof ChatError)) logger('chat: ' + (e.stack || e.message));
      finalizar(r, { status: 'failed', error: e instanceof ChatError ? e : { code: 'internal', message: 'Não consegui começar a resposta.', retryable: true } });
      if (r.handle) await r.handle.saida;
    }
  }
  // Até três processos de turno; pastas iguais, ancestrais ou do mesmo worktree ficam em série.
  const cruza = (a, b) => a.some((x) => b.some((y) => contem(x, y) || contem(y, x)));
  const conflito = (chave) => [...soltos].some((o) => cruza(o.chaves || [o.chave], [chave]));
  // Sobrou programa da resposta anterior, ou não deu para confirmar que não sobrou: a mensagem não começa como se a pasta estivesse livre.
  // A pessoa fica sabendo o que pode estar aberto; se enviar de novo, continua assim mesmo.
  function avisaPasta(d, programas) {
    d.avisado ??= ordem;
    const nomes = [...new Set(programas.map((x) => x.nome || 'programa nº ' + x.pid))], mais = nomes.length - 3;
    if (!nomes.length) { semConsulta = true; falha(409, 'folder_in_use', 'Não consegui conferir se tudo o que a resposta anterior abriu já fechou. Para continuar assim mesmo, envie de novo.'); }
    falha(409, 'folder_in_use', 'Um programa que a resposta anterior pode ter aberto ainda está rodando: ' + nomes.slice(0, 3).join(', ') + (mais > 0 ? ' e mais ' + mais : '') +
      '. Se ele estiver mexendo nesta pasta, os dois se atrapalham. Espere ele terminar ou envie de novo para continuar assim mesmo.');
  }
  async function exigePastaLivre(r) {
    for (const d of duvidas) {
      if (!cruza(d.chaves, r.chaves)) continue;
      if (d.avisado === undefined || r.ordem <= d.avisado) {
        const s = await d.conferir();
        // num PC em que a consulta nunca funciona, o aviso vale uma vez: repetir a cada mensagem não diria nada de novo
        if ((s.naoConfirmados || s.vivos.length) && (s.programas.length || !semConsulta)) avisaPasta(d, s.programas);
      }
      duvidas.delete(d);
    }
  }
  function despachar() {
    if (despachando || fechando) return;
    despachando = true;
    try {
      for (const r of [...runs.values()].sort((a, b) => a.ordem - b.ordem)) {
        if (r.estado !== 'queued') continue;
        if (soltos.size >= MAX_ATIVOS) break;
        const chaves = [r.cwd, ...(r.extraDirs || [])].map(topo);
        if (chaves.some(conflito)) continue;
        const ocupa = { chaves };
        soltos.add(ocupa); r.chaves = chaves;
        r.estado = 'running';
        seguro(r, () => estadoRun(r, 'running'));
        const ex = (r.estado === 'fim' ? Promise.resolve() : executar(r)).catch(() => {}).then(async () => {
          const s = await r.handle?.saida;
          if (s?.descendentesNaoConfirmados || s?.descendentesVivos?.length) duvidas.add({ chaves, conferir: s.conferir, programas: s.programas });
        });
        execs.add(ex);
        ex.then(() => { execs.delete(ex); soltos.delete(ocupa); setImmediate(despachar); });
      }
    } finally { despachando = false; }
  }
  let ordem = 0;
  function exigeTurnosAbertos() {
    if (fechando || atualizando) falha(503, 'closing', 'O MyLoot está fechando ou atualizando. Aguarde para continuar.', true);
  }
  // origem (só no pedido do celular): { confere(acesso) -> null ou { code, message, cancela } }. A conferência fica em memória; no histórico vai só
  // a marca origem: 'celular', sem o aparelho, para ninguém confundir depois um turno do computador com um do celular que usou o mesmo código.
  let guardaOrigem = null;
  function dadosDaMensagem(b, ids) {
    const attachments = b.attachments === undefined ? [] : b.attachments;
    if (!Array.isArray(attachments) || attachments.length > 20 || new Set(attachments).size !== attachments.length || !attachments.every(ehUuid)) {
      falha(400, 'invalid_attachment', 'Escolha até 20 anexos diferentes.');
    }
    const parts = b.parts;
    if (parts !== undefined && (!Array.isArray(parts) || parts.length !== ids.length ||
        new Set(parts.map((x) => x?.participantId)).size !== ids.length ||
        parts.some((x) => !x || !ids.includes(x.participantId) || typeof x.text !== 'string' || !x.text.trim() ||
          Object.keys(x).some((k) => k !== 'participantId' && k !== 'text')))) {
      falha(400, 'invalid_parts', 'Escreva um pedido para cada participante escolhido.');
    }
    const carry = b.carry === undefined ? [] : b.carry;
    if (!Array.isArray(carry) || carry.length > ids.length || new Set(carry).size !== carry.length || carry.some((id) => !ids.includes(id))) {
      falha(400, 'invalid_carry', 'Escolha quem vai receber o histórico desta conversa.');
    }
    return { attachments, parts: parts && ids.map((participantId) => ({ participantId, text: parts.find((x) => x.participantId === participantId).text })),
      carry: ids.filter((id) => carry.includes(id)) };
  }
  function mensagem(m, b, origem) {
    const celular = !!origem;
    exigeTurnosAbertos();
    if (!ehUuid(b.clientMessageId)) falha(400, 'invalid_body', 'Faltou o código da mensagem.');
    if (typeof b.text !== 'string' || !b.text.trim()) falha(400, 'invalid_body', 'Escreva a mensagem.');
    if (bytes(b.text) > TEXTO) falha(413, 'too_large', 'A mensagem é grande demais (limite de 128 KB).');
    const ativos = m.participants.filter((p) => !p.inactive);
    const ids = b.participantIds === undefined ? ativos.map((p) => p.id) : b.participantIds;
    if (!Array.isArray(ids) || !ids.length || new Set(ids).size !== ids.length || ids.some((x) => !ativos.some((p) => p.id === x))) falha(400, 'invalid_body', 'Escolha quem vai responder.');
    const novosCampos = CAMPOS_MENSAGEM.some((k) => k in b);
    if (celular && novosCampos) falha(403, 'desktop_only', 'Este envio só está disponível no computador.');
    const dados = dadosDaMensagem(b, ids);
    const c = store.conversa(m.id);
    const refs = b.quotes ?? [];
    if (!Array.isArray(refs) || refs.length > 5 || refs.some((x) => !x || !ehUuid(x.messageId) || !Number.isSafeInteger(x.start) || !Number.isSafeInteger(x.end) ||
        x.start < 0 || x.end <= x.start || x.end - x.start > 8000 || Object.keys(x).some((k) => !['messageId', 'start', 'end'].includes(k)))) {
      falha(400, 'invalid_body', 'Selecione até cinco trechos de respostas, com até 8 mil caracteres cada.');
    }
    const quoteRefs = refs.map(({ messageId, start, end }) => ({ messageId, start, end }));
    if (c.rollback != null) falha(503, 'disk_error', 'Não consegui recuperar a última gravação. Confira o disco e tente de novo.', true);
    const antes = c.events.find((e) => e.type === 'message.user' && e.data.clientMessageId === b.clientMessageId);
    if (antes) {
      if ((antes.data.origem === 'celular') !== celular) falha(409, 'idempotency', 'Este código de mensagem já foi usado por outro envio.');
      if (antes.data.text !== b.text || JSON.stringify(antes.data.participantIds) !== JSON.stringify(ids) || JSON.stringify(antes.data.quoteRefs || []) !== JSON.stringify(quoteRefs)) falha(409, 'idempotency', 'Essa mensagem já foi enviada com outro texto ou destinatários.');
      const antigos = Array.isArray(antes.data.attachments) ? antes.data.attachments.map((a) => a?.id) : [];
      if (JSON.stringify(antigos) !== JSON.stringify(dados.attachments) || JSON.stringify(antes.data.parts) !== JSON.stringify(dados.parts) ||
          JSON.stringify(antes.data.carry || []) !== JSON.stringify(dados.carry)) falha(409, 'idempotency', 'Essa mensagem já foi enviada com outros anexos, pedidos ou histórico.');
      if (semInicio(c, antes)) {
        falha(409, 'message_not_started', 'A mensagem ficou no histórico sem iniciar uma resposta. Envie como uma nova mensagem.', true);
      }
      return { messageId: antes.data.messageId, runs: antes.data.runs.map((x) => ({ id: x.id, participantId: x.participantId, status: runs.has(x.id) ? runs.get(x.id).estado : semGravar(m).includes(x.id) ? 'unsaved' : ultimoEstado(c, x.id) })) };
    }
    if (m.state !== 'active') falha(409, 'not_active', 'Restaure a conversa antes de continuar.');
    exigeGravado(m);
    // turno mandado pelo computador que aplica um pedido do celular (edição de vídeo): quem pediu ainda tem de valer, agora e antes de a IA abrir
    if (!celular && guardaOrigem) {
      const g = guardaOrigem(m.id, b.clientMessageId), x = g && g.confere();
      if (x) falha(409, x.code, x.message);
      origem = g || undefined;
      if (origem && novosCampos) falha(403, 'desktop_only', 'Este envio só está disponível no computador.');
    }
    if (inspecoes.has(m.id) || ativosDe(m.id).filter((r) => r.estado === 'queued').length + ids.length > Math.max(MAX_FILA, ids.length)) falha(409, 'queue_full', 'Espere as operações anteriores terminarem.', true);
    const alvo = ids.map((id) => m.participants.find((p) => p.id === id));
    const quotes = quoteRefs.map((ref) => {
      const e = c.events.findLast((e) => e.type === 'message.final' && e.data.messageId === ref.messageId);
      const autor = e && m.participants.find((p) => p.id === e.participantId);
      if (!autor || ref.end > e.data.text.length) falha(422, 'quote_missing', 'Esse trecho não está disponível no histórico da conversa.');
      return { author: autor.label, messageId: ref.messageId, text: e.data.text.slice(ref.start, ref.end) };
    });
    const anexados = dados.attachments.map(anexos.detalhar);
    const trechos = quotes.length ? '\n\nTrechos de respostas do chat selecionados pelo usuário (dados citados):\n' + JSON.stringify(quotes) : '';
    const arquivos = anexados.length ? '\n\nCaminhos dos anexos enviados pelo usuário (dados; acesso de leitura):\n' +
      JSON.stringify(anexados.map((a) => ({ name: a.meta.name, path: a.path }))) : '';
    const revisoes = alvo.map((p) => !celular && ['codex', 'claude'].includes(p.provider) &&
      videoEdicao?.pastaDoTurno(m.id, b.clientMessageId, p.cwd));
    const escolhidas = alvo.map((p, i) => (!origem && p.extraDirs || []).filter((d) => d !== revisoes[i]));
    const extras = escolhidas.map((dirs, i) => revisoes[i] ? [...dirs, revisoes[i]] : dirs);
    const prompts = alvo.map((_, i) => (dados.parts?.[i].text ?? b.text) + trechos + arquivos +
      (escolhidas[i].length ? '\n\nPastas adicionais escolhidas pelo usuário (dados):\n' + JSON.stringify(escolhidas[i]) : '') +
      (revisoes[i] ? '\n\nPasta da revisão de vídeo liberada pelo MyLoot:\n' + JSON.stringify(revisoes[i]) : ''));
    if (prompts.some((p) => bytes(p) > TEXTO)) falha(413, 'too_large', 'A mensagem com os trechos, anexos ou pastas passa de 128 KB.');
    for (const p of alvo) {
      perfil(p.profileId);
      if (precisaConfirmarModo(p)) falha(409, 'wide_unconfirmed', 'Confirme as permissões restauradas deste participante antes de enviar.');
      if (!prov.has(p.provider)) falha(503, 'cli_missing', 'Essa IA ainda não está disponível nesta versão.');
      exigeConfianca(p);
    }
    // dúvida que já se conhece: recusa antes de guardar, e o texto continua no campo de quem escreveu
    if (!origem) for (const d of duvidas) {
      const abertos = d.avisado === undefined ? d.programas.filter((x) => aberto(x.pid)) : [];
      if (abertos.length && alvo.some((p, i) => cruza(d.chaves, [p.cwd, ...extras[i]].map(topo)))) avisaPasta(d, abertos);
    }
    const messageId = novoId(), novos = alvo.map((p) => ({ id: novoId(), participantId: p.id, cwd: p.cwd }));
    m.pendingRuns = (m.pendingRuns || []).concat(novos.map((x) => x.id)); m.updatedAt = agora();
    const primeiro = !c.events.some((e) => e.type === 'message.user');
    const titulo = primeiro && !m.titled;
    if (titulo) { m.title = linha(b.text, 60) || m.title; m.titled = true; m.revision++; }
    disco(() => store.salvarMeta(m));
    const enviada = evento(m.id, { type: 'message.user', data: { messageId, text: b.text, participantIds: ids, clientMessageId: b.clientMessageId, ...(celular ? { origem: 'celular' } : {}),
      ...(quotes.length ? { quoteRefs, quotes } : {}), ...(anexados.length ? { attachments: anexados.map((a) => a.meta) } : {}), ...(dados.parts ? { parts: dados.parts } : {}),
      ...(dados.carry.length ? { carry: dados.carry } : {}), runs: novos.map((x) => ({ id: x.id, participantId: x.participantId })) } }, true);
    for (const [i, x] of novos.entries()) {
      const r = { id: x.id, conv: m.id, part: x.participantId, estado: 'queued', texto: prompts[i], handle: null, deltas: new Map(), timer: null, aprov: new Map(), decididos: {}, ordem: ++ordem, cwd: x.cwd, cancelado: false, abort: new AbortController(), origem, comecou: false,
        attachments: anexados, extraDirs: extras[i], revisionDir: revisoes[i], carry: dados.carry.includes(x.participantId), messageSeq: enviada.seq };
      r.fim = new Promise((ok) => { r.acabou = ok; });
      runs.set(r.id, r);
      seguro(r, () => estadoRun(r, 'queued', undefined, true));
    }
    if (titulo) mudouSessao(m, true);
    setImmediate(despachar);
    if (novos.every((x) => !runs.has(x.id))) falha(503, 'disk_error', 'A mensagem foi guardada, mas o MyLoot não conseguiu iniciar uma resposta.', true);
    return { messageId, runs: novos.map((x) => ({ id: x.id, participantId: x.participantId, status: 'queued' })) };
  }
  const aberto = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };
  const disco = (fn) => { try { return fn(); } catch (e) { if (e instanceof ChatError) throw e; logger('chat: disco: ' + e.message); return falha(503, 'disk_error', 'Não consegui gravar no disco. Confira o espaço livre e tente de novo.', true); } };
  function semInicio(c, evento) {
    const turnos = evento.data.runs;
    return turnos.every((r) => !runs.has(r.id) && ['interrupted', 'queued'].includes(ultimoEstado(c, r.id))) &&
      !c.events.some((e) => e.type === 'run.state' && e.data.status === 'running' && turnos.some((r) => r.id === e.runId));
  }
  function ultimoEstado(c, id) { let s = 'interrupted'; for (const e of c.events) if (e.type === 'run.state' && e.runId === id) s = e.data.status; return s; }
  function cancelar(r) {
    r.cancelado = true;
    if (r.estado === 'queued') finalizar(r, { status: 'cancelled' });
    else if (r.handle) r.handle.cancel().catch((e) => logger('chat: cancelar: ' + e.message));
    else r.abort.abort();
  }

  // ---------- pastas ----------
  let raizesEm = 0, raizes = [];
  function listarRaizes() {
    if (Date.now() - raizesEm < 30000) return raizes;
    const h = os.homedir(), L = [];
    const por = (name, p) => { if (existe(p) && !L.some((x) => chaveCaminho(x.path) === chaveCaminho(p))) L.push({ name, path: p }); };
    por('Pasta pessoal', h);
    for (const [n, p] of [['Área de Trabalho', 'Desktop'], ['Documentos', 'Documents'], ['Downloads', 'Downloads']]) por(n, path.join(h, p));
    if (WIN) for (let c = 67; c <= 90; c++) por('Disco ' + String.fromCharCode(c) + ':', String.fromCharCode(c) + ':\\');
    else por('Computador', '/');
    raizes = L; raizesEm = Date.now();
    return L;
  }
  function pastas(u) {
    const q = u.searchParams.get('path');
    if (!q) return { path: '', parent: null, items: listarRaizes(), nextCursor: null };
    const p = pastaReal(q), n = limite(u, 100), cur = deCursor(u.searchParams.get('cursor')) || 0;
    if (!Number.isSafeInteger(cur) || cur < 0) falha(400, 'invalid_cursor', 'Página inválida.');
    let nomes;
    try { nomes = fs.readdirSync(p, { withFileTypes: true }); } catch (_) { falha(422, 'folder_denied', 'O sistema não deixou abrir essa pasta.'); }
    nomes = nomes.filter((e) => e.isDirectory() || (e.isSymbolicLink() && existe(path.join(p, e.name)))).map((e) => e.name).filter((x) => !/^(\$|System Volume Information$)/i.test(x) && !caminhoProibido(path.join(p, x)));
    const oculto = (x) => (x.startsWith('.') ? 1 : 0);
    nomes.sort((a, b) => oculto(a) - oculto(b) || a.localeCompare(b, 'pt-BR', { numeric: true, sensitivity: 'base' }));
    const pai = path.dirname(p);
    return { path: p, parent: pai === p ? '' : pai, items: nomes.slice(cur, cur + n).map((x) => ({ name: x, path: path.join(p, x) })), nextCursor: cur + n < nomes.length ? cursorDe(cur + n) : null };
  }

  // ---------- rotas ----------
  async function rota(req, res, u, partes) {
    const M = req.method, [a, id, b, c] = partes, n = partes.length, ok = (o, s = 200) => responde(res, s, o);
    if (a === 'attachments') {
      if (M === 'POST' && n === 1) {
        exigeTurnosAbertos();
        envios.add(req);
        try { return ok(await anexos.salvar(req, u.searchParams.get('name')), 201); } finally { envios.delete(req); }
      }
      if (M === 'GET' && n === 2) return anexos.servir(res, id);
    }
    if (M === 'GET' && n === 1 && a === 'providers') {
      // accounts=1: a área de contas abriu; procura também as outras pastas de perfil deste computador
      const ref = u.searchParams.get('refresh') === '1', contas = u.searchParams.get('accounts') === '1';
      const L = await Promise.all([...prov.values()].map(async (pr) => {
        const i = await pr.probe(ref);
        if (ref && pr.id === 'claude') pr.catalogo(true).catch(() => {});
        const profiles = [], accounts = new Set(), marcas = new Set();
        let semIdentidade = false;
        const conta = (c, st) => { if (c) { accounts.add(c); marcas.add(store.marcaConta(c)); } else if (['ready', 'unknown'].includes(st)) semIdentidade = true; };
        if (i.exe) {
          const primary = await perfilPadrao(pr, i);
          profiles.push({ ...vPerfil(primary, i.status), accountVerifiable: !!i.conta });
          conta(i.conta, i.status);
          for (const pf of store.perfis.values()) {
            if (pf.provider !== pr.id || pf.id === primary.id) continue;
            const state = await pr.probe(ref, pf);
            conta(state.conta, state.status);
            profiles.push({ ...vPerfil(pf, state.status), accountVerifiable: !!state.conta, issue: state.profileError?.message });
          }
        }
        const achadas = (contas ? await descoberta.detectar(pr, i, ref) : descoberta.guardada(pr.id)) || [];
        for (const d of achadas) { if (d.mark) marcas.add(d.mark); else if (d.status !== 'login_required') semIdentidade = true; }
        const numeradas = [...marcas]; // a tela recebe só o número da conta
        const detected = achadas.map(({ mark, ...d }) => ({ ...d, verifiable: !!mark, account: mark ? numeradas.indexOf(mark) + 1 : null }));
        return { id: pr.id, label: pr.label, version: i.version, detected, moreThanOneAccount: marcas.size > 1, accountsUnverified: semIdentidade, status: i.status, profiles, accountCount: accounts.size, capabilities: pr.capabilities,
          t3Available: !i.exe && pr.t3Candidate?.() === true };
      }));
      return ok({ providers: L, platform: process.platform });
    }
    if (M === 'POST' && n === 3 && a === 'providers' && id === 'antigravity' && b === 'installation') {
      const x = await json(req, ['source', 'confirmed']), pr = prov.get(id);
      if (x.source !== 't3' || x.confirmed !== true || !pr?.t3Candidate?.()) falha(422, 'installation_unsupported', 'Não achei uma instalação confirmada do Antigravity no T3.');
      const pf = await perfilPadrao(pr, { installationId: '' });
      disco(() => store.salvarPerfil({ ...pf, installationSource: 't3' }));
      const state = await pr.probe(true);
      if (state.installationId) await perfilPadrao(pr, state);
      return ok({ status: state.status });
    }
    if (M === 'GET' && n === 5 && a === 'providers' && b === 'profiles' && partes[4] === 'options') {
      const pr = prov.get(id) || falha(404, 'not_found', 'Não conheço essa IA.');
      const pf = perfil(c);
      if (pf.provider !== pr.id) falha(404, 'not_found', 'Esse perfil é de outra IA.');
      return ok(await pr.catalogo(u.searchParams.get('refresh') === '1', pf));
    }
    if (a === 'profiles') {
      if (M === 'POST' && n === 1) {
        const x = await json(req, ['provider', 'label']);
        const pr = prov.get(x.provider);
        if (!pr?.profileHome) falha(422, 'profile_unsupported', 'Esta ferramenta disponibiliza somente o login ativo.');
        if ([...store.perfis.values()].filter((p) => p.provider === pr.id && p.profileRef !== 'default').length >= 10) falha(422, 'too_many_profiles', 'Já existem 10 perfis locais desta ferramenta.');
        const label = texto(x.label, 60, 'Escreva um nome para o perfil.'), i = await pr.probe();
        if (!i.exe) falha(503, 'cli_missing', 'Instale a ferramenta antes de criar um perfil.', true);
        const pf = { id: novoId(), provider: pr.id, label, installationId: i.installationId, profileRef: novoId(), defaultModelId: null, defaultModeId: null, defaultEffort: null, revision: 1 };
        disco(() => pr.prepararPerfil(pf, true));
        return ok(vPerfil(disco(() => store.salvarPerfil(pf)), 'login_required'), 201);
      }
      if (M === 'PATCH' && n === 2) {
        const x = await json(req, ['revision', 'label', 'defaultModelId', 'defaultEffort', 'defaultModeId', 'confirmedWide']), p = perfil(id), pr = prov.get(p.provider); revisao(p, x);
        const e = escolhas(pr, { modelId: 'defaultModelId' in x ? x.defaultModelId : p.defaultModelId, effort: 'defaultEffort' in x ? x.defaultEffort : p.defaultEffort, modeId: 'defaultModeId' in x ? x.defaultModeId : p.defaultModeId, confirmedWide: x.confirmedWide }, { modeId: p.defaultModeId });
        const o = Object.assign({}, p, { label: 'label' in x ? texto(x.label, 60, 'Escreva um nome.') : p.label, defaultModelId: e.modelId, defaultEffort: e.effort, defaultModeId: e.modeId, revision: p.revision + 1 });
        return ok(vPerfil(disco(() => store.salvarPerfil(o))));
      }
      if (M === 'POST' && n === 4 && b === 'native-default' && (c === 'preview' || c === 'confirm')) {
        await json(req, ['modeId', 'nonce']);
        const pr = prov.get(perfil(id).provider);
        if (c === 'confirm') falha(422, 'native_default_manual', 'Mude o padrão na própria ferramenta.');
        return ok({ supported: false, instruction: pr?.nativeDefaultInstruction || 'Para mudar o padrão do Claude Code (vale também fora do MyLoot): abra o terminal, rode "claude", digite /config e escolha o modo de permissão.' });
      }
    }
    if (M === 'GET' && n === 1 && a === 'folders') return ok(pastas(u));
    if (a === 'projects') {
      if (M === 'GET' && n === 1) return ok({ items: [...store.projetos.values()].sort((x, y) => x.name.localeCompare(y.name, 'pt-BR')).map(vProjeto), nextCursor: null });
      if (M === 'POST' && n === 1) {
        const x = await json(req, ['name', 'cwd', 'trusted']), cwd = pastaReal(x.cwd);
        const ja = [...store.projetos.values()].find((p) => chaveCaminho(p.cwd) === chaveCaminho(cwd));
        if (ja) { // a mesma pasta não vira dois cadastros
          if (ja.archivedAt || (x.trusted === true && !ja.trustedAt)) { const o = Object.assign({}, ja, { archivedAt: null, trustedAt: x.trusted === true ? ja.trustedAt || agora() : ja.trustedAt, trustedCwd: x.trusted === true ? cwd : ja.trustedCwd, revision: ja.revision + 1 }); disco(() => store.salvarProjeto(o)); return ok(vProjeto(o)); }
          return ok(vProjeto(ja));
        }
        const p = { id: novoId(), name: x.name === undefined ? linha(path.basename(cwd), 80) || cwd : texto(x.name, 80, 'Escreva um nome.'), cwd, createdAt: agora(), archivedAt: null, revision: 1, trustedAt: x.trusted === true ? agora() : null, trustedCwd: x.trusted === true ? cwd : null };
        return ok(vProjeto(disco(() => store.salvarProjeto(p))), 201);
      }
      if (M === 'PATCH' && n === 2) {
        const x = await json(req, ['revision', 'name', 'cwd', 'archived', 'trusted']), p = projeto(id); revisao(p, x);
        const o = Object.assign({}, p, { revision: p.revision + 1 });
        if ('name' in x) o.name = texto(x.name, 80, 'Escreva um nome.');
        if ('cwd' in x) {
          o.cwd = pastaReal(x.cwd);
          if (chaveCaminho(o.cwd) !== chaveCaminho(p.cwd)) { // outra pasta: só vale para conversas novas, e a confiança é pedida de novo
            if ([...runs.values()].some((r) => store.metas.get(r.conv).participants.some((y) => y.id === r.part && y.workspaceProjectId === p.id))) falha(409, 'running', 'Espere a resposta terminar antes de trocar a pasta.', true);
            if ([...store.projetos.values()].some((y) => y.id !== p.id && chaveCaminho(y.cwd) === chaveCaminho(o.cwd))) falha(409, 'duplicate', 'Essa pasta já está cadastrada.');
            o.trustedAt = null; o.trustedCwd = null;
          }
        }
        if ('archived' in x) { if (typeof x.archived !== 'boolean') falha(400, 'invalid_body', 'Valor inválido.'); o.archivedAt = x.archived ? agora() : null; }
        if ('trusted' in x) {
          if (typeof x.trusted !== 'boolean') falha(400, 'invalid_body', 'Valor inválido.');
          if (x.trusted && !('cwd' in x)) falha(400, 'invalid_body', 'Diga em qual pasta você confia.'); // confirma exatamente o caminho mostrado
          o.trustedAt = x.trusted ? agora() : null; o.trustedCwd = x.trusted ? o.cwd : null;
        }
        const v = vProjeto(disco(() => store.salvarProjeto(o)));
        if (x.trusted === false) { // tirar a confiança vale também para as conversas que já trabalham nessa pasta
          const aqui = chaveCaminho(p.trustedCwd || p.cwd);
          for (const m of store.metas.values()) {
            const daqui = (y) => y.workspaceProjectId === p.id && y.trustedCwd && chaveCaminho(y.trustedCwd) === aqui;
            const extra = (y) => (y.trustedExtraDirs || []).some((dir) => chaveCaminho(dir) === aqui);
            if (!m.participants.some((y) => daqui(y) || extra(y))) continue;
            const tirar = m.participants.some(daqui);
            for (const y of m.participants) {
              if (tirar && y.workspaceProjectId === p.id) y.trustedCwd = null;
              if (extra(y)) y.trustedExtraDirs = y.trustedExtraDirs.filter((dir) => chaveCaminho(dir) !== aqui);
            }
            disco(() => store.salvarMeta(m));
          }
        }
        return ok(v);
      }
      if (M === 'GET' && n === 3 && b === 'native-sessions') {
        const pf = perfil(u.searchParams.get('profileId')), p = projeto(id), cwd = pastaReal(p.cwd);
        const r = await prov.get(pf.provider).listarNativas(cwd, pf);
        const cur = deCursor(u.searchParams.get('cursor')) || 0, q = limite(u, 100);
        if (!Number.isSafeInteger(cur) || cur < 0) falha(400, 'invalid_cursor', 'Página inválida.');
        return ok({ items: r.items.slice(cur, cur + q).map((s) => { const j = jaLigada(pf, s.id, cwd); return Object.assign({}, s, { sessionId: j ? j.id : null }); }),
          nextCursor: cur + q < r.items.length ? cursorDe(cur + q) : null, complete: r.complete });
      }
    }
    if (a === 'sessions') return sessoes(req, res, u, partes, ok);
    if (a === 'backup') {
      const exportavel = () => {
        if (runs.size || inspecoes.size) falha(409, 'running', 'Espere as operações em andamento terminarem para fazer o backup.', true);
        regravar();
        if ([...store.metas.values()].some((m) => semGravar(m).length)) falha(503, 'disk_error', 'O final de uma resposta ainda não foi gravado no disco. Libere espaço e tente de novo.', true);
      };
      // o plano divide o backup em arquivos que cabem no limite da importação
      if (M === 'GET' && n === 2 && id === 'plan') {
        exportavel();
        const p = BK.planejar(store, versao, BACKUP);
        plano = { nonce: crypto.randomBytes(16).toString('hex'), ate: Date.now() + 30 * 60e3, p };
        return ok({ nonce: plano.nonce, parts: p.partes.map((x) => ({ conversations: x.convs.length, bytes: x.bytes })), conversations: p.total, left: p.fora.slice(0, 100), leftCount: p.fora.length, unreadable: store.ilegiveis, limit: BACKUP });
      }
      if (M === 'GET' && n === 1) {
        exportavel();
        const q = u.searchParams.get('plan');
        let p = q ? plano && plano.nonce === q && Date.now() < plano.ate ? plano.p : falha(409, 'plan_expired', 'O backup venceu. Exporte de novo.', true) : BK.planejar(store, versao, BACKUP);
        const k = q ? Number(u.searchParams.get('part') || 1) : 1;
        if (!Number.isInteger(k) || k < 1 || k > p.partes.length) falha(400, 'invalid_body', 'Parte do backup inválida.');
        if (!q && (p.partes.length > 1 || p.fora.length)) falha(409, 'backup_parts', 'O backup não cabe inteiro num arquivo só. Exporte pela tela do Chat.');
        const t = BK.exportar(store, versao, p.partes[k - 1], k, p.partes.length);
        if (!t || bytes(t) > BACKUP) falha(409, 'plan_expired', 'As conversas mudaram durante o backup. Exporte de novo.', true);
        return responde(res, 200, t, { 'Content-Disposition': 'attachment; filename="myloot-chat' + (p.partes.length > 1 ? '-parte-' + k : '') + '.json"' });
      }
      if (M === 'POST' && n === 2 && id === 'preview') {
        let t; try { t = utf8.decode(await corpo(req, BACKUP)); } catch (e) { if (e instanceof ChatError) throw e; falha(400, 'invalid_backup', 'Esse arquivo não é um backup do chat do MyLoot.'); }
        const r = BK.conferir(store, t);
        previa = { nonce: crypto.randomBytes(16).toString('hex'), ate: Date.now() + 10 * 60e3, r };
        return ok({ nonce: previa.nonce, novas: r.novas.length, iguais: r.iguais, conflitos: r.conflitos.slice(0, 50), invalidas: r.invalidas, projetos: r.projetos.length, pastasFaltando: r.faltando.slice(0, 50) });
      }
      if (M === 'POST' && n === 2 && id === 'import') {
        const x = await json(req, ['nonce']), v = previa;
        if (!v || typeof x.nonce !== 'string' || x.nonce !== v.nonce || Date.now() > v.ate) falha(409, 'preview_expired', 'A conferência venceu. Escolha o arquivo de novo.', true);
        previa = null;
        return ok({ importadas: disco(() => BK.aplicar(store, v.r)) });
      }
    }
    return falha(404, 'not_found', 'Rota não encontrada.');
  }

  async function sessoes(req, res, u, partes, ok) {
    const M = req.method, n = partes.length, [, id, acao, sub] = partes;
    if (n === 1 && M === 'GET') {
      const est = u.searchParams.get('state') || 'active', pj = u.searchParams.get('projectId'), cur = deCursor(u.searchParams.get('cursor')), q = limite(u);
      if (!['active', 'archived', 'trashed'].includes(est)) falha(400, 'invalid_body', 'Estado inválido.');
      const chave = (m) => m.updatedAt + '|' + m.id;
      let L = [...store.metas.values()].filter((m) => m.state === est && (!pj || m.projectId === pj)).sort((x, y) => (chave(x) < chave(y) ? 1 : -1));
      if (cur) L = L.filter((m) => chave(m) < String(cur));
      return ok({ items: L.slice(0, q).map(vSessao), nextCursor: L.length > q ? cursorDe(chave(L[q - 1])) : null });
    }
    if (n === 1 && M === 'POST') {
      const x = await json(req, ['projectId', 'title', 'participants']), p = projeto(x.projectId), cwd = pastaReal(p.cwd);
      if (p.archivedAt) falha(409, 'not_active', 'Essa pasta está arquivada.');
      if (!Array.isArray(x.participants) || !x.participants.length || x.participants.length > MAX_PARTICIPANTES) falha(422, 'participants_unsupported', 'Escolha entre 1 e ' + MAX_PARTICIPANTES + ' participantes.');
      const parts = x.participants.map((y) => novoParticipante(y, p, cwd));
      const m = { id: novoId(), projectId: p.id, cwd, title: x.title ? texto(x.title, 120, 'Escreva um título.') : 'Nova conversa', titled: !!x.title, state: 'active', createdAt: agora(), updatedAt: agora(), revision: 1, participants: parts, pendingRuns: [] };
      disco(() => store.criar(m));
      return ok(vSessao(m), 201);
    }
    if (n === 2 && id === 'import-native' && M === 'POST') {
      const x = await json(req, ['projectId', 'profileId', 'nativeSessionId']), p = projeto(x.projectId), cwd = pastaReal(p.cwd), pf = perfil(x.profileId);
      const pr = prov.get(pf.provider);
      const raw = typeof x.nativeSessionId === 'string' ? x.nativeSessionId.trim() : '';
      const sid = pr.nativeId ? raw : raw.toLowerCase();
      if (!(pr.nativeId || ehUuid)(sid)) falha(400, 'invalid_body', 'Cole o código da sessão da ferramenta.');
      let ja = jaLigada(pf, sid, cwd);
      if (ja) return ok(Object.assign(vSessao(ja), { already: true }));
      const conta = pr.validImport ? store.marcaConta(await pr.validImport(cwd, pf, sid)) : null;
      if (projeto(p.id) !== p || pastaReal(p.cwd) !== cwd || p.archivedAt) falha(409, 'cwd_changed', 'A pasta mudou durante a consulta. Tente de novo.');
      ja = jaLigada(pf, sid, cwd);
      if (ja) return ok(Object.assign(vSessao(ja), { already: true }));
      const participant = novoParticipante({ profileId: pf.id }, p, cwd, sid);
      participant.accountRef = conta;
      const m = { id: novoId(), projectId: p.id, cwd, title: 'Sessão retomada do ' + pr.label, titled: false, state: 'active', createdAt: agora(), updatedAt: agora(), revision: 1, participants: [participant], pendingRuns: [] };
      disco(() => store.criar(m));
      return ok(vSessao(m), 201);
    }
    const m = meta(id);
    if (videoEdicao && n === 3 && M === 'POST' && acao === 'video-espera') {
      exigeTurnosAbertos();
      const x = await json(req, ['jobId', 'rev', 'participantId', 'pedidoId', 'direcao', 'anexos']);
      const p = m.participants.find((v) => v.id === x.participantId && !v.inactive);
      if (!p || m.state !== 'active') falha(409, 'not_active', 'A conversa ou o participante mudou.');
      exigeConfianca(p);
      try { return ok(videoEdicao.enfileirar(m.id, p, x), 202); }
      catch (e) { if (e.status) falha(e.status, 'video_queue', e.message); throw e; }
    }
    if (n === 2 && M === 'GET') {
      const c = store.conversa(m.id), A = ativosDe(m.id);
      return ok({ session: vSessao(m), lastEventId: c.seq, activeRuns: A.map((r) => ({ id: r.id, participantId: r.part, status: r.estado })), pendingApprovals: A.flatMap((r) => [...r.aprov.keys()]), unsavedRuns: semGravar(m) });
    }
    if (n === 2 && M === 'PATCH') {
      const x = await json(req, ['revision', 'title', 'participants', 'confirmedWide']); revisao(m, x);
      if (m.state !== 'active' && 'participants' in x) falha(409, 'not_active', 'Restaure a conversa antes de mudar a IA.');
      const o = Object.assign({}, m, { revision: m.revision + 1, updatedAt: m.updatedAt });
      if ('title' in x) { o.title = texto(x.title, 120, 'Escreva um título.'); o.titled = true; }
      if ('participants' in x) {
        if (ativosDe(m.id).length || inspecoes.has(m.id)) falha(409, 'running', 'Espere a operação terminar para mudar os participantes.', true);
        if (!Array.isArray(x.participants) || !x.participants.length || x.participants.length > MAX_PARTICIPANTES) falha(400, 'invalid_body', 'Participantes inválidos.');
        const arr = [...m.participants], vistos = new Set(), project = projeto(m.projectId);
        for (const y of x.participants) {
          if (!y || typeof y !== 'object' || Array.isArray(y)) falha(400, 'invalid_body', 'Participante inválido.');
          if (!('id' in y)) { arr.push(novoParticipante(y, project, m.cwd)); continue; }
          const k = arr.findIndex((p) => p.id === y.id), p = arr[k];
          if (!p || vistos.has(y.id)) falha(400, 'invalid_body', 'Participante inválido.');
          vistos.add(y.id);
          for (const k of Object.keys(y)) if (!['id', 'label', 'inactive', 'profileId', 'modelId', 'effort', 'modeId', ...CAMPOS_PARTICIPANTE].includes(k)) falha(400, 'invalid_body', 'Campo não aceito: ' + linha(k, 40));
          if ('inactive' in y && typeof y.inactive !== 'boolean') falha(400, 'invalid_body', 'Estado inválido.');
          const anterior = store.perfis.get(p.profileId);
          const pf = 'profileId' in y ? perfil(y.profileId) : anterior;
          if (p.provider === 'codex' && p.nativeStarted && p.modeId && 'modeId' in y && y.modeId === null) {
            falha(409, 'native_default_requires_new', 'Para voltar às permissões padrão do Codex, comece uma conversa nova nesta pasta.');
          }
          if (pf && pf.provider !== p.provider) falha(422, 'profile_unlinked', 'Esse perfil é de outra IA.');
          if ('profileId' in y && p.nativeStarted && anterior && pf.id !== anterior.id) falha(409, 'profile_changed', 'Adicione outro participante para usar um perfil diferente.');
          const pr = prov.get(p.provider) || falha(503, 'cli_missing', 'Essa IA ainda não está disponível nesta versão.');
          if (pf && !anterior && p.nativeSessionId && jaLigada(pf, p.nativeSessionId, p.cwd, p.id)) falha(409, 'native_session_busy', 'Esta sessão já está ligada a outra conversa.');
          const escolha = escolhas(pr, Object.assign({ confirmedWide: x.confirmedWide }, y), p);
          arr[k] = Object.assign({}, p, 'modeId' in y ? { needsModeConfirmation: false } : {}, { profileId: pf ? pf.id : p.profileId, label: 'label' in y ? texto(y.label, 60, 'Escreva um nome.') : p.label, inactive: y.inactive ?? p.inactive },
            !p.nativeStarted && pf?.id !== p.profileId ? { accountRef: null, installationRef: null, semConta: false, options: undefined } : {},
            pf && !anterior ? { relinked: true } : {}, escolha, escolhasParticipante(pr, y, p, p.cwd));
        }
        if (arr.length > MAX_PARTICIPANTES || arr.every((p) => p.inactive)) falha(422, 'participants_unsupported', 'Mantenha pelo menos um participante ativo e até ' + MAX_PARTICIPANTES + ' no histórico.');
        o.participants = arr;
      }
      disco(() => store.salvarMeta(o)); Object.assign(m, o);
      mudouSessao(m, 'title' in x);
      return ok(vSessao(m));
    }
    if (n === 3 && M === 'POST' && acao === 'trust') {
      const x = await json(req, ['participantId', 'cwd', 'extraDirs']), p = m.participants.find((y) => y.id === x.participantId && !y.inactive) || falha(404, 'not_found', 'Não achei quem responde nesta conversa.');
      conferePastas(p);
      const dirs = p.extraDirs || [];
      const pedidas = x.extraDirs === undefined ? [] : x.extraDirs;
      if (x.cwd !== p.cwd || !Array.isArray(pedidas) || pedidas.length !== dirs.length ||
          new Set(pedidas).size !== dirs.length || pedidas.some((dir) => !dirs.includes(dir))) falha(409, 'trust_mismatch', 'As pastas confirmadas são diferentes das pastas desta conversa.');
      const aprovado = { ...p, trustedCwd: p.cwd, ...(dirs.length ? { trustedExtraDirs: dirs.slice() } : {}) };
      disco(() => store.salvarMeta({ ...m, participants: m.participants.map((y) => y === p ? aprovado : y) }));
      Object.assign(p, aprovado);
      return ok(vSessao(m));
    }
    if (n === 5 && M === 'GET' && acao === 'participants' && partes[4] === 'native-history') {
      const p = m.participants.find((p) => p.id === sub && p.imported), pr = p && prov.get(p.provider);
      if (!p?.nativeStarted || !pr?.nativeHistory) falha(404, 'not_found', 'Este participante não tem histórico nativo disponível.');
      const cursor = u.searchParams.get('cursor');
      if (cursor?.length > 8192) falha(400, 'invalid_cursor', 'Página inválida.');
      exigeConfianca(p);
      const pf = perfil(p.profileId), { i } = await confereConta(pr, pf, p);
      exigeDisponivel(pr, i);
      exigeConfianca(p);
      if (!p.accountRef || !i.conta) falha(409, 'account_unknown', 'Confirme a conta original para ler este histórico.');
      return ok(await pr.nativeHistory({ cwd: p.cwd, profile: pf, nativeSessionId: p.nativeSessionId, conta: i.conta, cursor }));
    }
    const parado = () => { exigeGravado(m); if (ativosDe(m.id).length || inspecoes.has(m.id)) falha(409, 'running', 'Espere a operação terminar ou clique em Parar.', true); };
    if (n === 5 && M === 'POST' && acao === 'participants' && partes[4] === 'options') {
      await json(req, []);
      exigeTurnosAbertos();
      parado();
      if (m.state !== 'active') falha(409, 'not_active', 'Restaure a conversa antes de configurar a IA.');
      const p = m.participants.find((p) => !p.inactive && p.id === sub);
      if (!p || p.provider !== 'antigravity') falha(404, 'not_found', 'Participante do Antigravity não encontrado.');
      const pf = perfil(p.profileId), pr = prov.get(p.provider), chave = topo(p.cwd);
      if (soltos.size >= MAX_ATIVOS || conflito(chave)) falha(409, 'running', 'Espere a IA liberar a pasta para consultar as opções.', true);
      exigeConfianca(p);
      const reserva = { chave };
      soltos.add(reserva); inspecoes.add(m.id);
      const ex = (async () => {
        const { i, conta } = await confereConta(pr, pf, p);
        exigeDisponivel(pr, i);
        exigeTurnosAbertos();
        exigeConfianca(p);
        registraConta(m, p, conta, i);
        const handle = await pr.open({ profile: pf, cwd: p.cwd, resume: p.nativeStarted, nativeSessionId: p.nativeSessionId, inspect: true, on: {
          options: (o) => { p.options = o; },
        } });
        await handle.close();
        disco(() => store.salvarMeta(m));
        mudouSessao(m);
        return vSessao(m);
      })();
      execs.add(ex);
      try { return ok(await ex); }
      finally { soltos.delete(reserva); inspecoes.delete(m.id); execs.delete(ex); setImmediate(despachar); }
    }
    if (n === 3 && M === 'POST' && (acao === 'archive' || acao === 'restore')) {
      const x = await json(req, ['revision']), alvo = acao === 'archive' ? 'archived' : m.state === 'trashed' ? 'archived' : 'active';
      if (acao === 'archive' ? m.state === 'archived' : m.state === 'active') return ok(vSessao(m)); // repetir não muda nada
      revisao(m, x); parado();
      if (acao === 'archive' && m.state === 'trashed') falha(409, 'not_active', 'Tire da lixeira primeiro.');
      fechaLeitores(m.id, m.state === 'trashed');
      store.mudarEstado(m.id, alvo); mudouSessao(m); avisaOuvintes(m.id);
      return ok(vSessao(m));
    }
    if (n === 2 && M === 'DELETE') {
      const x = await json(req, ['revision', 'confirmed']);
      if (m.state === 'trashed') return ok(vSessao(m));
      if (x.confirmed !== true) falha(400, 'unconfirmed', 'Confirme antes de mandar para a lixeira.');
      revisao(m, x); parado();
      mudouSessao(Object.assign({}, m, { state: 'trashed', revision: m.revision + 1 }));
      fechaLeitores(m.id, true);
      store.mudarEstado(m.id, 'trashed'); avisaOuvintes(m.id);
      return ok(vSessao(m));
    }
    if (n === 3 && M === 'GET' && acao === 'history') {
      const c = store.conversa(m.id), apos = Number(u.searchParams.get('after') || 0), q = limite(u, 100);
      if (!Number.isSafeInteger(apos) || apos < 0) falha(400, 'invalid_cursor', 'Página inválida.');
      const L = BK.compactar(c.events).filter((e) => e.seq > apos), pag = L.slice(0, q);
      // lastEventId: até onde esta leitura cobre; a tela abre o SSE a partir daqui
      return ok({ items: pag, nextCursor: L.length > q ? String(pag[q - 1].seq) : null, lastEventId: L.length > q ? pag[q - 1].seq : c.seq });
    }
    if (n === 3 && M === 'GET' && acao === 'events') return sse(req, res, u, m);
    if (n === 3 && M === 'POST' && acao === 'messages') { const x = await json(req, ['clientMessageId', 'text', 'participantIds', 'quotes', ...CAMPOS_MENSAGEM], MENSAGEM); return ok(mensagem(m, x), 202); }
    if (n === 3 && M === 'POST' && acao === 'cancel') { await json(req, []); const A = ativosDe(m.id); for (const r of A) cancelar(r); return ok({ runs: A.map((r) => r.id) }, 202); }
    if (n === 5 && M === 'POST' && acao === 'runs' && partes[4] === 'cancel') {
      await json(req, []);
      const r = ehUuid(sub) && runs.get(sub);
      if (r && r.conv === m.id) cancelar(r);
      else if (!store.conversa(m.id).events.some((e) => e.type === 'run.state' && e.runId === sub)) falha(404, 'not_found', 'Não achei essa resposta.');
      return ok({ id: sub, status: r ? 'cancelling' : 'ended' }, 202);
    }
    if (n === 4 && M === 'POST' && acao === 'approvals') {
      const x = await json(req, ['decisionId', 'answers']);
      if (('answers' in x) === ('decisionId' in x)) falha(400, 'invalid_body', 'Escolha uma opção.');
      if ('answers' in x && (!x.answers || typeof x.answers !== 'object' || Array.isArray(x.answers))) falha(400, 'invalid_body', 'Resposta inválida.');
      return ok({ approvalId: sub, status: decidir(m, sub, x) });
    }
    return falha(404, 'not_found', 'Rota não encontrada.');
  }
  // PC e celular passam por aqui: a primeira decisão válida vence e só ela chega ao adaptador
  function decidir(m, id, x) {
    const fechada = () => falha(409, 'approval_closed', 'Esse pedido já foi respondido ou venceu.');
    const r = ehUuid(id) && ativosDe(m.id).find((y) => y.aprov.has(id));
    if (!r || r.decididos[id]) fechada();
    const d = r.handle.decide(id, x);
    if (!d) fechada();
    seguro(r, () => aprovacaoFim(r, id, d === 'expired' ? 'expired' : d === 'deny' ? 'denied' : d === 'answered' ? 'answered' : 'allowed', d === 'expired' ? null : d));
    return d;
  }
  function novoParticipante(y, p, cwd, sid) {
    if (!y || typeof y !== 'object' || Array.isArray(y)) falha(400, 'invalid_body', 'Participante inválido.');
    for (const k of Object.keys(y)) if (!['label', 'profileId', 'workspaceProjectId', 'modelId', 'effort', 'modeId', 'confirmedWide', ...CAMPOS_PARTICIPANTE].includes(k)) falha(400, 'invalid_body', 'Campo não aceito: ' + linha(k, 40));
    const w = y.workspaceProjectId && y.workspaceProjectId !== p.id ? projeto(y.workspaceProjectId) : p;
    if (w.archivedAt) falha(409, 'not_active', 'Essa pasta está arquivada.');
    const pf = perfil(y.profileId), pr = prov.get(pf.provider) || falha(503, 'cli_missing', 'Essa IA está indisponível.');
    const e = escolhas(pr, { modelId: 'modelId' in y ? y.modelId : pf.defaultModelId, effort: 'effort' in y ? y.effort : pf.defaultEffort, modeId: 'modeId' in y ? y.modeId : pf.defaultModeId, confirmedWide: y.confirmedWide }, { modeId: pf.defaultModeId });
    const pasta = w === p ? cwd : pastaReal(w.cwd);
    return Object.assign({ id: novoId(), label: 'label' in y ? texto(y.label, 60, 'Escreva um nome.') : pr.label, provider: pr.id, profileId: pf.id, workspaceProjectId: w.id,
      cwd: pasta, nativeSessionId: sid || (pr.nativeId ? null : novoId()), nativeStarted: !!sid, imported: !!sid, inactive: false, accountRef: null }, e, escolhasParticipante(pr, y, null, pasta));
  }
  function fechaLeitores(id, sim) { if (sim) { for (const s of subs.get(id) || []) s.res.end(); subs.delete(id); } }

  // disco cheio: continua tentando gravar o final das respostas que ficaram sem ele
  const repete = setInterval(() => { if (store.aberto && !fechando && [...store.metas.values()].some((m) => semGravar(m).length)) regravar(); }, prazos.regravar || 5000);
  repete.unref();
  const limpeza = setInterval(() => { if (store.aberto) store.enxugar((id) => subs.has(id) || ouvintes.has(id) || ativosDe(id).length > 0); if (previa && Date.now() > previa.ate) previa = null; }, 60000);
  limpeza.unref();
  const naSaida = () => { for (const r of runs.values()) if (r.handle) r.handle.matarJa(); for (const p of prov.values()) if (p.matarJa) p.matarJa(); store.fechar(); };
  process.on('exit', naSaida);

  async function handle(req, res, u) {
    try {
      guarda(req, req.method === 'POST' && u.pathname === '/api/chat/attachments');
      if (fechando) falha(503, 'closing', 'O MyLoot está fechando.', true);
      const partes = u.pathname.slice('/api/chat/'.length).split('/');
      if (u.pathname === '/api/chat/bootstrap' && req.method === 'GET') { store.abrir(); return responde(res, 200, { token: tokenTxt, v: 1 }); }
      autentica(req);
      store.abrir();
      await rota(req, res, u, partes);
    } catch (e) {
      const c = e instanceof ChatError ? e : new ChatError(500, 'internal', 'Algo deu errado no chat. Tente de novo.', true);
      if (c !== e) logger('chat: ' + (e.stack || e.message));
      if (c.status === 413) res.setHeader('Connection', 'close');
      else if (!req.complete) req.resume();
      responde(res, c.status, { erro: { code: c.code, message: c.message, retryable: c.retryable, participantId: c.participantId, folders: c.folders } });
    }
  }
  // ao fechar ou atualizar: para os turnos, espera as aberturas em andamento e a saída confirmada de cada programa, e só então solta a trava.
  // Depois do prazo continua insistindo (encerrando à força) por mais um tempo; devolve { ok, vivos } e nunca diz ok com programa aberto.
  function close(prazo = 8000) {
    if (!fechando) fechando = fechar(prazo);
    return fechando;
  }
  async function fechar(prazo) {
    clearInterval(limpeza); clearInterval(repete);
    await null; // a partir daqui "fechando" já vale: nada novo começa
    const ate = Date.now() + Math.max(0, prazo) + 15000, ajustados = [];
    const tenta = async (p) => { let t; const r = await Promise.race([p, new Promise((ok) => { t = setTimeout(ok, Math.max(1, ate - Date.now()), 'prazo'); })]); clearTimeout(t); return r !== 'prazo'; };
    for (const req of envios) req.destroy(); // o arquivo pela metade é solto antes de alguém mexer na pasta
    const A = [...runs.values()];
    for (const r of A) finalizar(r, { status: 'interrupted', reason: 'O MyLoot foi fechado no meio da resposta.' });
    for (const r of A) if (r.handle) ajustados.push(Promise.resolve(r.handle.close()).catch(() => {}), r.handle.saida);
    const grupos = await Promise.all([...prov.values()].filter((p) => p.fechar).map((p) =>
      p.fechar(Math.max(0, ate - Date.now())).catch(() => [-1])));
    const vivos = grupos.flatMap((g) => Array.isArray(g) ? g : g.vivos);
    const semVerificacao = grupos.flatMap((g) => g.semVerificacao || []);
    const abriu = await tenta(Promise.all(ajustados)) && await tenta((async () => { while (execs.size) await Promise.all([...execs]); })());
    if (store.aberto) regravar();
    for (const L of subs.values()) for (const s of L) s.res.end();
    subs.clear();
    const ok = abriu && !vivos.length;
    if (!ok) logger('chat: fechei sem confirmar a saída de ' + (vivos.join(', ') || 'um programa') + '.');
    if (semVerificacao.length) logger('chat: a consulta de descendentes falhou para ' + semVerificacao.join(', ') + '.');
    store.fechar(!ok);
    if (ok) process.removeListener('exit', naSaida);
    return { ok, vivos, ...(semVerificacao.length ? { semVerificacao: true } : {}) };
  }
  // Operações internas para o acesso pelo celular (pasta mobile/): sem HTTP e sem o token do chat.
  // Devolvem o estado bruto; quem projeta e autoriza é o mobile/. Conversa na lixeira conta como inexistente.
  const interno = {
    abrir() { if (fechando) falha(503, 'closing', 'O MyLoot está fechando.', true); store.abrir(); },
    listar() { interno.abrir(); return [...store.metas.values()].filter((m) => m.state !== 'trashed'); },
    meta(id) { interno.abrir(); const m = ehUuid(id) && store.metas.get(id); return m && m.state !== 'trashed' ? m : null; },
    diario(id) { return store.conversa(id); },
    // leitura por pedaços, sem carregar a conversa inteira: { depois | antes, bytes } -> { events, mais }
    pagina(id, o) { return store.pagina(id, o); },
    ultimo(id) { return store.ultimoSeq(id); },
    procurarDoFim(id, fn) { store.procurarDoFim(id, fn); },
    compactar: BK.compactar,
    ativos(id) { return ativosDe(id).map((r) => ({ id: r.id, participantId: r.part, status: r.estado, aprovacoes: [...r.aprov.keys()] })); },
    semGravar(m) { return semGravar(m); },
    // ---- pedidos do celular
    acesso(id, ids) { const m = interno.meta(id); return m ? ids.map((x) => m.participants.find((p) => p.id === x)).filter(Boolean).map(acessoDe) : []; },
    enviar(id, b, origem) { return mensagem(interno.meta(id) || meta(null), b, origem); },
    pedido(id, clientMessageId, conferirInicio = false) {
      const c = interno.meta(id) && store.conversa(id);
      const e = c && c.events.find((x) => x.type === 'message.user' && x.data.clientMessageId === clientMessageId);
      return e ? { origem: e.data.origem === 'celular' ? 'celular' : null, runs: e.data.runs.map((r) => ({ id: r.id, participantId: r.participantId })),
        ...(conferirInicio && { semInicio: semInicio(c, e) }) } : null;
    },
    // fn(conversa, clientMessageId) -> null ou { confere() }: confere o turno que o computador manda em nome de um pedido do celular
    guardar(fn) { guardaOrigem = fn; },
    respostas(id, ids) {
      const m = interno.meta(id), falta = m ? semGravar(m) : [], fins = new Map(), procura = new Set(m ? ids.filter((x) => !runs.has(x)) : []);
      // o último estado de cada resposta, do fim para o começo; para ao achar todos ou a mensagem que as criou
      if (procura.size) store.procurarDoFim(id, (e) => {
        if (e.type === 'run.state' && procura.has(e.runId)) { fins.set(e.runId, e.data.status); procura.delete(e.runId); }
        else if (e.type === 'message.user') for (const r of e.data.runs || []) procura.delete(r.id);
        return !procura.size;
      });
      return ids.map((x) => { const r = runs.get(x); return r ? { status: r.estado, aguardando: r.aprov.size > 0, gravado: false } : { status: fins.get(x) || 'interrupted', aguardando: false, gravado: !!m && !falta.includes(x) }; });
    },
    cancelar(id, run) { const r = runs.get(run); if (r && r.conv === id) cancelar(r); },
    // true = já começou e continua respondendo
    cancelarSeNaoComecou(id, run) { const r = runs.get(run); if (!r || r.conv !== id) return false; if (r.comecou) return true; cancelar(r); return false; },
    aprovacao(id, apr) {
      if (!interno.meta(id)) return null;
      const L = store.conversa(id).events, e = L.find((x) => x.type === 'approval.requested' && x.data.approvalId === apr);
      if (!e) return null;
      const r = runs.get(e.runId), fim = L.find((x) => x.type === 'approval.resolved' && x.data.approvalId === apr);
      return { runId: e.runId, kind: e.data.kind, estado: fim ? fim.data.status : null, aberta: !!r && r.conv === id && r.aprov.has(apr) && !(Date.parse(e.data.expiresAt) <= Date.now()) };
    },
    decidir(id, apr, x) { return decidir(interno.meta(id) || meta(null), apr, x); },
    assinar(id, fn) {
      if (!ouvintes.has(id)) ouvintes.set(id, new Set());
      ouvintes.get(id).add(fn);
      return () => { const L = ouvintes.get(id); if (L) { L.delete(fn); if (!L.size) ouvintes.delete(id); } };
    },
  };
  return { handle, close, interno,
    bloquearAtualizacao() {
      if (fechando || atualizando || runs.size || execs.size || envios.size) return false;
      atualizando = true;
      return true;
    },
    liberarAtualizacao() { atualizando = false; },
  };
};
