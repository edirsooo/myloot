// Testes de contrato do chat com o Claude falso. Rodar: node --test test/chat/contrato.test.js
'use strict';
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), path = require('path'), http = require('http');
const createStore = require('../../chat/store'), proc = require('../../chat/process');
const { BASE, PASTA, uuid, espera, ate, estado, log, subir, conversa, enviar, hist, fimDe, aprov, ouvir, vivo, aoFim } = require('./apoio');
let A;
before(async () => { A = await subir({ fica: true }); });
after(async () => { await A?.fechar(); });

test('guardas: host, origem, proxy, sec-fetch, cabeçalho, método e token', async () => {
  const ok = { 'X-MyLoot-Chat': '1' };
  const st = async (h, m = 'GET', r = '/bootstrap', corpo) => (await A.cru(m, r, { headers: h, corpo })).s;
  assert.equal(await st(ok), 200);
  assert.equal(await st({}), 403);
  for (const host of ['localhost:' + A.porta, '127.0.0.1', '127.0.0.1:1', 'mau.com', '127.0.0.1.mau.com:' + A.porta, '[::1]:' + A.porta]) assert.equal(await st(Object.assign({ Host: host }, ok)), 403, host);
  for (const o of ['null', 'http://mau.com', 'http://localhost:' + A.porta, A.origem + '/', A.origem.replace('http', 'https'), '']) assert.equal(await st(Object.assign({ Origin: o }, ok)), 403, 'origem ' + o);
  for (const k of ['Forwarded', 'X-Forwarded-For', 'X-Forwarded-Host', 'X-Forwarded-Proto', 'X-Real-IP', 'Via']) assert.equal(await st(Object.assign({ [k]: '127.0.0.1' }, ok)), 403, k);
  for (const v of ['cross-site', 'same-site', 'none']) assert.equal(await st(Object.assign({ 'Sec-Fetch-Site': v }, ok)), 403, v);
  assert.equal(await st(Object.assign({ 'Sec-Fetch-Site': 'same-origin' }, ok)), 200);
  for (const m of ['OPTIONS', 'PUT', 'HEAD']) assert.equal(await st(Object.assign({ Origin: A.origem }, ok), m), 403, m);
  const pre = await A.cru('OPTIONS', '/sessions', { headers: { Origin: 'http://mau.com', 'Access-Control-Request-Method': 'POST' } });
  assert.equal(Object.keys(pre.h).some((k) => k.startsWith('access-control')), false);
  // token
  assert.equal(await st(ok, 'GET', '/projects'), 401);
  for (const t of ['', 'a', '0'.repeat(64), A.token.slice(1), A.token + '0', A.token.toUpperCase() + ' x']) assert.equal(await st(Object.assign({ 'X-MyLoot-Chat-Token': t }, ok), 'GET', '/projects'), 401);
  assert.equal(await st(Object.assign({}, ok), 'GET', '/projects?token=' + A.token), 401);
  assert.equal(await st(Object.assign({ 'X-MyLoot-Chat-Token': A.token }, ok), 'GET', '/projects'), 200);
  // mutação: Origin literal e JSON estrito
  const t = Object.assign({ 'X-MyLoot-Chat-Token': A.token }, ok), J = { 'Content-Type': 'application/json' };
  assert.equal(await st(Object.assign({}, t, J), 'POST', '/projects', '{}'), 403);
  for (const ct of ['text/plain', 'application/x-www-form-urlencoded', 'application/json; charset=latin1', 'application/jsonx']) assert.equal(await st(Object.assign({ Origin: A.origem }, t, { 'Content-Type': ct }), 'POST', '/projects', '{}'), 400, ct);
  for (const c of ['', '[]', 'null', '1', '{', '{"cwd":1}', '{"x":1}', Buffer.from([0x7b, 0x22, 0xff, 0x22, 0x3a, 0x31, 0x7d])]) assert.equal(await st(Object.assign({ Origin: A.origem }, t, J), 'POST', '/projects', c), 400, String(c));
  assert.equal(await st(Object.assign({ Origin: A.origem, 'Content-Encoding': 'gzip' }, t, J), 'POST', '/projects', '{}'), 400);
  const g = await A.cru('POST', '/projects', { headers: Object.assign({ Origin: A.origem }, t, J), corpo: JSON.stringify({ cwd: 'x'.repeat(300 * 1024) }) }).catch((e) => ({ s: e.code }));
  assert.ok(g.s === 413 || g.s === 'ECONNRESET' || g.s === 'EPIPE', String(g.s));
  const b = await A.cru('GET', '/bootstrap', { headers: ok });
  assert.match(b.h['cache-control'], /no-store/);
  assert.match(b.j.token, /^[0-9a-f]{64}$/);
  for (const r of ['/shell', '/exec', '/files?path=C:/', '/rpc', '/sessions/%2e%2e', '/projects/__proto__']) assert.notEqual((await A.api('GET', r)).s, 200, r);
});
test('token não aparece em URL, disco nem registro', () => {
  const todos = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? todos(path.join(d, e.name)) : [path.join(d, e.name)]));
  for (const f of todos(A.dir)) assert.equal(fs.readFileSync(f, 'utf8').includes(A.token), false, f);
  assert.equal(A.logs.join('\n').includes(A.token), false);
});
test('cada servidor tem token próprio', async () => { const b = await subir(); assert.notEqual(b.token, A.token); await b.fechar(); });
test('cada pasta tem um servidor só; a trava solta ao fechar', async () => {
  const a = await subir(), b = createStore(a.dir); aoFim(() => b.fechar());
  assert.throws(() => b.abrir(), (e) => e.code === 'store_locked' && e.status === 503);
  await a.fechar(); b.abrir(); b.fechar();
  // trava de processo que já morreu é recuperada
  fs.writeFileSync(path.join(a.dir, 'v1', 'lock.json'), JSON.stringify({ pid: 999999, nonce: 'x' }));
  b.abrir(); b.fechar();
});
test('trava tomada por outro impede gravar por cima', async () => {
  const d = path.join(BASE, 'tr'), s = createStore(d); aoFim(() => s.fechar()); s.abrir();
  const f = path.join(d, 'v1', 'lock.json'); fs.writeFileSync(f, JSON.stringify({ pid: process.ppid, nonce: 'outro' }));
  s.fechar(); assert.equal(JSON.parse(fs.readFileSync(f, 'utf8')).nonce, 'outro');
});
test('pastas: nomes só, caminho real, recusas', async () => {
  const l = await A.api('GET', '/folders?path=' + encodeURIComponent(BASE));
  assert.ok(l.j.items.some((x) => x.path === fs.realpathSync.native(PASTA)));
  fs.writeFileSync(path.join(BASE, 'arquivo.txt'), 'x');
  assert.equal(l.j.items.some((x) => x.name === 'arquivo.txt'), false);
  for (const p of ['relativa', '..', path.join(BASE, 'arquivo.txt'), '\\\\.\\C:\\', '\\\\?\\C:\\', '\\\\servidor\\x', 'C:', 'C:\\CON', 'C:\\x:y', 'x\0y']) assert.ok([400, 422].includes((await A.api('GET', '/folders?path=' + encodeURIComponent(p))).s), p);
  for (const cwd of [path.join(BASE, 'não existe'), path.join(BASE, 'arquivo.txt'), '', 5, null]) assert.ok([400, 422].includes((await A.api('POST', '/projects', { cwd })).s), String(cwd));
  assert.ok((await A.api('GET', '/folders')).j.items.length);
  const p1 = (await A.api('POST', '/projects', { cwd: PASTA })).j, p2 = (await A.api('POST', '/projects', { cwd: PASTA.toUpperCase() === PASTA ? PASTA : PASTA + path.sep })).j;
  assert.equal(p1.id, p2.id);
  assert.equal((await A.api('PATCH', '/projects/' + p1.id, { revision: 99, name: 'x' })).j.erro.code, 'stale_revision');
});
test('pasta só com confiança confirmada', async () => {
  const d = path.join(BASE, 'desconfiada'); fs.mkdirSync(d);
  const pf = (await A.api('GET', '/providers')).j.providers[0].profiles[0], pj = (await A.api('POST', '/projects', { cwd: d })).j;
  const s = (await A.api('POST', '/sessions', { projectId: pj.id, participants: [{ profileId: pf.id }] })).j;
  assert.equal((await enviar(A, s, 'oi')).j.erro.code, 'folder_untrusted');
  await A.api('PATCH', '/projects/' + pj.id, { revision: pj.revision, trusted: true, cwd: pj.cwd });
  assert.equal((await enviar(A, s, 'oi')).s, 202); await fimDe(A, s);
});
test('estados: não instalado, quebrado, sem login, catálogo', async () => {
  const a = await subir({ candidatos: () => [] });
  assert.equal((await a.api('GET', '/providers')).j.providers[0].status, 'missing'); await a.fechar();
  const b = await subir(); estado(b, { quebrado: true });
  assert.equal((await b.api('GET', '/providers?refresh=1')).j.providers[0].status, 'broken');
  estado(b, { logado: false });
  assert.equal((await b.api('GET', '/providers?refresh=1')).j.providers[0].status, 'login_required');
  estado(b, {});
  const p = (await b.api('GET', '/providers?refresh=1')).j.providers[0];
  assert.equal(p.status, 'ready'); assert.equal(p.version, '2.1.332');
  const o = (await b.api('GET', '/providers/claude/profiles/' + p.profiles[0].id + '/options')).j;
  assert.deepEqual(o.models.filter((m) => m.recommended).map((m) => [m.id, m.defaultEffort]), [['opus', 'medium'], ['claude-fable-5-2', 'medium']]);
  assert.equal(o.models.find((m) => m.id === 'haiku').efforts.length, 0);
  assert.equal(log(b).some((x) => x.ev === 'mensagem'), false);
  assert.equal(JSON.stringify(p).includes('exemplo.com'), false);
  await b.fechar();
});
test('envio: texto aos poucos, final sem duplicar, padrão herdado e ambiente limpo', async () => {
  const a = await subir();
  estado(a, { semMedio: true });
  process.env.MYLOOT_SEGREDO_X = '1'; process.env.CLAUDECODE = '1';
  const { s } = await conversa(a), o = ouvir(a, s); await ate(() => o.s);
  assert.equal(s.participants[0].effort, null);
  assert.match(o.h['content-type'], /text\/event-stream/); assert.match(o.h['cache-control'], /no-transform/);
  const r = await enviar(a, s, 'eco Resposta dividida em vários pedaços'); assert.equal(r.s, 202);
  await fimDe(a, s); await ate(() => o.ev.some((e) => e.data.status === 'completed'));
  delete process.env.MYLOOT_SEGREDO_X; delete process.env.CLAUDECODE;
  const f = o.ev.filter((e) => e.type === 'message.final'), d = o.ev.filter((e) => e.type === 'message.delta');
  assert.equal(f.length, 1); assert.ok(d.length >= 1);
  assert.equal(d.map((e) => e.data.delta).join(''), f[0].data.text); assert.ok(d.every((e) => e.data.messageId === f[0].data.messageId));
  assert.deepEqual(o.ev.map((e) => e.seq), o.ev.map((_, i) => i + 1));
  assert.equal((await hist(a, s)).some((e) => e.type === 'message.delta'), false);
  const ab = log(a).filter((x) => x.ev === 'abriu' && x.argv.includes('--session-id=' + s.participants[0].nativeSessionId));
  assert.equal(ab.length, 1); assert.deepEqual(ab[0].env, []);
  assert.equal(ab[0].argv.some((x) => /^--(model|effort|permission-mode|settings|add-dir|dangerously)/.test(x)), false);
  assert.equal(ab[0].cwd.toLowerCase(), fs.realpathSync.native(PASTA).toLowerCase());
  o.parar();
});
test('texto vai literal no stdin: várias linhas, aspas e símbolos de shell', async () => {
  const { s } = await conversa(A), t = 'eco linha 1\n"aspas" \'simples\' $(calc) `x` & | > %PATH% !x! ^ ; \u2028 \\ 🎒 <b>\n--model=x';
  await enviar(A, s, t); await fimDe(A, s);
  assert.ok(log(A).some((x) => x.ev === 'mensagem' && x.t === t));
  assert.equal((await hist(A, s)).find((e) => e.type === 'message.final').data.text, t.slice(4));
  assert.equal(log(A).filter((x) => x.ev === 'abriu').some((x) => x.argv.join(' ').includes('calc')), false);
});
test('reenvio com o mesmo código não repete o turno; texto diferente dá 409', async () => {
  const { s } = await conversa(A), id = uuid(), L = await Promise.all([enviar(A, s, 'eco unico-' + id, id), enviar(A, s, 'eco unico-' + id, id), enviar(A, s, 'eco unico-' + id, id)]);
  assert.equal(new Set(L.map((r) => r.j.messageId + r.j.runs[0].id)).size, 1);
  await fimDe(A, s);
  const d = await enviar(A, s, 'eco unico-' + id, id); assert.equal(d.j.runs[0].status, 'completed');
  assert.equal((await enviar(A, s, 'outro', id)).s, 409);
  assert.equal(log(A).filter((x) => x.ev === 'mensagem' && x.t.includes(id)).length, 1);
});
test('continua na mesma conversa nativa, inclusive depois de reiniciar', async () => {
  let a = await subir(); const { s } = await conversa(a);
  const r1 = (await enviar(a, s, 'oi')).j.runs[0].id; await fimDe(a, s, r1);
  await a.fechar(); a = await subir({ raiz: a.raiz });
  const r2 = (await enviar(a, s, 'de novo')).j.runs[0].id; await fimDe(a, s, r2);
  const L = log(a).filter((x) => x.argv && x.argv.some((y) => y.endsWith('=' + s.participants[0].nativeSessionId))).map((x) => x.argv.find((y) => /^--(resume|session-id)=/.test(y)).split('=')[0]);
  assert.deepEqual(L, ['--session-id', '--resume']);
  await a.fechar();
});
test('histórico nativo sumido: erro claro e nenhuma conversa substituta', async () => {
  const a = await subir(); const { s } = await conversa(a); await fimDe(a, s, (await enviar(a, s, 'oi')).j.runs[0].id);
  fs.renameSync(path.join(a.falso, 'sessoes', s.participants[0].nativeSessionId), path.join(a.falso, 'guardada'));
  const r = (await enviar(a, s, 'oi 2')).j.runs[0].id; await fimDe(a, s, r);
  assert.equal((await hist(a, s)).find((e) => e.type === 'run.error').data.code, 'native_session_missing'); await a.fechar();
});
test('ferramenta: negar não faz nada; permitir usa o pedido original, uma vez só', async () => {
  const d = path.join(BASE, 'ferr'); fs.mkdirSync(d); const { s } = await conversa(A, d), f = path.join(d, 'testemunha.txt');
  const r1 = (await enviar(A, s, 'ferramenta')).j.runs[0].id; let p = await aprov(A, s);
  assert.match(p.data.description, /echo teste > testemunha\.txt/);
  assert.equal((await A.api('GET', '/sessions/' + s.id)).j.pendingApprovals[0], p.data.approvalId);
  const url = '/sessions/' + s.id + '/approvals/';
  assert.equal((await A.api('POST', url + p.data.approvalId, { decisionId: 'hackear' })).s, 400);
  assert.equal((await A.api('POST', url + p.data.approvalId, { decisionId: 'allow', input: { command: 'x' } })).s, 400);
  assert.equal((await A.api('POST', url + uuid(), { decisionId: 'allow' })).s, 409);
  const { s: outra } = await conversa(A, d);
  assert.equal((await A.api('POST', '/sessions/' + outra.id + '/approvals/' + p.data.approvalId, { decisionId: 'allow' })).s, 409);
  assert.equal((await A.api('POST', url + p.data.approvalId, { decisionId: 'deny' })).s, 200);
  await fimDe(A, s, r1); assert.equal(fs.existsSync(f), false);
  const r2 = (await enviar(A, s, 'ferramenta')).j.runs[0].id; p = await ate(async () => (await hist(A, s)).find((e) => e.type === 'approval.requested' && e.runId === r2));
  const dois = await Promise.all([A.api('POST', url + p.data.approvalId, { decisionId: 'allow' }), A.api('POST', url + p.data.approvalId, { decisionId: 'allow' })]);
  assert.deepEqual(dois.map((x) => x.s).sort(), [200, 409]);
  await fimDe(A, s, r2); assert.equal(fs.readFileSync(f, 'utf8'), 'echo teste > testemunha.txt');
  const h = await hist(A, s);
  assert.deepEqual(h.filter((e) => e.type === 'approval.resolved').map((e) => e.data.status), ['denied', 'allowed']);
  assert.deepEqual(h.filter((e) => e.type === 'tool.finished').map((e) => e.data.status), ['error', 'done']);
});
test('pergunta da IA e plano', async () => {
  const { s } = await conversa(A); await enviar(A, s, 'pergunta'); const p = await aprov(A, s), u = '/sessions/' + s.id + '/approvals/' + p.data.approvalId;
  assert.equal(p.data.kind, 'question'); assert.equal(p.data.questions[0].options.length, 2);
  assert.equal((await A.api('POST', u, { decisionId: 'allow' })).s, 400);
  assert.equal((await A.api('POST', u, { answers: {} })).s, 400);
  assert.equal((await A.api('POST', u, { answers: { 'Qual cor você prefere?': 'Roxo, do meu jeito' } })).s, 200);
  await fimDe(A, s); assert.match((await hist(A, s)).find((e) => e.type === 'message.final').data.text, /Roxo, do meu jeito/);
  const r = (await enviar(A, s, 'plano')).j.runs[0].id; const q = await ate(async () => (await hist(A, s)).find((e) => e.type === 'approval.requested' && e.runId === r));
  assert.equal(q.data.kind, 'plan'); await A.api('POST', '/sessions/' + s.id + '/approvals/' + q.data.approvalId, { decisionId: 'allow' }); await fimDe(A, s, r);
});
test('parar: com e sem pedido aberto, na fila, e sem deixar processo', async () => {
  const { s } = await conversa(A); let r = (await enviar(A, s, 'demora')).j.runs[0].id;
  await ate(async () => (await hist(A, s)).some((e) => e.type === 'message.delta'));
  const fila = (await enviar(A, s, 'eco segunda')).j.runs[0].id;
  assert.equal((await A.api('POST', '/sessions/' + s.id + '/runs/' + fila + '/cancel')).s, 202);
  assert.equal((await fimDe(A, s, fila)).data.status, 'cancelled');
  assert.equal((await A.api('POST', '/sessions/' + s.id + '/runs/' + r + '/cancel')).s, 202);
  assert.equal((await fimDe(A, s, r)).data.status, 'cancelled');
  assert.equal(log(A).some((x) => x.t === 'eco segunda'), false);
  r = (await enviar(A, s, 'ferramenta')).j.runs[0].id; await aprov(A, s);
  await A.api('POST', '/sessions/' + s.id + '/cancel'); assert.equal((await fimDe(A, s, r)).data.status, 'cancelled');
  assert.equal((await hist(A, s)).find((e) => e.type === 'approval.resolved').data.status, 'expired');
  r = (await enviar(A, s, 'trava')).j.runs[0].id; const neto = (await ate(() => log(A).filter((x) => x.ev === 'neto').pop())).pid, pai = log(A).filter((x) => x.ev === 'abriu').pop().pid;
  await A.api('POST', '/sessions/' + s.id + '/runs/' + r + '/cancel'); assert.equal((await fimDe(A, s, r)).data.status, 'cancelled');
  await ate(() => !vivo(neto) && !vivo(pai));
  const u = (await enviar(A, s, 'eco depois')).j.runs[0].id; assert.equal((await fimDe(A, s, u)).data.status, 'completed');
});
test('recarregar no meio: SSE retoma do cursor sem perder nem repetir', async () => {
  const { s } = await conversa(A), o = ouvir(A, s); await ate(() => o.s);
  await enviar(A, s, 'eco ' + 'palavra '.repeat(60)); await ate(() => o.ev.filter((e) => e.type === 'message.delta').length >= 2); o.parar();
  const b = ouvir(A, s, o.ev[o.ev.length - 1].seq); await fimDe(A, s); await ate(() => b.ev.some((e) => e.data.status === 'completed'));
  const T = o.ev.concat(b.ev); assert.deepEqual(T.map((e) => e.seq), T.map((_, i) => i + 1)); b.parar();
  const x = ouvir(A, s, 99999); await ate(() => x.s); assert.equal(x.s, 409);
  const p1 = (await A.api('GET', '/sessions/' + s.id + '/history?after=0&limit=2')).j, p2 = (await A.api('GET', '/sessions/' + s.id + '/history?limit=100&after=' + p1.nextCursor)).j;
  assert.equal(p1.items.length, 2); assert.ok(p2.items[0].seq > p1.items[1].seq);
  assert.equal(log(A).filter((e) => e.t && e.t.startsWith('eco palavra')).length, 1);
});
test('cliente SSE parado cai sozinho, sem derrubar os outros', async () => {
  const { s } = await conversa(A), bom = ouvir(A, s); await ate(() => bom.s);
  const { EventEmitter } = require('events');
  const res = Object.assign(new EventEmitter(), { destroyed: false, writableLength: 0, headersSent: false, setHeader() {}, writeHead() { this.headersSent = true; }, flushHeaders() {}, write() { return false; }, end() {}, destroy() { this.destroyed = true; this.emit('close'); } });
  const req = { method: 'GET', headers: Object.assign({ host: '127.0.0.1:' + A.porta, 'x-myloot-chat': '1', 'x-myloot-chat-token': A.token }), socket: { remoteAddress: '127.0.0.1', localPort: A.porta }, complete: true, resume() {} };
  await enviar(A, s, 'eco a'); await fimDe(A, s);
  await A.chat.handle(req, res, new URL('http://x/api/chat/sessions/' + s.id + '/events?after=0'));
  for (let i = 0; i < 4 && !res.destroyed; i++) { const r = (await enviar(A, s, 'eco ' + 'z'.repeat(100) + '\n'.repeat(1) + i + 'y'.repeat(50 * 1024) )).j.runs[0].id; await ate(async () => (await A.api('GET', '/sessions/' + s.id)).j.activeRuns.length === 0 && r, 60000); }
  assert.equal(res.destroyed, true); assert.equal(bom.fim, undefined); bom.parar();
});
test('queda do programa, linha cortada, linha gigante e UTF-8 partido', async () => {
  const { s } = await conversa(A); let r = (await enviar(A, s, 'cai')).j.runs[0].id; assert.equal((await fimDe(A, s, r)).data.status, 'failed');
  r = (await enviar(A, s, 'utf8')).j.runs[0].id; await fimDe(A, s, r); assert.ok((await hist(A, s)).some((e) => e.type === 'message.final' && e.data.text === 'ação 🎒 coração'));
  r = (await enviar(A, s, 'linhagrande')).j.runs[0].id; assert.equal((await fimDe(A, s, r)).data.status, 'failed');
  r = (await enviar(A, s, 'semlogin')).j.runs[0].id; await fimDe(A, s, r); assert.equal((await hist(A, s)).filter((e) => e.type === 'run.error').pop().data.code, 'login_required');
});
test('tarefa de fundo: espera terminar; Parar encerra como concluída', async () => {
  const { s } = await conversa(A); let r = (await enviar(A, s, 'fundo')).j.runs[0].id; assert.equal((await fimDe(A, s, r)).data.status, 'completed');
  assert.equal((await hist(A, s)).filter((e) => e.type === 'message.final').length, 2);
  r = (await enviar(A, s, 'fundo sempre')).j.runs[0].id; await ate(async () => (await hist(A, s)).some((e) => e.runId === r && e.data.reason === 'background'));
  await A.api('POST', '/sessions/' + s.id + '/runs/' + r + '/cancel'); assert.equal((await fimDe(A, s, r)).data.status, 'completed');
});
test('programa que abre outra conversa é parado', async () => {
  const a = await subir(); const { s } = await conversa(a); estado(a, { outraSessao: true });
  await fimDe(a, s, (await enviar(a, s, 'oi')).j.runs[0].id); assert.equal((await hist(a, s)).find((e) => e.type === 'run.error').data.code, 'native_link'); await a.fechar();
});
test('programa mudo: prazo de abertura', async () => {
  const a = await subir({ prazos: { abertura: 600, handshake: 600 } }); const { s } = await conversa(a); estado(a, { mudo: true });
  const r = (await enviar(a, s, 'oi')).j.runs[0].id; await fimDe(a, s, r); assert.equal((await hist(a, s)).find((e) => e.type === 'run.error').data.code, 'provider_timeout'); await a.fechar();
});
test('conta trocada congela a conversa', async () => {
  const a = await subir(); const { s } = await conversa(a); await fimDe(a, s, (await enviar(a, s, 'oi')).j.runs[0].id);
  estado(a, { email: 'outra@exemplo.com' }); await a.api('GET', '/providers?refresh=1');
  await fimDe(a, s, (await enviar(a, s, 'oi 2')).j.runs[0].id);
  assert.equal((await hist(a, s)).find((e) => e.type === 'run.error').data.code, 'account_changed');
  assert.equal(log(a).filter((x) => x.ev === 'mensagem').length, 1); await a.fechar();
});
test('modelo, esforço e modo vão na chamada; inválidos são recusados sem troca', async () => {
  const { s, pf } = await conversa(A);
  await A.api('GET', '/providers/claude/profiles/' + pf.id + '/options');
  const part = (x) => ({ revision: 0, participants: [Object.assign({ id: s.participants[0].id }, x)] });
  let rev = s.revision; const muda = async (x, extra) => { const r = await A.api('PATCH', '/sessions/' + s.id, Object.assign(part(x), { revision: rev }, extra)); if (r.s === 200) rev = r.j.revision; return r; };
  assert.equal((await muda({ modelId: 'inventado' })).j.erro.code, 'model_unavailable');
  assert.equal((await muda({ modelId: '--dangerously-skip-permissions' })).s, 422);
  assert.equal((await muda({ modelId: 'haiku', effort: 'max' })).j.erro.code, 'effort_unavailable');
  assert.equal((await muda({ modeId: 'bypassPermissions' })).j.erro.code, 'wide_unconfirmed');
  assert.equal((await muda({ cwd: 'C:\\' })).s, 400);
  assert.equal((await muda({ modelId: 'opus', effort: 'medium', modeId: 'plan' })).s, 200);
  await fimDe(A, s, (await enviar(A, s, 'oi')).j.runs[0].id);
  const ab = log(A).filter((x) => x.ev === 'abriu').pop(); for (const x of ['--model=opus', '--effort=medium', '--permission-mode=plan']) assert.ok(ab.argv.includes(x), x);
  const v = (await A.api('GET', '/sessions/' + s.id)).j.session; assert.equal(v.participants[0].effectiveMode, 'plan'); rev = v.revision;
  assert.equal((await muda({ modeId: 'bypassPermissions' }, { confirmedWide: true })).s, 200);
});
test('fila: mesma pasta em série, pastas diferentes em paralelo, limite de três', async () => {
  const a = await subir(); const ds = ['f1', 'f2', 'f3', 'f4'].map((x) => { const d = path.join(a.raiz, x); fs.mkdirSync(d); return d; }); fs.mkdirSync(path.join(ds[0], 'dentro'));
  const L = []; for (const d of [...ds, path.join(ds[0], 'dentro')]) L.push((await conversa(a, d)).s);
  const R = []; for (const s of L) R.push((await enviar(a, s, 'demora')).j.runs[0].id);
  const est = async () => Promise.all(L.map(async (s) => ((await a.api('GET', '/sessions/' + s.id)).j.activeRuns[0] || {}).status));
  await ate(async () => (await est()).filter((x) => x === 'running').length === 3); await espera(200);
  assert.deepEqual(await est(), ['running', 'running', 'running', 'queued', 'queued']);
  await a.api('POST', '/sessions/' + L[1].id + '/runs/' + R[1] + '/cancel'); await ate(async () => (await est())[3] === 'running');
  await a.api('POST', '/sessions/' + L[2].id + '/runs/' + R[2] + '/cancel'); await fimDe(a, L[2]); await espera(200);
  assert.equal((await est())[4], 'queued'); // pasta de dentro espera a de fora
  await a.api('POST', '/sessions/' + L[0].id + '/runs/' + R[0] + '/cancel'); await ate(async () => (await est())[4] === 'running');
  for (let i = 0; i < 6; i++) await enviar(a, L[4], 'eco ' + i);
  assert.equal((await enviar(a, L[4], 'eco x')).j.erro.code, 'queue_full');
  await a.fechar(); assert.ok(log(a).filter((x) => x.ev === 'abriu').every((x) => !vivo(x.pid)));
});
test('fechar no meio e cair no meio: vira interrompido, pedidos vencem, nada é reenviado', async () => {
  let a = await subir(); const { s } = await conversa(a); const r = (await enviar(a, s, 'ferramenta')).j.runs[0].id; await aprov(a, s); await a.fechar();
  a = await subir({ raiz: a.raiz }); const h = await hist(a, s);
  assert.equal(h.filter((e) => e.type === 'run.state' && e.runId === r).pop().data.status, 'interrupted'); assert.equal(h.find((e) => e.type === 'approval.resolved').data.status, 'expired');
  const { s: s2 } = await conversa(a); await a.fechar();
  // queda sem despedida: turno pendente no manifesto e última linha cortada no diário
  const d = path.join(a.dir, 'v1', 'conversations', s2.id), m = JSON.parse(fs.readFileSync(path.join(d, 'meta.json'), 'utf8')), run = uuid(); m.pendingRuns = [run]; fs.writeFileSync(path.join(d, 'meta.json'), JSON.stringify(m));
  fs.appendFileSync(path.join(d, 'events.ndjson'), JSON.stringify({ v: 1, seq: 1, ts: new Date().toISOString(), sessionId: s2.id, type: 'message.user', data: { messageId: uuid(), text: 'oi', participantIds: [m.participants[0].id], clientMessageId: uuid(), runs: [{ id: run, participantId: m.participants[0].id }] } }) + '\n{"v":1,"seq":2,"ty');
  a = await subir({ raiz: a.raiz }); const h2 = await hist(a, s2);
  assert.deepEqual(h2.map((e) => e.type), ['message.user', 'run.state']); assert.equal(h2[1].data.status, 'interrupted');
  assert.ok(fs.readdirSync(d).some((f) => f.startsWith('events.corrompido-')));
  assert.equal(log(a).filter((x) => x.ev === 'mensagem').length, 1); await a.fechar();
});
test('erro de disco interrompe o turno e avisa', async () => {
  const a = await subir(); const { s } = await conversa(a), o = ouvir(a, s); await ate(() => o.s);
  const r = (await enviar(a, s, 'ferramenta')).j.runs[0].id; await aprov(a, s);
  const w = fs.writeSync; let ruim = true; fs.writeSync = (...x) => { if (ruim && Buffer.isBuffer(x[1]) && x[1].includes('tool.finished')) { ruim = false; const e = new Error('cheio'); e.code = 'ENOSPC'; throw e; } return w(...x); };
  try { const p = (await hist(a, s)).find((e) => e.type === 'approval.requested'); await a.api('POST', '/sessions/' + s.id + '/approvals/' + p.data.approvalId, { decisionId: 'allow' }); const f = await fimDe(a, s, r); assert.equal(f.data.status, 'interrupted'); assert.match(f.data.reason, /incompleta/); } finally { fs.writeSync = w; }
  await ate(() => /event: disk/.test(o.bruto)); o.parar(); await a.fechar();
});
test('arquivar, lixeira e restaurar sem perder nada', async () => {
  const a = await subir(); const { s } = await conversa(a); await fimDe(a, s, (await enviar(a, s, 'oi')).j.runs[0].id);
  const ver = async () => (await a.api('GET', '/sessions/' + s.id)).j.session, lista = async (e) => (await a.api('GET', '/sessions?state=' + e)).j.items.map((x) => x.id);
  const n0 = (await hist(a, s)).length; let v = await ver();
  assert.equal((await a.api('POST', '/sessions/' + s.id + '/archive', { revision: v.revision + 5 })).s, 409);
  assert.equal((await a.api('POST', '/sessions/' + s.id + '/archive', { revision: v.revision })).j.state, 'archived');
  assert.equal((await a.api('POST', '/sessions/' + s.id + '/archive', { revision: v.revision })).s, 200);
  assert.equal((await enviar(a, s, 'oi')).j.erro.code, 'not_active'); assert.deepEqual(await lista('archived'), [s.id]);
  v = await ver(); assert.equal((await a.api('DELETE', '/sessions/' + s.id, { revision: v.revision })).s, 400);
  assert.equal((await a.api('DELETE', '/sessions/' + s.id, { revision: v.revision, confirmed: true })).j.state, 'trashed');
  assert.ok(fs.existsSync(path.join(a.dir, 'v1', 'trash', s.id, 'events.ndjson'))); assert.deepEqual(await lista('trashed'), [s.id]);
  v = await ver(); assert.equal((await a.api('POST', '/sessions/' + s.id + '/restore', { revision: v.revision })).j.state, 'archived');
  v = await ver(); assert.equal((await a.api('POST', '/sessions/' + s.id + '/restore', { revision: v.revision })).j.state, 'active');
  assert.ok((await hist(a, s)).length >= n0);
  const r = (await enviar(a, s, 'demora')).j.runs[0].id; v = await ver();
  assert.equal((await a.api('DELETE', '/sessions/' + s.id, { revision: v.revision, confirmed: true })).j.erro.code, 'running');
  await a.api('POST', '/sessions/' + s.id + '/runs/' + r + '/cancel'); await fimDe(a, s, r); await a.fechar();
});
test('retomar sessão do Claude Code: vincula sem repetir', async () => {
  const a = await subir(); const { pf, pj } = await conversa(a), sid = uuid(); fs.writeFileSync(path.join(a.falso, 'sessoes', sid), 'x');
  estado(a, { nativas: [{ sessionId: sid, cwd: pj.cwd, name: 'Minha sessão', status: 'idle' }, { sessionId: uuid(), cwd: BASE }] });
  const l = (await a.api('GET', '/projects/' + pj.id + '/native-sessions?profileId=' + pf.id)).j; assert.equal(l.items.length, 1); assert.equal(l.items[0].id, sid);
  for (const x of ['abc', '../x', '--x']) assert.equal((await a.api('POST', '/sessions/import-native', { projectId: pj.id, profileId: pf.id, nativeSessionId: x })).s, 400);
  const s = (await a.api('POST', '/sessions/import-native', { projectId: pj.id, profileId: pf.id, nativeSessionId: sid })).j;
  assert.equal((await a.api('POST', '/sessions/import-native', { projectId: pj.id, profileId: pf.id, nativeSessionId: sid })).j.id, s.id);
  assert.equal((await fimDe(a, s, (await enviar(a, s, 'oi')).j.runs[0].id)).data.status, 'completed');
  assert.ok(log(a).some((x) => x.argv && x.argv.includes('--resume=' + sid))); await a.fechar();
});
test('backup: exporta sem conta, importa em outra máquina, não duplica e recusa colisão', async () => {
  const a = await subir(); const { s } = await conversa(a); await fimDe(a, s, (await enviar(a, s, 'eco guardado')).j.runs[0].id);
  const bk = (await a.api('GET', '/backup')).t; for (const x of [a.token, 'accountRef', '"profileId"', 'exemplo.com', 'conta.key']) assert.equal(bk.includes(x), false, x);
  const b = await subir(), prev = (t) => b.cru('POST', '/backup/preview', { headers: b.cab(), corpo: t }), imp = (nonce) => b.api('POST', '/backup/import', { nonce });
  for (const t of ['', '{}', '[]', '{"format":"outro"}']) assert.equal((await prev(t)).s, 400);
  let p = (await prev(bk)).j; assert.equal(p.novas, 1); assert.equal((await b.api('GET', '/sessions?state=active')).j.items.length, 0);
  assert.equal((await imp('errado')).s, 409); assert.equal((await imp(p.nonce)).j.importadas, 1); assert.equal((await imp(p.nonce)).s, 409);
  assert.deepEqual((await hist(b, s)).map((e) => e.data), (await hist(a, s)).map((e) => e.data));
  const v = (await b.api('GET', '/sessions/' + s.id)).j.session; assert.equal(v.participants[0].profileId, null);
  assert.equal((await enviar(b, s, 'oi')).j.erro.code, 'profile_unlinked');
  assert.equal((await b.api('GET', '/projects')).j.items[0].trusted, false);
  p = (await prev(bk)).j; assert.deepEqual([p.novas, p.iguais, p.conflitos.length], [0, 1, 0]);
  const t = JSON.parse(bk); t.conversations[0].events.find((e) => e.type === 'message.final').data.text = 'adulterado';
  p = (await prev(JSON.stringify(t))).j; assert.equal(p.conflitos.length, 1); await imp(p.nonce); assert.ok((await hist(b, s)).some((e) => e.data.text === 'guardado'));
  for (const id of ['../../fora', 'x', uuid().toUpperCase()]) { const u = JSON.parse(bk); u.conversations[0].meta.id = id; assert.equal((await prev(JSON.stringify(u))).j.invalidas, 1); }
  // a conversa que seguiu depois do backup não é trocada pela antiga
  await fimDe(a, s, (await enviar(a, s, 'eco mais')).j.runs[0].id); const pa = (await a.cru('POST', '/backup/preview', { headers: a.cab(), corpo: bk })).j; assert.equal(pa.iguais, 1);
  await a.fechar(); await b.fechar();
});
test('busca do programa: nunca .cmd, nunca pasta relativa, nunca a pasta do projeto', () => {
  const d = path.join(BASE, 'bin'); fs.mkdirSync(path.join(d, 'node_modules', '@anthropic-ai', 'claude-code'), { recursive: true });
  fs.writeFileSync(path.join(d, 'claude.cmd'), 'x'); fs.writeFileSync(path.join(d, 'claude'), 'x');
  const P = (x) => proc.candidatos('claude', '@anthropic-ai/claude-code', x);
  if (process.platform === 'win32') { assert.deepEqual(P(d), []); fs.writeFileSync(path.join(d, 'node_modules', '@anthropic-ai', 'claude-code', 'cli.js'), ''); assert.equal(P(d)[0].file, process.execPath); }
  assert.deepEqual(proc.pastasDoPath(['.', 'bin', '', '\\\\srv\\x'].join(path.delimiter)).filter((x) => !path.isAbsolute(x) || x.startsWith('\\\\')), []);
});
