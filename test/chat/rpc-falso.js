'use strict';
const fs = require('node:fs'), path = require('node:path'), readline = require('node:readline');
const { randomUUID } = require('node:crypto');
const [agent, dir, ...args] = process.argv.slice(2), acp = agent === 'agy';
if (args.includes('--version')) { console.log(acp ? '1.5.18' : 'codex-cli 0.172.0'); process.exit(0); }
const ler = (f, padrao) => { try { return JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')); } catch (_) { return padrao; } };
const estado = () => ler('rpc-estado.json', {});
const salva = (sid, cwd, started = true) => fs.writeFileSync(path.join(dir, sid + '.json'), JSON.stringify({ sid, cwd, started }));
const sessoes = () => fs.readdirSync(dir).filter((f) => /^ag-|^cd-/.test(f)).map((f) => ler(f, null)).filter(Boolean);
const log = (d) => fs.appendFileSync(path.join(dir, 'rpc-log.ndjson'), JSON.stringify({ agent, pid: process.pid, ...d }) + '\n');
const out = (x) => process.stdout.write(JSON.stringify(acp ? { jsonrpc: '2.0', ...x } : x) + '\n');
const reply = (id, result) => out({ id, result });
const error = (id, code) => out({ id, error: { code, message: 'fixture' } });
const notify = (method, params) => out({ method, params });
let sid, tid, prompt, pending, timer, cwd, current = { model: 'gemini-flash', effort: 'low', mode: 'default' };
const forTurn = (other) => ({ threadId: sid, turnId: tid, ...other });
const update = (data) => notify('session/update', { sessionId: sid, update: data });
const options = () => Object.entries({ model: ['gemini-flash', 'gemini-pro'], effort: current.model === 'gemini-pro' ? ['low', 'medium', 'high'] : ['low', 'medium'], mode: ['default', 'accept-edits', 'auto', 'plan'] }).map(([category, list]) => ({
  id: category, type: 'select', category, currentValue: current[category], options: list.map((value) => ({ value, name: value })),
}));
function complete(stopped = false) {
  clearTimeout(timer);
  log({ event: 'end', sid, stopped });
  if (acp) reply(prompt.id, { stopReason: stopped ? 'cancelled' : 'end_turn' });
  else notify('turn/completed', { threadId: sid, turn: { id: tid, status: stopped ? 'interrupted' : 'completed' } });
}
function respond(text) {
  if (acp) {
    update({ sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: 'Resposta ' } });
    update({ sessionUpdate: 'agent_message_chunk', content: { type: 'text', text } });
  } else {
    notify('item/agentMessage/delta', forTurn({ itemId: 'item-response', delta: 'Resposta ' }));
    notify('item/agentMessage/delta', forTurn({ itemId: 'item-response', delta: text }));
    notify('item/completed', forTurn({ item: { id: 'item-response', type: 'agentMessage', text: 'Resposta ' + text } }));
  }
  complete();
}
function start(m, text) {
  prompt = m;
  log({ event: 'start', sid, text, model: m.params.model || current.model, effort: m.params.effort || current.effort, home: process.env.CODEX_HOME || '',
    input: m.params.input, sandboxPolicy: m.params.sandboxPolicy, serviceTierForTurn: m.params.serviceTierForTurn, serviceTier: m.params.serviceTier });
  if (text === 'modo muda') { update({ sessionUpdate: 'current_mode_update', currentModeId: 'auto' }); return; }
  if (text === 'neto de filho encerrado') {
    const script = `const cp = require('node:child_process');
const neto = cp.spawn(process.execPath, ['-e', 'setTimeout(() => {}, 20000)'], { stdio: 'ignore', detached: true, windowsHide: true });
neto.unref();
process.stdout.write(String(neto.pid));
setTimeout(() => {}, 3500);`;
    const meio = require('node:child_process').spawn(process.execPath, ['-e', script], { windowsHide: true });
    meio.stdout.once('data', (pid) => log({ event: 'bisneto', pid: Number(pid), pai: meio.pid }));
    meio.once('exit', () => respond(text));
    return;
  }
  if (text.startsWith('órfão')) { // igual ao do claude-falso
    const solto = "const n = require('child_process').spawn(process.execPath, ['-e', 'setTimeout(() => {}, 60000)'], { stdio: 'ignore', detached: true, windowsHide: true }); n.unref(); console.log(n.pid)";
    log({ event: 'neto', pid: Number(require('node:child_process').spawnSync(process.execPath, ['-e', solto], { windowsHide: true }).stdout) });
    return text.includes('espera') ? undefined : respond(text);
  }
  if (text === 'neto' || text === 'neto solto') {
    const stdio = text === 'neto' ? ['ignore', 'inherit', 'ignore'] : 'ignore';
    const g = require('node:child_process').spawn(process.execPath, ['-e', 'setTimeout(() => {}, 15000)'], { stdio, windowsHide: true, detached: process.platform === 'win32' && text === 'neto' });
    g.unref(); log({ event: 'neto', pid: g.pid }); return respond(text);
  }
  if (text.startsWith('espera')) {
    if (text === 'espera o sinal') timer = setInterval(() => fs.existsSync(path.join(dir, 'segue')) && respond(text), 50);
    return;
  }
  if (text === 'patch antes' || text === 'patch pendente') {
    const changes = (diff) => [{ path: 'a.txt', kind: { type: 'update' }, diff }];
    const atualizar = () => notify('item/fileChange/patchUpdated', forTurn({ itemId: 'f1', changes: changes('+NOVA') }));
    notify('item/started', forTurn({ item: { id: 'f1', type: 'fileChange', changes: changes('+ANTIGA') } }));
    if (text === 'patch antes') atualizar();
    pending = 91;
    out({ id: pending, method: 'item/fileChange/requestApproval', params: forTurn({ itemId: 'f1' }) });
    if (text === 'patch pendente') atualizar();
    return;
  }
  if (!text.startsWith('aprovação')) return respond(text);
  const long = text.includes('longa'), noDetails = text.includes('sem detalhes');
  const operation = long ? 'x'.repeat(125000) : 'echo "α & β"';
  pending = 91;
  if (acp) {
    const edit = text.includes('edição');
    const toolCall = { toolCallId: 'ferramenta-1', title: 'Rodar teste', kind: edit ? 'edit' : 'execute',
      ...(edit ? { rawInput: { path: 'a.txt' } } : noDetails ? {} : { rawInput: { command: operation } }) };
    if (edit) update({ sessionUpdate: 'tool_call', ...toolCall });
    out({ id: pending, method: 'session/request_permission', params: { sessionId: sid, toolCall,
      options: [{ kind: 'allow_once', optionId: 'one' }, { kind: 'reject_once', optionId: 'no' }, { kind: 'allow_always', optionId: 'always' }] } });
    if (edit && !noDetails) update({ sessionUpdate: 'tool_call_update', toolCallId: toolCall.toolCallId,
      content: [{ type: 'diff', path: 'a.txt', oldText: '', newText: 'CONTEÚDO NOVO\u3164\u115f\u034f\uffa0' }] });
    return;
  }
  const params = forTurn({ itemId: 'cmd', cwd: process.cwd(), availableDecisions: ['accept', 'decline', 'acceptForSession'], ...(noDetails ? {} : { command: operation }) });
  out({ id: pending, method: 'item/commandExecution/requestApproval', params });
}
readline.createInterface({ input: process.stdin }).on('line', (line) => {
  const m = JSON.parse(line), p = m.params || {};
  if (!m.method) {
    if (m.id === pending) {
      log({ event: 'decision', result: m.result || m.error });
      if (!acp) setTimeout(() => notify('serverRequest/resolved', { threadId: sid, requestId: m.id }), 50);
      if (!prompt.params.input?.[0].text.includes('cancelar') && !prompt.params.prompt?.[0].text.includes('cancelar')) timer = setTimeout(() => respond('decisão registrada'), 100);
    }
    return;
  }
  if (m.method === 'initialize') {
    if (acp) {
      if (m.jsonrpc !== '2.0' || Object.keys(p.clientCapabilities).length) return error(m.id, -32602);
      const legacy = estado().legacy;
      return reply(m.id, { protocolVersion: 1, agentCapabilities: { loadSession: !!legacy, sessionCapabilities: { list: {}, close: {}, ...(!legacy ? { resume: {} } : {}) } } });
    }
    if ('jsonrpc' in m) return error(m.id, -32602);
    return reply(m.id, { userAgent: 'fixture' });
  }
  if (m.method === 'initialized') return;
  if (m.method === 'account/read') {
    const contas = estado().contas, daPasta = contas && contas[require('node:path').basename(process.env.CODEX_HOME || '.codex')];
    log({ event: 'conta', home: process.env.CODEX_HOME || '' });
    if (daPasta) return reply(m.id, { account: daPasta === 'fora' ? null : { type: 'chatgpt', email: daPasta }, requiresOpenaiAuth: true });
    const isolated = process.env.CODEX_HOME?.includes('codex-perfis');
    const value = isolated ? 'perfil@exemplo.invalid' : estado().email || 'padrao@exemplo.invalid';
    return reply(m.id, { account: estado().loggedOut && !isolated ? null : { type: 'chatgpt', email: value, ...(estado().userId ? { userId: estado().userId } : {}), ...(estado().workspaceName ? { workspaceName: estado().workspaceName } : {}) }, requiresOpenaiAuth: true });
  }
  if (m.method === 'model/list') {
    const models = (p.cursor ? ['gpt-6-luna'] : ['gpt-6.2-sol', 'gpt-6.2-astra']).map((id) => ({
      model: id, displayName: id, isDefault: id === 'gpt-6.2-sol', defaultReasoningEffort: 'low', supportedReasoningEfforts: [{ reasoningEffort: 'low' }, { reasoningEffort: 'medium' }],
      ...(estado().catalogo32 && id === 'gpt-6.2-sol' ? { supportedReasoningEfforts: ['low', 'medium', 'high', 'xhigh', 'max', 'ultra'].map((reasoningEffort) => ({ reasoningEffort })),
        serviceTiers: [{ id: 'priority', name: 'Fast' }], additionalSpeedTiers: ['fast'] } : {}),
      ...(estado().catalogo32 && id === 'gpt-6-luna' ? { supportedReasoningEfforts: [{ reasoningEffort: 'low' }, { reasoningEffort: 'high' }], defaultReasoningEffort: 'high' } : {}),
    }));
    return reply(m.id, { data: models, nextCursor: p.cursor ? null : 'segunda' });
  }
  if (m.method === 'thread/list' || m.method === 'session/list') {
    if (acp && estado().acpError) return error(m.id, estado().acpError);
    const list = sessoes().filter((s) => s.started !== false && s.cwd === p.cwd && s.sid.startsWith(acp ? 'ag-' : 'cd-'));
    const page = p.cursor ? list.slice(1) : list.slice(0, 1);
    return reply(m.id, { [acp ? 'sessions' : 'data']: page.map((s) => ({ id: s.sid, sessionId: s.sid, cwd: s.cwd, status: { type: 'idle' }, title: s.sid })), nextCursor: !p.cursor && list.length > 1 ? 'mais' : null });
  }
  if (m.method === 'thread/read') {
    const thread = sessoes().find((s) => s.sid === p.threadId);
    return thread ? reply(m.id, { thread: { id: thread.sid, cwd: thread.cwd, status: { type: 'idle' } } }) : error(m.id, -32602);
  }
  if (m.method === 'thread/turns/list') {
    const one = (type, more) => ({ type, id: 'history-' + type, ...more });
    const items = p.cursor ? [one('agentMessage', { text: 'Resposta antiga' })] : [
      one('userMessage', { content: [{ type: 'text', text: 'Pedido anterior' }] }),
      one('commandExecution', { output: 'SAÍDA PRIVADA' }),
      one('agentMessage', { text: 'Resposta anterior' }),
    ];
    return reply(m.id, { data: [{ items }], nextCursor: p.cursor ? null : 'histórico' });
  }
  if (['thread/start', 'thread/resume', 'session/new', 'session/resume', 'session/load'].includes(m.method)) {
    const resume = ['thread/resume', 'session/resume', 'session/load'].includes(m.method);
    sid = p.threadId || p.sessionId || estado().sidFixo || (acp ? 'ag-' : 'cd-') + randomUUID();
    cwd = p.cwd;
    if (resume && !sessoes().some((s) => s.sid === sid && s.cwd === cwd)) return error(m.id, -32602);
    log({ event: m.method, sid, cwd, reviewer: p.approvalsReviewer, config: p.config });
    if (m.method === 'session/load') update({ sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: 'REPLAY NÃO É DELTA' } });
    if (acp) {
      if (!resume) salva(sid, cwd, false);
      return reply(m.id, { sessionId: sid, configOptions: options() });
    }
    const cfg = estado();
    // como no Codex 0.172: as pastas de escrita da abertura ficam na sessão e são somadas em toda retomada
    const raizes = [...new Set([...(resume ? ler('raizes-' + sid + '.json', []) : []), ...(p.config?.['sandbox_workspace_write.writable_roots'] || [])])];
    fs.writeFileSync(path.join(dir, 'raizes-' + sid + '.json'), JSON.stringify(raizes));
    const work = { type: 'workspaceWrite', writableRoots: raizes,
      networkAccess: p.config?.['sandbox_workspace_write.network_access'] ?? false, excludeTmpdirEnvVar: false, excludeSlashTmp: false };
    const read = { type: 'readOnly', networkAccess: false };
    const sandbox = cfg.rebaixa || p.sandbox === 'read-only' ? read : p.sandbox === 'danger-full-access' ? { type: 'dangerFullAccess' } : work;
    const opened = { thread: { id: sid, cwd }, sandbox: { ...sandbox, ...cfg.sandbox }, approvalPolicy: p.approvalPolicy || cfg.defaultPolicy || 'on-request',
      approvalsReviewer: cfg.reviewerRetornado || p.approvalsReviewer || cfg.reviewer || 'user' };
    if (estado().openDelay) return setTimeout(() => reply(m.id, opened), estado().openDelay);
    return reply(m.id, opened);
  }
  if (m.method === 'session/set_config_option') {
    current[p.configId] = p.value;
    log({ event: m.method, config: p.configId, value: p.value });
    return reply(m.id, { configOptions: options() });
  }
  if (m.method === 'turn/start') {
    if (estado().recusaTurno) return error(m.id, -32602);
    salva(sid, cwd);
    tid = 'turn-' + randomUUID();
    notify('turn/started', { threadId: sid, turn: { id: tid } });
    start(m, p.input[0].text);
    return reply(m.id, { turn: { id: tid, status: 'inProgress' } });
  }
  if (m.method === 'session/prompt') {
    if (estado().recusaTurno) return error(m.id, -32602);
    salva(sid, cwd);
    return start(m, p.prompt[0].text);
  }
  if (m.method === 'turn/interrupt' || m.method === 'session/cancel') {
    if (!acp) reply(m.id, {});
    return complete(true);
  }
  if (m.method === 'session/close') return reply(m.id, {});
  return error(m.id, -32601);
});
