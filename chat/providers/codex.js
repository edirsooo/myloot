'use strict';
const perfisCodex = require('./codex-perfis');
const { isDeepStrictEqual } = require('node:util');
const proc = require('../process');
const abrirRpc = require('../rpc');
const { WIN, linha, pastaReal, chaveCaminho, esforcoPadrao } = require('../util');
const { erro, installation, closeRpc, turn, messages, pages, nativeId, optionId } = require('./rpc-common');

const id = 'codex', label = 'Codex';
const modes = [
  { id: 'read-only', label: 'Somente leitura', approvalPolicy: 'never', effective: 'readOnly' },
  { id: 'workspace-write', label: 'Editar na pasta e pedir permissão para sair', approvalPolicy: 'on-request', effective: 'workspaceWrite' },
  { id: 'danger-full-access', label: 'Acesso total sem perguntar', approvalPolicy: 'never', effective: 'dangerFullAccess', wide: true },
];
const workspaceConfig = {
  'sandbox_workspace_write.writable_roots': [],
  'sandbox_workspace_write.network_access': false,
};
const defaultModeId = 'workspace-write';
const inheritedEmpty = { efforts: [], defaultEffort: null, speeds: ['default'], ultracode: false };
const sandboxes = {
  readOnly: { type: 'readOnly', networkAccess: false },
  workspaceWrite: { type: 'workspaceWrite', writableRoots: [], networkAccess: false, excludeTmpdirEnvVar: false, excludeSlashTmp: false },
  dangerFullAccess: { type: 'dangerFullAccess' },
};
const STORE_OVERRIDE = 'cli_auth_credentials_store="file"';
const crossSecrets = /^(ANTHROPIC_|CLAUDE_CODE_OAUTH_TOKEN$|GOOGLE_API_KEY$|GEMINI_API_KEY$|GOOGLE_APPLICATION_CREDENTIALS$|VERTEX_API_KEY$)/i;

function confereSandbox(sandbox, mode) {
  const esperado = sandboxes[mode.effective];
  if (esperado.type !== 'workspaceWrite' || sandbox?.type !== esperado.type) return isDeepStrictEqual(sandbox, esperado);
  const { excludeTmpdirEnvVar, excludeSlashTmp } = sandbox;
  return typeof excludeTmpdirEnvVar === 'boolean' && typeof excludeSlashTmp === 'boolean' &&
    isDeepStrictEqual({ ...sandbox, excludeTmpdirEnvVar: false, excludeSlashTmp: false }, esperado);
}

module.exports = function createCodex(opts) {
  const { pathCompleto, neutra, prazos = {} } = opts;
  const { home, prepararPerfil } = perfisCodex(opts);
  // externa: pasta de perfil que já existia no computador (só para consultar o login)
  function env(profile, externa) {
    const e = proc.ambiente(pathCompleto());
    const dir = externa || prepararPerfil(profile);
    for (const k of Object.keys(e)) {
      if (crossSecrets.test(k) || (dir && /^(CODEX_|OPENAI_)/i.test(k))) delete e[k];
    }
    if (dir) e.CODEX_HOME = dir;
    return e;
  }
  const cli = installation({ ...opts, env, nome: 'codex', pacote: '@openai/codex', versionPattern: /\bcodex(?:-cli)?\s+(\d[\w.+-]*)/i });
  async function connect(i, profile, cwd, onMessage, signal, externa) {
    if (profile?.installationId && profile.installationId !== i.installationId) throw erro('profile_unlinked', 'Vincule o perfil à instalação atual do Codex.');
    const args = [...(home(profile) ? ['-c', STORE_OVERRIDE] : []), 'app-server'];
    const rpc = abrirRpc(i.exe, args, { cwd, env: env(profile, externa), dono: cli.dono, prazo: prazos.handshake, signal, onMessage: onMessage || ((m) => {
      if (m.id != null) rpc.send({ id: m.id, error: { code: -32601, message: 'Unsupported request' } });
    }) });
    try {
      await rpc.request('initialize', { clientInfo: { name: 'myloot', version: '1.0.0' } });
      rpc.send({ method: 'initialized' });
      return rpc;
    } catch (e) { await closeRpc(rpc); throw e; }
  }
  async function account(rpc) {
    const a = await rpc.request('account/read', { refreshToken: false });
    if (!a || !('account' in a)) throw erro('provider_protocol', 'O Codex não informou o estado do login.', 502);
    const c = a.account;
    const anterior = c?.id || (typeof c?.email === 'string' ? c.email.toLowerCase() : '');
    const identity = typeof c?.userId === 'string' && c.userId ? c.userId : anterior;
    const workspace = typeof c?.workspaceName === 'string' ? c.workspaceName : '';
    const marca = (id, ws) => 'codex|' + (ws ? JSON.stringify([id, ws]) : id);
    const conta = c?.type === 'chatgpt' && identity ? marca(identity, workspace) : '';
    const contasAntigas = conta ? [...new Set([identity, anterior].filter(Boolean)
      .flatMap((id) => [marca(id, workspace), marca(id, '')]))].filter((v) => v !== conta) : [];
    return { conta, contasAntigas, status: c || a.requiresOpenaiAuth === false ? 'ready' : 'login_required' };
  }
  async function query(profile, fn, externa) {
    const i = await cli.requireInstallation();
    const rpc = await connect(i, profile, neutra(), undefined, undefined, externa);
    try { return await fn(rpc); } finally { await closeRpc(rpc); }
  }
  // a mesma sondagem dos perfis, sem trocar o lugar onde essa pasta guarda a credencial
  const sondarPasta = ({ dir }) => query(null, account, dir).then(({ conta, status }) => ({ conta, status }));
  const loginCache = new Map();
  async function probe(refresh, profile) {
    const i = await cli.discover(refresh);
    if (!i.exe) return i;
    const key = profile?.id || 'default';
    const cached = loginCache.get(key);
    if (!refresh && cached && cached.installationId === i.installationId && Date.now() - cached.at < 45000) return cached;
    let state;
    try { state = await query(profile, account); }
    catch (e) { state = { status: 'broken', conta: '', ...(e.code === 'profile_unlinked' ? { profileError: e } : {}) }; }
    const result = { ...i, ...state, at: Date.now() };
    loginCache.set(key, result);
    return result;
  }
  async function models(rpc, internal = false) {
    const r = await pages(rpc.request, 'model/list', { limit: 100, includeHidden: false }, 'data');
    const list = r.items.filter((m) => optionId(m?.model || m?.id) && !m.hidden).map((m) => {
      const id = m.model || m.id;
      const efforts = [...new Set((m.supportedReasoningEfforts || []).map((e) => e?.reasoningEffort).filter(optionId))];
      const recommended = /^(gpt-6\.2-(sol|astra))$/i.test(id) && efforts.includes('medium');
      const speedTiers = Array.isArray(m.serviceTiers) ? m.serviceTiers : [];
      const fastTier = speedTiers.find((t) => t?.id === 'priority' || t?.id === 'fast')?.id ||
        (Array.isArray(m.additionalSpeedTiers) && m.additionalSpeedTiers.includes('fast') ? 'priority' : null);
      return { id, label: linha(m.displayName || id, 100), description: linha(m.description, 160), efforts, defaultEffort: esforcoPadrao(efforts, m.defaultReasoningEffort),
        speeds: fastTier ? ['default', 'fast'] : ['default'], ultracode: false, recommended, inherited: !!m.isDefault, ...(internal ? { fastTier } : {}) };
    });
    return { models: list, modes, defaultModeId, inherited: list.find((m) => m.inherited) || inheritedEmpty, source: 'model/list', status: r.complete ? 'ready' : 'partial', nativeDefaultWritable: false };
  }
  async function catalogo(refresh, profile) {
    try { return await query(profile, models); }
    catch (_) { return { models: [], modes, defaultModeId, inherited: inheritedEmpty, status: 'unavailable', nativeDefaultWritable: false }; }
  }
  function conferir({ modelId, effort, modeId, speed }, options) {
    if (modeId && !modes.some((m) => m.id === modeId)) throw erro('permission_unsupported', 'O Codex não reconhece esse modo de acesso.');
    const m = options && (modelId ? options.models.find((m) => m.id === modelId) : options.inherited);
    if (modelId && (!optionId(modelId) || (options && !m))) throw erro('model_unavailable', 'O Codex não oferece esse modelo neste perfil.');
    if (effort && (!optionId(effort) || (options && !m?.efforts.includes(effort)))) throw erro('effort_unavailable', 'Este modelo do Codex não oferece esse esforço.');
    if (speed === 'fast' && options && !m?.speeds?.includes('fast')) throw erro('speed_unavailable', 'Este modelo do Codex não oferece velocidade rápida.');
  }
  const mesmaPasta = (x, cwd) => {
    try { return chaveCaminho(pastaReal(x)) === chaveCaminho(cwd); } catch (_) { return false; }
  };
  async function listarNativas(cwd, profile) {
    return query(profile, async (rpc) => {
      const r = await pages(rpc.request, 'thread/list', { cwd, limit: 100, archived: false }, 'data');
      return { ...r, items: r.items.filter((s) => nativeId(s?.id) && mesmaPasta(s.cwd, cwd)).map((s) => ({
        id: s.id, name: linha(s.name || s.preview || label, 120), status: linha(s.status?.type, 40), active: s.status?.type === 'active',
      })) };
    });
  }
  async function validImport(cwd, profile, id) {
    return query(profile, async (rpc) => {
      const { thread } = await rpc.request('thread/read', { threadId: id, includeTurns: false });
      if (thread?.id !== id || !mesmaPasta(thread.cwd, cwd)) throw erro('cwd_changed', 'Essa sessão do Codex pertence a outra pasta.');
      if (thread.status?.type === 'active') throw erro('native_session_busy', 'A sessão do Codex já está aberta.');
      const a = await account(rpc);
      if (!a.conta) throw erro('account_unknown', 'Entre no Codex com uma conta identificável para vincular a sessão.');
      return a.conta;
    });
  }
  async function nativeHistory({ cwd, profile, nativeSessionId, conta, cursor }) {
    return query(profile, async (rpc) => {
      if (!conta || (await account(rpc)).conta !== conta) throw erro('account_changed', 'Confirme a conta original do histórico do Codex.', 409);
      const { thread } = await rpc.request('thread/read', { threadId: nativeSessionId, includeTurns: false });
      if (thread?.id !== nativeSessionId || !mesmaPasta(thread.cwd, cwd)) throw erro('cwd_changed', 'A pasta nativa da sessão do Codex mudou.');
      let page;
      try {
        page = await rpc.request('thread/turns/list', { threadId: nativeSessionId, itemsView: 'full', limit: 6, ...(cursor ? { cursor } : {}) });
      } catch (_) { throw erro('native_history_unavailable', 'Esta versão do Codex não conseguiu fornecer o histórico. Abra a sessão no Codex para ler as mensagens.'); }
      if (!Array.isArray(page?.data)) throw erro('provider_protocol', 'O histórico do Codex veio em um formato incompatível.', 502);
      const entries = [];
      for (const turn of [...page.data].reverse()) {
        for (const item of Array.isArray(turn?.items) ? turn.items : []) {
          if (!item) continue;
          const text = item.type === 'agentMessage' ? item.text : item.type === 'userMessage' && Array.isArray(item.content) ?
            item.content.filter((c) => c?.type === 'text' && typeof c.text === 'string').map((c) => c.text).join('\n') : '';
          if (typeof text === 'string' && text) entries.push({ role: item.type === 'userMessage' ? 'user' : 'assistant', text: text.slice(0, 24000), shortened: text.length > 24000 });
          if (entries.length >= 60) return { entries, nextCursor: page.nextCursor || null, shortened: true };
        }
      }
      return { entries, nextCursor: page.nextCursor || null };
    });
  }

  async function open(ctx) {
    const { on, cwd, profile, nativeSessionId } = ctx;
    const i = await cli.requireInstallation();
    const msg = messages(on), items = new Map(), fileRequests = new Map();
    let sid, tid, run, interruptedTurn;
    const rpc = await connect(i, profile, cwd, incoming, ctx.signal);
    function interrupt() {
      if (!tid || tid === interruptedTurn) return;
      interruptedTurn = tid;
      return rpc.request('turn/interrupt', { threadId: sid, turnId: tid });
    }
    function decision(m, p, replace = false) {
      if (m.method === 'item/permissions/requestApproval') return rpc.send({ id: m.id, result: { permissions: {}, scope: 'turn' } });
      const command = m.method === 'item/commandExecution/requestApproval';
      if (!command && m.method !== 'item/fileChange/requestApproval') return run.apr.unsupported(m.id);
      const item = items.get(p.itemId);
      const available = Array.isArray(p.availableDecisions) ? p.availableDecisions : ['accept', 'decline', 'cancel'];
      const allow = available.includes('accept') ? { decision: 'accept' } : null;
      const deny = available.includes('decline') ? { decision: 'decline' } : available.includes('cancel') ? { decision: 'cancel' } : null;
      const detail = command ? { ...p, command: p.command ?? item?.command, cwd: p.cwd ?? item?.cwd } : { ...p, changes: item?.changes };
      const complete = command ? (p.networkApprovalContext ? !!(p.networkApprovalContext.host && p.networkApprovalContext.protocol) :
        typeof detail.command === 'string' && !!detail.command && typeof detail.cwd === 'string' && !!detail.cwd) :
        item?.type === 'fileChange' && Array.isArray(item.changes) && item.changes.length > 0 &&
          item.changes.every((c) => typeof c?.path === 'string' && typeof c.diff === 'string' && !!c.kind);
      run.apr.ask(m, { label: command ? 'Executar comando ou acessar a rede' : 'Alterar arquivos', detail, complete, allow, deny, replace });
      if (!command && run.apr.has(m.id)) fileRequests.set(m.id, m);
    }
    function incoming(m) {
      const p = m.params || {};
      if (!run?.active || p.threadId !== sid || (p.turnId && tid && p.turnId !== tid)) {
        if (m.id != null) rpc.send({ id: m.id, error: { code: -32601, message: 'Unsupported request' } });
        return;
      }
      if (m.method === 'turn/started' && !tid) {
        if (!nativeId(p.turn?.id)) throw erro('provider_protocol', 'O Codex não confirmou o código da resposta.', 502);
        tid = p.turn.id;
        on.native(sid);
        if (run.cancelled) Promise.resolve(interrupt()).catch(() => {});
      }
      if (m.id != null) {
        if (!tid || p.turnId !== tid || run.cancelled) return run.apr.unsupported(m.id);
        return decision(m, p);
      }
      if (m.method === 'serverRequest/resolved') {
        fileRequests.delete(p.requestId);
        return run.apr.gone(p.requestId);
      }
      if (m.method === 'turn/completed' && p.turn?.id && (!tid || p.turn.id === tid)) {
        const st = p.turn.status;
        return run.finish(st === 'completed' ? { status: 'completed' } :
          st === 'interrupted' ? { status: run.cancelled ? 'cancelled' : 'interrupted' } :
          { status: 'failed', error: erro('provider_error', 'O Codex não conseguiu concluir a resposta.', 502) });
      }
      if (!tid || p.turnId !== tid) return;
      if (m.method === 'item/agentMessage/delta' && nativeId(p.itemId)) msg.delta(p.itemId, p.delta);
      if (m.method === 'item/fileChange/patchUpdated' && nativeId(p.itemId)) {
        const anterior = items.get(p.itemId);
        if (anterior && anterior.type !== 'fileChange') return;
        items.set(p.itemId, { id: p.itemId, type: 'fileChange', changes: p.changes });
        for (const [id, pedido] of fileRequests) {
          if (!run.apr.has(id)) fileRequests.delete(id);
          else if (pedido.params.itemId === p.itemId) decision(pedido, pedido.params, true);
        }
        return;
      }
      const item = p.item;
      if (!nativeId(item?.id)) return;
      if (m.method === 'item/started' && ['commandExecution', 'fileChange'].includes(item.type)) {
        items.set(item.id, item);
        msg.tool(item.id, item.type === 'fileChange' ? 'Alterar arquivos' : 'Executar comando', false);
      } else if (m.method === 'item/completed') {
        if (item.type === 'agentMessage') msg.final(item.id, item.text);
        else if (items.delete(item.id)) msg.tool(item.id, item.type === 'fileChange' ? 'Alterar arquivos' : 'Executar comando', true);
      }
    }
    try {
      const a = await account(rpc);
      if (a.status !== 'ready') throw erro('login_required', 'Entre na sua conta no Codex e tente de novo.', 503);
      if (a.conta !== (ctx.conta || '')) throw erro('account_changed', 'A conta do Codex mudou durante a abertura. Tente de novo.', 409);
      let catalog;
      try { catalog = await models(rpc, true); }
      catch (e) { if (ctx.modelId || ctx.effort || ctx.speed === 'fast') throw e; }
      if (ctx.modelId || ctx.effort) conferir(ctx.modelId ? ctx : { ...ctx, speed: null }, catalog);
      const mode = modes.find((m) => m.id === ctx.modeId);
      conferir(ctx);
      // As pastas adicionais entram só no turno. O Codex guarda as da sessão e as soma em toda retomada: depois de tirar uma pasta
      // (ou de voltar para a 3.1, ou pelo celular) a conversa abriria com escrita a mais e seria recusada para sempre.
      const options = mode ? { sandbox: mode.id, approvalPolicy: mode.approvalPolicy,
        ...(mode.id === 'workspace-write' ? { config: workspaceConfig } : {}) } : {};
      if (ctx.resume) {
        const { thread } = await rpc.request('thread/read', { threadId: nativeSessionId, includeTurns: false });
        if (thread?.id !== nativeSessionId || !mesmaPasta(thread.cwd, cwd)) throw erro('cwd_changed', 'A pasta nativa da sessão do Codex mudou.');
        if (thread.status?.type === 'active') throw erro('native_session_busy', 'A sessão do Codex já está aberta.');
      }
      const r = await rpc.request(ctx.resume ? 'thread/resume' : 'thread/start', { cwd, ...options, approvalsReviewer: 'user',
        ...(ctx.resume ? { threadId: nativeSessionId, excludeTurns: true } : {}) }, prazos.abertura || 90000);
      sid = r?.thread?.id;
      if (!nativeId(sid) || (ctx.resume && sid !== nativeSessionId) || !mesmaPasta(r.thread.cwd, cwd)) throw erro('provider_protocol', 'O Codex devolveu uma sessão incompatível.', 502);
      const sandbox = r.sandbox ?? r.sandboxPolicy;
      const effective = sandbox?.type;
      const doUsuario = mode?.id === 'workspace-write' ? ctx.extraDirs || [] : [];
      const extraDirs = effective === 'workspaceWrite' ? [...doUsuario, ...(ctx.revisionDir ? [ctx.revisionDir] : [])] : [];
      if (r.approvalsReviewer !== 'user') throw erro('permission_unsupported', 'O Codex não confirmou que só você decide os pedidos de permissão.');
      if (mode && (r.approvalPolicy !== mode.approvalPolicy || !confereSandbox(sandbox, mode))) {
        const windows = WIN && mode.id === 'workspace-write' && effective === 'readOnly';
        throw erro('permission_unsupported', windows ?
          'O Codex abriu somente para leitura. Para editar na pasta, configure a proteção do Codex para Windows na própria ferramenta ou escolha Somente leitura no MyLoot.' :
          'O Codex abriu com permissões diferentes das escolhidas. Confira as opções da ferramenta e tente de novo.');
      }
      const model = ctx.modelId || r.model;
      const choice = model ? catalog?.models.find((m) => m.id === model) : catalog?.inherited;
      const effort = ctx.effort ?? (choice?.efforts.includes('medium') ? 'medium' : null);
      if (ctx.speed === 'fast' && !choice?.fastTier) throw erro('speed_unavailable', 'Este modelo do Codex não oferece velocidade rápida.');
      // A versão 0.172 confirma serviceTierForTurn. Clientes anteriores usam o campo da sessão.
      const [major, minor] = i.version.split('.').map(Number);
      const speedField = major > 0 || minor >= 172 ? 'serviceTierForTurn' : 'serviceTier';
      const speed = ctx.speed === 'fast' ? choice.fastTier : 'default';
      on.validateNative?.(sid);
      if (effective) {
        const known = modes.find((m) => m.approvalPolicy === r.approvalPolicy && confereSandbox(sandbox, m));
        const sandboxLabels = { readOnly: 'Somente leitura', workspaceWrite: 'Edição na pasta', dangerFullAccess: 'Acesso total', externalSandbox: 'Sandbox externo' };
        const approvalLabels = { never: 'sem pedidos', 'on-request': 'pede se precisar', 'untrusted': 'pergunta para ações não confiáveis', 'on-failure': 'pede depois de uma recusa' };
        on.mode(known?.label || [sandboxLabels[effective] || linha(effective, 80), approvalLabels[r.approvalPolicy] || 'política definida no Codex'].join(' · '), known?.id);
      }
      run = turn(rpc, ctx, { interrupt, grace: prazos.graca, async prompt(text) {
        const input = [{ type: 'text', text, text_elements: [] }];
        for (const a of ctx.attachments || []) if (a.meta.type.startsWith('image/')) input.push({ type: 'localImage', path: a.path });
        const response = await rpc.request('turn/start', { threadId: sid, input,
          ...(ctx.modelId ? { model: ctx.modelId } : {}), ...(effort ? { effort } : {}),
          ...(extraDirs.length ? { sandboxPolicy: { ...sandbox, writableRoots: [...new Set([...(sandbox.writableRoots || []), ...extraDirs])] } } : {}),
          ...(ctx.speed !== undefined ? { [speedField]: speed } : {}) }, prazos.abertura || 90000);
        if (!run.active) return;
        if (!nativeId(response?.turn?.id) || (tid && tid !== response.turn.id)) throw erro('provider_protocol', 'O Codex devolveu uma resposta incompatível.', 502);
        if (run.cancelled && !tid) tid = response.turn.id;
        if (run.cancelled) await interrupt();
      } });
      rpc.keep();
      return run.handle;
    } catch (e) { await closeRpc(rpc); throw e; }
  }
  return { id, label, modes, capabilities: { nativeHistory: 'listed', approvals: true, models: true, modes: true, accounts: 'profiles', nativeDefault: 'manual' },
    profileHome: home, prepararPerfil, nativeId, probe, sondarPasta, conferirConta: (profile) => probe(true, profile), catalogo, conferir, listarNativas, validImport, nativeHistory, open,
    nativeDefaultInstruction: 'No perfil escolhido, ajuste sandbox_mode e approval_policy na configuração do Codex. Isso vale também fora do MyLoot.',
    fechar: cli.fechar, matarJa: cli.matarJa };
};
