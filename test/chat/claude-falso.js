// Claude Code de mentira para os testes: fala o mesmo protocolo (stream-json), sem rede e sem modelo.
// FALSO_DIR aponta para a pasta de estado: estado.json (login, versão…), sessoes/ e log.ndjson.
'use strict';
const fs = require('fs'), path = require('path'), cp = require('child_process');
const X = process.argv.slice(2), A = X.filter((a) => !a.startsWith('--falso='));
const DIR = (X.find((a) => a.startsWith('--falso=')) || '').slice(8) || process.env.FALSO_DIR;
let cfg = {}; try { cfg = JSON.parse(fs.readFileSync(path.join(DIR, 'estado.json'), 'utf8')); } catch (_) {}
fs.mkdirSync(path.join(DIR, 'sessoes'), { recursive: true });
const log = (o) => fs.appendFileSync(path.join(DIR, 'log.ndjson'), JSON.stringify(o) + '\n');
const fim = (c, o, e) => { if (e) process.stderr.write(e); if (o) fs.writeSync(1, o); process.exit(c); };
if (cfg.quebrado) fim(3, '', 'erro');
// lento: a consulta já leu o estado (a conta) e demora para responder
if (cfg.lento && (A[0] === '--version' || A[0] === 'auth')) { log({ ev: 'consulta', que: A[0], pid: process.pid }); Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, cfg.lento); }
if (A[0] === '--version') fim(0, (cfg.versao || '2.1.332') + ' (Claude Code)\n');
// contas por pasta de perfil: estado.json { pastas: { "<nome da pasta>": { email, logado, semIdentidade, outraPasta } } }
if (A[0] === 'auth' && cfg.pastas) {
  const dir = process.env.CLAUDE_CONFIG_DIR || cfg.padrao, o = cfg.pastas[path.basename(dir)] || {};
  log({ ev: 'auth', dir, t: Date.now() });
  if (cfg.demora) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, cfg.demora);
  log({ ev: 'auth-fim', dir, t: Date.now() });
  fim(0, JSON.stringify({ loggedIn: o.logado !== false, configDirectory: o.outraPasta || dir, ...(o.semIdentidade ? {} : { email: o.email || 'pessoa@exemplo.com', orgId: 'org-1' }) }) + '\n');
}
if (A[0] === 'auth') fim(0, JSON.stringify({ loggedIn: cfg.logado !== false, ...(cfg.semIdentidade ? {} : { email: cfg.email || 'pessoa@exemplo.com', orgId: 'org-1' }) }) + '\n');
if (A[0] === 'agents') fim(0, JSON.stringify(cfg.nativas || []) + '\n');
if (A[0] === '-p') { fs.readFileSync(0); fim(0, JSON.stringify({ is_error: false, result: 'Resposta do Claude falso' })); } // chamada pontual do "Pedir à IA"
const arg = (n) => { const x = A.find((a) => a.startsWith('--' + n + '=')); return x ? x.slice(n.length + 3) : null; };
const ses = arg('session-id'), ret = arg('resume'), id = ses || ret, modo = arg('permission-mode') || 'default';
const arq = id && path.join(DIR, 'sessoes', id);
log({ ev: 'abriu', pid: process.pid, argv: A, cwd: process.cwd(), env: Object.keys(process.env).filter((k) => /^(MYLOOT_|MOCHILA_|CLAUDECODE$)/.test(k)) });
if (ses && fs.existsSync(arq)) fim(1, '', 'Error: Session ID ' + ses + ' is already in use.');
if (ret && !fs.existsSync(arq)) fim(1, '', 'No conversation found with session ID: ' + ret);
const diz = (o) => process.stdout.write(JSON.stringify(o) + '\n');
const M = (value, displayName, extra) => Object.assign({ value, resolvedModel: value, displayName, description: displayName, supportedEffortLevels: ['low', 'medium', 'high', 'max'] }, extra);
const modelos = [M('default', 'Default', { description: 'Opus 5.5 · padrão' }), M('opus', 'Opus 5.5', { resolvedModel: 'claude-opus-5-5' }), M('claude-fable-5-2', 'Fable 5.2'), M('sonnet', 'Sonnet 5.5', { resolvedModel: 'claude-sonnet-5-5' }), M('haiku', 'Haiku 4.5', { supportedEffortLevels: undefined })];
if (cfg.semMedio) modelos[0].supportedEffortLevels = ['low', 'high'];
if (cfg.catalogo32) {
  modelos[0].supportsFastMode = modelos[1].supportsFastMode = true;
  modelos[3].supportedEffortLevels = ['low', 'high'];
  modelos[3].defaultEffort = 'high';
  modelos[4].supportsUltracode = false;
}
const tecla = (n) => new Promise((ok) => setTimeout(ok, n));
const espera = new Map(); let seq = 0, parar = null;
const pedir = (tool_name, input, tool_use_id) => new Promise((ok) => { const r = 'req-' + ++seq; espera.set(r, ok); diz({ type: 'control_request', request_id: r, request: { subtype: 'can_use_tool', tool_name, input, tool_use_id } }); });
const texto = async (t, pausa = t.length > 5000 ? 0 : 5) => {
  const mid = 'msg_' + ++seq;
  diz({ type: 'stream_event', event: { type: 'message_start', message: { id: mid } } });
  for (const p of t.match(/[\s\S]{1,12}/gu) || []) { diz({ type: 'stream_event', event: { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: p } } }); if (pausa) await tecla(pausa); }
  diz({ type: 'assistant', message: { id: mid, content: [{ type: 'text', text: t }] } });
};
const usa = (id, name, input) => diz({ type: 'assistant', message: { id: 'msg_' + ++seq, content: [{ type: 'tool_use', id, name, input }] } });
const usou = (id, is_error) => diz({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: id, is_error }] } });
const pronto = (extra) => diz(Object.assign({ type: 'result', subtype: 'success', is_error: false, result: '' }, extra));
async function turno(t) {
  fs.writeFileSync(arq, 'x');
  diz({ type: 'system', subtype: 'init', session_id: cfg.outraSessao ? '00000000-0000-4000-8000-000000000000' : id, permissionMode: cfg.modoReal || modo });
  if (t.startsWith('plano fundo')) {
    await pedir('ExitPlanMode', { plan: '# Plano' }, 'tp');
    diz({ type: 'system', subtype: 'task_started', task_id: 't1' });
    await texto('Comecei.');
    pronto();
    await tecla(250);
    diz({ type: 'system', subtype: 'task_notification', task_id: 't1' });
    diz({ type: 'system', subtype: 'init', session_id: id, permissionMode: t.endsWith('total') ? 'bypassPermissions' : 'default' });
    await texto('RESULTADO FINAL');
    return pronto();
  }
  if (/^eco /.test(t)) { await texto(t.slice(4)); return pronto(); }
  if (/^ferramenta/.test(t)) {
    const g = t.match(/^ferramenta grande (\d+)/);
    const input = { command: g ? 'echo ' + 'x'.repeat(Number(g[1])) + ' FIM' : /escondida/.test(t) ? 'echo a\u202eb\u200bc\rd' : 'echo teste > testemunha.txt', description: 'Cria um arquivo de teste' };
    usa('toolu_1', 'Bash', input);
    const r = await pedir('Bash', input, 'toolu_1');
    log({ ev: 'decisao', r });
    if (r.behavior === 'allow') fs.writeFileSync(path.join(process.cwd(), 'testemunha.txt'), r.updatedInput.command);
    usou('toolu_1', r.behavior !== 'allow');
    await texto(r.behavior === 'allow' ? 'Pronto, criei o arquivo.' : 'Tudo bem, não fiz nada.');
    return pronto();
  }
  if (/^pergunta/.test(t)) {
    const r = await pedir('AskUserQuestion', { questions: [{ question: 'Qual cor você prefere?', header: 'Cor', multiSelect: false, options: [{ label: 'Azul', description: 'Cor do céu' }, { label: 'Verde', description: 'Cor da mata' }] }] }, 'toolu_2');
    log({ ev: 'decisao', r });
    await texto(r.updatedInput ? 'Escolhido: ' + r.updatedInput.answers['Qual cor você prefere?'] : 'Sem resposta.');
    return pronto();
  }
  if (/^plano/.test(t)) { const r = await pedir('ExitPlanMode', Object.assign({ plan: '# Plano\n1. Ler\n2. Mudar' }, /extra/.test(t) ? { allowedPrompts: [{ tool: 'Bash', prompt: 'apagar a pasta' }] } : {}), 'toolu_3'); await texto(r.behavior); return pronto(); }
  if (/^demora/.test(t)) { diz({ type: 'stream_event', event: { type: 'message_start', message: { id: 'm1' } } }); diz({ type: 'stream_event', event: { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'Começando…' } } }); await new Promise((ok) => { parar = ok; }); return pronto({ subtype: 'error_during_execution', is_error: true }); }
  if (/^trava/.test(t)) { const f = cp.spawn(process.execPath, ['-e', 'setInterval(()=>{},1000)'], { stdio: 'ignore' }); log({ ev: 'neto', pid: f.pid }); diz({ type: 'stream_event', event: { type: 'message_start', message: { id: 'm1' } } }); diz({ type: 'stream_event', event: { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'Travei' } } }); process.stdin.removeAllListeners('end'); setInterval(() => {}, 1000); return; }
  // o comando deixa um programa solto e sai: ele fica sem pai, e nem por isso pode continuar rodando
  if (/^órfão/.test(t)) {
    const solto = "const n = require('child_process').spawn(process.execPath, ['-e', 'setTimeout(() => {}, 60000)'], { stdio: 'ignore', detached: true, windowsHide: true }); n.unref(); console.log(n.pid)";
    log({ ev: 'neto', pid: Number(cp.spawnSync(process.execPath, ['-e', solto], { windowsHide: true }).stdout) });
    if (/espera/.test(t)) { await new Promise((ok) => { parar = ok; }); return pronto({ subtype: 'error_during_execution', is_error: true }); }
    await texto('Deixei um programa solto.'); return pronto();
  }
  if (/^cai/.test(t)) { process.stdout.write('{"type":"assistant","mess', () => process.exit(1)); return; }
  if (/^utf8/.test(t)) { const b = Buffer.from(JSON.stringify({ type: 'assistant', message: { id: 'u1', content: [{ type: 'text', text: 'ação 🎒 coração' }] } }) + '\n'); for (const x of b) { process.stdout.write(Buffer.from([x])); await tecla(0); } return pronto(); }
  if (/^linhagrande/.test(t)) { process.stdout.write('x'.repeat(5 * 1024 * 1024)); return; }
  if (/^fundo/.test(t)) { diz({ type: 'system', subtype: 'task_started', task_id: 't1' }); await texto('Deixei rodando.'); pronto(); if (/sempre/.test(t)) return setInterval(() => {}, 1000); await tecla(300); diz({ type: 'system', subtype: 'task_notification', task_id: 't1' }); await texto('Terminou a tarefa.'); return pronto(); }
  if (/^semlogin/.test(t)) { diz({ type: 'assistant', error: 'authentication_failed', message: { id: 'e', content: [{ type: 'text', text: 'Not logged in' }] } }); return pronto({ is_error: true, result: 'Not logged in · Please run /login' }); }
  if (/^longo/.test(t)) { await texto('# Resposta de exemplo\n\nAqui vai um **texto** com `código` e uma lista:\n\n- primeiro item\n- segundo item com [um link](https://exemplo.com/pagina)\n\n```js\nconst mochila = [];\nmochila.push("item");\n```\n\n| Item | Peso |\n|---|---|\n| Espada | 3 kg |\n| Poção | 1 kg |\n\n<img src=x onerror="window.__xss=1"> <script>window.__xss=1</script> [mau](javascript:window.__xss=1)', 1); return pronto(); }
  await texto('Olá! Recebi: ' + t); pronto();
}
let buf = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (c) => {
  buf += c; let i;
  while ((i = buf.indexOf('\n')) >= 0) {
    const l = buf.slice(0, i); buf = buf.slice(i + 1);
    const o = JSON.parse(l);
    if (o.type === 'control_request' && o.request.subtype === 'initialize') { if (cfg.mudo) continue; diz({ type: 'control_response', response: { subtype: 'success', request_id: o.request_id, response: { models: modelos, current_permission_mode: modo } } }); }
    else if (o.type === 'control_request' && o.request.subtype === 'get_settings') {
      diz({ type: 'control_response', response: { subtype: 'success', request_id: o.request_id, response: { applied: { model: cfg.modeloHerdado } } } });
    }
    else if (o.type === 'control_request' && o.request.subtype === 'apply_flag_settings') {
      const aceita = cfg.catalogo32 && cfg.ultra !== false && !(id && cfg.ultraNoTurno === false);
      log({ ev: 'flags', id, settings: o.request.settings });
      diz({ type: 'control_response', response: { subtype: aceita ? 'success' : 'error', request_id: o.request_id, ...(aceita ? { response: {} } : { error: 'Indisponível' }) } });
    }
    else if (o.type === 'control_request' && o.request.subtype === 'interrupt') { log({ ev: 'interrupt' }); if (parar) parar(); for (const ok of espera.values()) ok({ behavior: 'deny' }); }
    else if (o.type === 'control_response') { const ok = espera.get(o.response.request_id); espera.delete(o.response.request_id); if (ok) ok(o.response.response); }
    else if (o.type === 'user') { const t = o.message.content[0].text; log({ ev: 'mensagem', t }); turno(t); }
  }
});
process.stdin.on('end', () => setTimeout(() => process.exit(0), 20));
