'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const proc = require('../process');
const abrirRpc = require('../rpc');
const { linha, pastaReal, chaveCaminho, esforcoPadrao } = require('../util');
const { erro, installation, closeRpc, turn, messages, pages, nativeId, optionId } = require('./rpc-common');

const id = 'antigravity', label = 'Antigravity';
const categories = { model: 'model', mode: 'mode', thought_level: 'effort', effort: 'effort', reasoning_effort: 'effort' };
const crossSecrets = /^(ANTHROPIC_|CLAUDE_CODE_OAUTH_TOKEN$|OPENAI_|CODEX_)/i;
const amplo = (value) => !/^(default|manual|plan|read.only)$/i.test(value);
const padrao = { efforts: [], defaultEffort: null, speeds: ['default'], ultracode: false };
const unavailable = { models: [], modes: [], defaultModeId: null, inherited: padrao, status: 'sessionRequired', nativeDefaultWritable: false };
const cap = (init, name) => !!init.agentCapabilities?.sessionCapabilities?.[name];
const mesmaPasta = (x, cwd) => {
  try { return chaveCaminho(pastaReal(x)) === chaveCaminho(cwd); } catch (_) { return false; }
};
const configValues = (list) => list.flatMap((v) => Array.isArray(v?.options) ? v.options : [v]).filter((v) => optionId(v?.value));

function config(result) {
  const fields = new Map();
  for (const o of result?.configOptions || []) {
    const category = categories[o?.category] || categories[o?.id];
    if (category && o.type === 'select' && optionId(o.id) && Array.isArray(o.options)) {
      fields.set(category, { ...o, options: configValues(o.options) });
    }
  }
  return fields;
}
function options(fields) {
  const all = (type) => fields.get(type)?.options || [];
  const efforts = all('effort').map((e) => e.value);
  const inherited = { ...padrao, efforts, defaultEffort: esforcoPadrao(efforts, fields.get('effort')?.currentValue) };
  const defaultModeId = all('mode').find((m) => m.value === 'default' || m.value === 'manual')?.value ?? null;
  // O ACP só descreve os níveis do modelo ativo; o campo muda após selecionar outro modelo.
  const ativo = fields.get('model')?.currentValue;
  return { models: all('model').map((m) => ({ id: m.value, label: linha(m.name || m.value, 100), ...(m.value === ativo ? inherited : padrao), recommended: false })),
    modes: all('mode').map((m) => ({ id: m.value, label: linha(m.name || m.value, 100), wide: amplo(m.value) })),
    defaultModeId, inherited, source: 'configOptions', status: 'ready', nativeDefaultWritable: false };
}
function conferir({ modelId, effort, modeId }, choices) {
  if (modeId && (!optionId(modeId) || (choices && !choices.modes.some((m) => m.id === modeId)))) throw erro('permission_unsupported', 'Esta sessão do Antigravity não oferece esse modo.');
  if (modelId && (!optionId(modelId) || (choices && !choices.models.some((m) => m.id === modelId)))) throw erro('model_unavailable', 'Esta sessão do Antigravity não oferece esse modelo.');
  if (effort && (!optionId(effort) || (choices && !choices.inherited.efforts.includes(effort)))) throw erro('effort_unavailable', 'Esta sessão do Antigravity não oferece esse esforço.');
}

module.exports = function createAntigravity(opts) {
  const { pathCompleto, neutra, useT3, prazos = {} } = opts;
  const filename = process.platform === 'win32' ? 'agy.exe' : 'agy';
  function verified(base, relative, installationKey) {
    const file = path.join(base, relative);
    try {
      const real = fs.realpathSync.native(file);
      if (chaveCaminho(real) !== chaveCaminho(file) || !fs.statSync(real).isFile()) return null;
      fs.accessSync(real, fs.constants.X_OK);
      return { file: real, pre: [], installationKey };
    } catch (_) { return null; }
  }
  function t3Candidates() {
    if (opts.candidatos) return [];
    const base = path.join(os.homedir(), '.t3', 'tools', 'antigravity-acp', process.platform + '-' + process.arch, 'versions');
    let dirs;
    try { dirs = fs.readdirSync(base, { withFileTypes: true }); } catch (_) { return []; }
    return dirs.filter((d) => d.isDirectory() && /^[\w.-]+$/.test(d.name))
      .map((d) => verified(base, path.join(d.name, filename), base))
      .filter(Boolean).sort((a, b) => {
        try { return fs.statSync(b.file).mtimeMs - fs.statSync(a.file).mtimeMs; } catch (_) { return 0; }
      }).slice(0, 5);
  }
  function candidates() {
    if (opts.candidatos) return opts.candidatos('agy');
    const nativeRoots = [path.join(os.homedir(), '.local', 'bin')];
    if (process.platform === 'win32' && process.env.LOCALAPPDATA) nativeRoots.push(path.join(process.env.LOCALAPPDATA, 'Programs', 'Antigravity CLI'));
    const L = [...proc.candidatos('agy', '@google/antigravity', pathCompleto()), ...nativeRoots.map((d) => verified(d, filename)).filter(Boolean)];
    return useT3?.() ? L.concat(t3Candidates()) : L;
  }
  const env = () => {
    const e = proc.ambiente(pathCompleto());
    for (const k of Object.keys(e)) if (crossSecrets.test(k)) delete e[k];
    return e;
  };
  const cli = installation({ ...opts, candidatos: candidates, env, nome: 'agy', pacote: '@google/antigravity', versionPattern: /^(?:(?:agy|antigravity(?: cli)?)(?: version:?)?\s+|v)?(\d+\.\d+\.\d+[\w.+-]*)\s*$/im });
  async function connect(i, cwd, onMessage, signal) {
    const rpc = abrirRpc(i.exe, ['acp', '--stdio'], { cwd, env: env(), dono: cli.dono, prazo: prazos.handshake, signal, jsonrpc: true,
      onMessage: onMessage || ((m) => { if (m.id != null) rpc.send({ id: m.id, error: { code: -32601, message: 'Unsupported request' } }); }) });
    try {
      const init = await rpc.request('initialize', { protocolVersion: 1, clientCapabilities: {}, clientInfo: { name: 'myloot', version: '1.0.0' } });
      if (init?.protocolVersion !== 1) throw erro('provider_protocol', 'A versão ACP do Antigravity é incompatível.', 502);
      return { rpc, init };
    } catch (e) { await closeRpc(rpc); throw e; }
  }
  let cache;
  async function probe(refresh) {
    const i = await cli.discover(refresh);
    if (!i.exe) return i;
    if (!refresh && cache?.installationId === i.installationId && Date.now() - cache.at < 45000) return cache;
    let status = 'unknown', rpc, init;
    try {
      ({ rpc, init } = await connect(i, neutra()));
      if (cap(init, 'list')) {
        const list = await rpc.request('session/list', { cwd: neutra() });
        if (!Array.isArray(list?.sessions)) throw erro('provider_protocol', 'O Antigravity devolveu uma lista de sessões incompatível.', 502);
        if (list.sessions.length) status = 'ready';
      }
    } catch (e) { status = e.code === 'login_required' ? 'login_required' : 'broken'; }
    finally { if (rpc) await closeRpc(rpc); }
    cache = { ...i, status, conta: '', at: Date.now() };
    return cache;
  }
  async function listarNativas(cwd, _profile) {
    const i = await cli.requireInstallation();
    const { rpc, init } = await connect(i, neutra());
    try {
      if (!cap(init, 'list')) return { items: [], complete: false };
      const r = await pages(rpc.request, 'session/list', { cwd }, 'sessions');
      return { ...r, items: r.items.filter((s) => nativeId(s?.sessionId) && mesmaPasta(s.cwd, cwd)).map((s) =>
        ({ id: s.sessionId, name: linha(s.title || label, 120), status: '', active: false })) };
    } finally { await closeRpc(rpc); }
  }
  async function validImport(cwd, profile, sid) {
    const list = await listarNativas(cwd, profile);
    if (!list.items.some((s) => s.id === sid)) throw erro('native_session_missing', 'O Antigravity não confirmou uma sessão com esse código nesta pasta.');
    return '';
  }

  async function open(ctx) {
    const { cwd, on, nativeSessionId } = ctx;
    if (ctx.extraDirs?.length) throw erro('extra_dirs_unsupported', 'O Antigravity não oferece acesso a pastas adicionais.');
    const i = await cli.requireInstallation();
    const msg = messages(on);
    let sid, run, responseText = '', responseOverflow = false, started = false, expectedMode;
    const knownTools = new Map(), permissionRequests = new Map();
    const { rpc, init } = await connect(i, cwd, incoming, ctx.signal);
    function markStarted() {
      if (!started) { on.native(sid); started = true; }
    }
    function rejectMode() {
      rpc.send({ method: 'session/cancel', params: { sessionId: sid } });
      run.finish({ status: 'failed', error: erro('permission_unsupported', 'O Antigravity mudou as permissões durante a resposta. A resposta foi interrompida.') });
    }
    function review(m, tool) {
      const select = (kind) => {
        const list = Array.isArray(m.params.options) ? m.params.options : [];
        const id = list.find((o) => o?.kind === kind && optionId(o.optionId))?.optionId;
        return id && { outcome: { outcome: 'selected', optionId: id } };
      };
      const { rawInput, content, kind, locations } = tool || {};
      const diffs = Array.isArray(content) ? content.filter((part) => part?.type === 'diff') : [];
      const edit = ['edit', 'delete', 'move'].includes(kind) || diffs.length > 0;
      const destinos = new Set(diffs.filter((diff) => typeof diff.path === 'string' && diff.path).map((diff) => chaveCaminho(path.resolve(cwd, diff.path))));
      const complete = edit
        ? diffs.length > 0 && diffs.every((diff) => typeof diff.path === 'string' && !!diff.path &&
          (diff.oldText === null || typeof diff.oldText === 'string') && typeof diff.newText === 'string') &&
          (locations === undefined || (Array.isArray(locations) && locations.every((loc) => typeof loc?.path === 'string' && destinos.has(chaveCaminho(path.resolve(cwd, loc.path))))))
        : rawInput && typeof rawInput === 'object' && Object.keys(rawInput).length > 0;
      return run.apr.ask(m, { label: linha(tool?.title, 80) || 'Executar ferramenta',
        detail: { kind, locations, rawInput, content }, complete, replace: true,
        allow: select('allow_once'), deny: select('reject_once') || { outcome: { outcome: 'cancelled' } } });
    }
    function incoming(m) {
      const p = m.params || {};
      if (!run?.active || p.sessionId !== sid || run.cancelled) {
        if (m.id != null) rpc.send({ id: m.id, error: { code: -32601, message: 'Unsupported request' } });
        return;
      }
      if (m.id != null) {
        if (m.method !== 'session/request_permission') return run.apr.unsupported(m.id);
        markStarted();
        const tool = p.toolCall;
        const id = tool?.toolCallId;
        const details = { ...knownTools.get(id), ...tool };
        if (nativeId(id)) {
          knownTools.set(id, details);
          permissionRequests.set(id, m);
        }
        return review(m, details);
      }
      const u = p.update;
      if (m.method !== 'session/update' || !u) return;
      if (u.sessionUpdate === 'current_mode_update' && expectedMode && u.currentModeId !== expectedMode) return rejectMode();
      if (u.sessionUpdate === 'config_option_update' && expectedMode) {
        const atual = config(u).get('mode');
        if (atual && atual.currentValue !== expectedMode) return rejectMode();
      }
      if (['agent_message_chunk', 'agent_thought_chunk', 'tool_call', 'tool_call_update', 'user_message_chunk'].includes(u.sessionUpdate)) markStarted();
      if (u.sessionUpdate === 'agent_message_chunk' && u.content?.type === 'text' && typeof u.content.text === 'string') {
        msg.delta('response', u.content.text);
        if (!responseOverflow) {
          responseText += u.content.text;
          if (responseText.length > 128000) { responseText = ''; responseOverflow = true; }
        }
      }
      if (u.sessionUpdate === 'config_option_update') on.options?.(options(config(u)));
      if (u.sessionUpdate === 'tool_call' && nativeId(u.toolCallId)) {
        knownTools.set(u.toolCallId, u);
        msg.tool(u.toolCallId, u.title, false);
      } else if (u.sessionUpdate === 'tool_call_update' && nativeId(u.toolCallId)) {
        const details = { ...knownTools.get(u.toolCallId), ...u };
        knownTools.set(u.toolCallId, details);
        const request = permissionRequests.get(u.toolCallId);
        if (request && run.apr.has(request.id)) review(request, details);
        if (['completed', 'failed'].includes(u.status)) msg.tool(u.toolCallId, details.title, true);
      }
    }
    try {
      const method = !ctx.resume ? 'new' : cap(init, 'resume') ? 'resume' : cap(init, 'load') || init.agentCapabilities?.loadSession ? 'load' : null;
      if (!method) throw erro('native_resume_unsupported', 'Esta versão do Antigravity não permite retomar sessões.');
      if (ctx.resume && cap(init, 'list')) {
        const list = await pages(rpc.request, 'session/list', { cwd }, 'sessions');
        if (!list.items.some((s) => s.sessionId === nativeSessionId && mesmaPasta(s.cwd, cwd))) throw erro('native_session_missing', 'O Antigravity não confirmou essa sessão nesta pasta e no login ativo.');
      }
      const args = { cwd, mcpServers: [], ...(ctx.resume ? { sessionId: nativeSessionId } : {}) };
      const response = await rpc.request('session/' + method, args, prazos.abertura || 90000);
      sid = method === 'new' ? response?.sessionId : response?.sessionId ?? nativeSessionId;
      if (!nativeId(sid) || (ctx.resume && sid !== nativeSessionId)) throw erro('provider_protocol', 'O Antigravity devolveu uma sessão incompatível.', 502);
      let fields = config(response);
      if (!ctx.inspect) {
        // O modelo pode mudar o catálogo de esforço. Leia o retorno após cada seleção.
        for (const [type, pedido] of [['model', ctx.modelId], ['effort', ctx.effort], ['mode', ctx.modeId]]) {
          const f = fields.get(type);
          const value = pedido ?? (type === 'effort' && f?.options.some((o) => o.value === 'medium') ? 'medium' : null);
          if (!value) continue;
          if (!f?.options.some((o) => o.value === value)) {
            const code = { model: 'model_unavailable', effort: 'effort_unavailable', mode: 'permission_unsupported' }[type];
            throw erro(code, 'O Antigravity não oferece essa opção nesta sessão.');
          }
          if (f.currentValue === value) continue;
          fields = config(await rpc.request('session/set_config_option', { sessionId: sid, configId: f.id, value }));
          if (fields.get(type)?.currentValue !== value) throw erro('provider_protocol', 'O Antigravity não confirmou a opção escolhida.', 502);
        }
      }
      on.options?.(options(fields));
      const mode = fields.get('mode');
      expectedMode = ctx.modeId || mode?.currentValue;
      if (ctx.modeId && mode?.currentValue !== ctx.modeId) throw erro('permission_unsupported', 'O Antigravity não confirmou o modo de acesso escolhido.');
      if (!ctx.inspect) on.validateNative?.(sid);
      on.mode?.(mode?.options.find((x) => x.value === mode.currentValue)?.name || mode?.currentValue, mode?.currentValue);
      const closeSession = cap(init, 'close') ? () => rpc.request('session/close', { sessionId: sid }, 1500) : null;
      run = turn(rpc, ctx, { grace: prazos.graca, closeSession, interrupt() { rpc.send({ method: 'session/cancel', params: { sessionId: sid } }); },
        async prompt(text) {
          const response = await rpc.request('session/prompt', { sessionId: sid, prompt: [{ type: 'text', text }] }, prazos.turno || 12 * 3600e3);
          if (!run.active) return;
          const stop = response?.stopReason;
          if (stop === 'end_turn') markStarted();
          if (stop === 'end_turn' && responseText) msg.final('response', responseText);
          run.finish(stop === 'end_turn' ? { status: 'completed' } : stop === 'cancelled' ? { status: 'cancelled' } :
            { status: 'interrupted', reason: 'O Antigravity parou: ' + (linha(stop, 60) || 'motivo indisponível') });
        },
      });
      rpc.keep();
      return run.handle;
    } catch (e) { await closeRpc(rpc); throw e; }
  }
  return { id, label, modes: [], wideMode: amplo, capabilities: { nativeHistory: 'conditional', approvals: true, models: true, modes: true, accounts: 'unverified', nativeDefault: 'manual' },
    nativeId, t3Candidate: () => t3Candidates().length > 0, probe, conferirConta: () => probe(true), catalogo: async () => unavailable, conferir, listarNativas, validImport, open,
    nativeDefaultInstruction: 'Abra agy, digite /config e escolha Agent Mode. Isso vale também fora do MyLoot.',
    fechar: cli.fechar, matarJa: cli.matarJa };
};
