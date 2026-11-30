// Um ou mais testes por bloqueio da revisão independente da aba de chat. Rodar: node --test test/chat/bloqueios.test.js
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), os = require('os'), path = require('path'), cp = require('child_process');
const createStore = require('../../chat/store');
const { BASE, uuid, espera, ate, estado, log, subir, conversa, enviar, hist, fimDe, aprov, ouvir, vivo, aoFim } = require('./apoio');
const pasta = (n) => { const d = path.join(BASE, n); fs.mkdirSync(d, { recursive: true }); return fs.realpathSync.native(d); };
const run1 = async (a, s, t) => { const r = await enviar(a, s, t); assert.equal(r.s, 202, r.t); return r.j.runs[0].id; };
const erros = async (a, s) => (await hist(a, s)).filter((e) => e.type === 'run.error').map((e) => e.data.code);
const mensagens = (a) => log(a).filter((x) => x.ev === 'mensagem');

// ---------- Alta 1: troca de conta ----------
test('A1 troca de conta entre dois turnos, sem atualizar nada: a retomada é suspensa', async () => {
  const a = await subir(), { s } = await conversa(a);
  await fimDe(a, s, await run1(a, s, 'oi'));
  estado(a, { email: 'outra@exemplo.com' });
  const r = await run1(a, s, 'oi 2');
  assert.equal((await fimDe(a, s, r)).data.status, 'failed');
  assert.deepEqual(await erros(a, s), ['account_changed']);
  assert.equal(mensagens(a).length, 1);
  estado(a, {}); // de volta à conta da conversa, ela continua
  assert.equal((await fimDe(a, s, await run1(a, s, 'oi 3'))).data.status, 'completed');
});
test('A1 identidade ausente suspende a retomada e também não começa conversa nova', async () => {
  const a = await subir(), { s } = await conversa(a);
  await fimDe(a, s, await run1(a, s, 'oi'));
  estado(a, { semIdentidade: true });
  assert.equal((await fimDe(a, s, await run1(a, s, 'oi 2'))).data.status, 'failed');
  assert.deepEqual(await erros(a, s), ['account_unknown']);
  const { s: s2 } = await conversa(a);
  assert.equal((await fimDe(a, s2, await run1(a, s2, 'oi'))).data.status, 'failed');
  assert.equal(mensagens(a).length, 1);
});
test('A1 consulta que começou antes da troca não serve de prova', async () => {
  const a = await subir(), { s } = await conversa(a);
  await fimDe(a, s, await run1(a, s, 'oi'));
  estado(a, { lento: 500 });
  const velha = a.api('GET', '/providers?refresh=1');
  await ate(() => log(a).some((x) => x.ev === 'consulta' && x.que === 'auth'));
  estado(a, { email: 'outra@exemplo.com' });
  const r = await run1(a, s, 'oi 2'); await velha;
  assert.equal((await fimDe(a, s, r)).data.status, 'failed');
  assert.deepEqual(await erros(a, s), ['account_changed']);
});
test('A1 conversa já iniciada sem registro de conta não é ligada à conta que estiver aberta', async () => {
  let a = await subir(); const { s } = await conversa(a);
  await fimDe(a, s, await run1(a, s, 'oi')); await a.fechar();
  const f = path.join(a.dir, 'v1', 'conversations', s.id, 'meta.json'), m = JSON.parse(fs.readFileSync(f, 'utf8'));
  m.participants[0].accountRef = null; fs.writeFileSync(f, JSON.stringify(m));
  a = await subir({ raiz: a.raiz });
  assert.equal((await fimDe(a, s, await run1(a, s, 'oi 2'))).data.status, 'failed');
  assert.deepEqual(await erros(a, s), ['account_unknown']);
});

// ---------- Alta 2: aprovação só do que foi mostrado inteiro ----------
test('A2 pedido de 60 mil caracteres aparece inteiro e executa exatamente o mostrado', async () => {
  const a = await subir(), { s } = await conversa(a, pasta('a2a')), r = await run1(a, s, 'ferramenta grande 60000'), p = (await aprov(a, s)).data;
  const cmd = 'echo ' + 'x'.repeat(60000) + ' FIM';
  assert.ok(p.description.includes(cmd)); assert.equal(p.reviewable, true); assert.equal(p.chars, p.description.length);
  assert.equal((await a.api('POST', '/sessions/' + s.id + '/approvals/' + p.approvalId, { decisionId: 'allow' })).s, 200);
  await fimDe(a, s, r); assert.equal(log(a).find((x) => x.ev === 'decisao').r.updatedInput.command, cmd);
});
test('A2 pedido que não cabe: sem opção de permitir, e o servidor recusa mesmo se a tela pedir', async () => {
  const a = await subir(), d = pasta('a2b'), { s } = await conversa(a, d), r = await run1(a, s, 'ferramenta grande 200000'), p = (await aprov(a, s)).data, u = '/sessions/' + s.id + '/approvals/' + p.approvalId;
  const x = await a.api('POST', u, { decisionId: 'allow' });
  assert.equal(x.s, 422, x.t); assert.equal(x.j.erro.code, 'not_reviewable');
  assert.equal(p.reviewable, false); assert.deepEqual(p.options.map((o) => o.id), ['deny']);
  assert.equal((await a.api('POST', u, { decisionId: 'deny' })).s, 200);
  await fimDe(a, s, r); assert.equal(fs.existsSync(path.join(d, 'testemunha.txt')), false);
});
test('A2 caractere invisível aparece pelo código e o plano mostra todos os campos', async () => {
  const a = await subir(), { s } = await conversa(a, pasta('a2c')), r = await run1(a, s, 'ferramenta escondida'), p = (await aprov(a, s)).data;
  assert.ok(p.description.includes('echo a⟦U+202E⟧b⟦U+200B⟧c⟦U+000D⟧d'), p.description);
  await a.api('POST', '/sessions/' + s.id + '/approvals/' + p.approvalId, { decisionId: 'deny' }); await fimDe(a, s, r);
  const r2 = await run1(a, s, 'plano extra'), q = await ate(async () => (await hist(a, s)).find((e) => e.type === 'approval.requested' && e.runId === r2));
  assert.match(q.data.description, /# Plano\n1\. Ler/); assert.match(q.data.description, /apagar a pasta/);
});

// ---------- Alta 3: confiança no caminho real da conversa ----------
test('A3 trocar a pasta do cadastro não passa a confiança para a conversa antiga', async () => {
  const a = await subir(), A = pasta('a3A'), B = pasta('a3B');
  const pf = (await a.api('GET', '/providers')).j.providers[0].profiles[0], pj = (await a.api('POST', '/projects', { cwd: A })).j; // A nunca foi confirmada
  const s = (await a.api('POST', '/sessions', { projectId: pj.id, participants: [{ profileId: pf.id }] })).j;
  const p2 = (await a.api('PATCH', '/projects/' + pj.id, { revision: pj.revision, cwd: B, trusted: true })).j; assert.equal(p2.trusted, true);
  const r = await enviar(a, s, 'oi'); assert.equal(r.s, 409, r.t); assert.equal(r.j.erro.code, 'folder_untrusted');
  assert.ok(r.j.erro.message.includes(A)); assert.equal(r.j.erro.message.includes(B), false);
  const u = '/sessions/' + s.id + '/trust', participantId = s.participants[0].id;
  assert.equal((await a.api('POST', u, { participantId, cwd: B })).j.erro.code, 'trust_mismatch');
  assert.equal((await enviar(a, s, 'oi')).s, 409);
  assert.equal((await a.api('POST', u, { participantId, cwd: A })).s, 200);
  await fimDe(a, s, await run1(a, s, 'oi'));
  assert.equal(log(a).find((x) => x.ev === 'abriu' && x.argv.some((y) => y.startsWith('--session-id='))).cwd.toLowerCase(), A.toLowerCase());
  // tirar a confiança do cadastro (que hoje aponta para B) não muda A; confirmar a de B não vale para A
  const s2 = (await a.api('POST', '/sessions', { projectId: pj.id, participants: [{ profileId: pf.id }] })).j;
  assert.equal(s2.cwd, B); await a.api('PATCH', '/projects/' + pj.id, { revision: p2.revision, trusted: false });
  assert.equal((await enviar(a, s2, 'oi')).j.erro.code, 'folder_untrusted');
});
test('A3 pasta trocada por atalho: a conversa nova trabalha em outro lugar e pede confirmação dele', async () => {
  const a = await subir(), P = pasta('a3P'), outra = pasta('a3Outra');
  const pf = (await a.api('GET', '/providers')).j.providers[0].profiles[0], pj = (await a.api('POST', '/projects', { cwd: P, trusted: true })).j;
  fs.renameSync(P, P + '-guardada'); fs.symlinkSync(outra, P, 'junction');
  const s = (await a.api('POST', '/sessions', { projectId: pj.id, participants: [{ profileId: pf.id }] })).j; assert.equal(s.cwd, outra);
  const r = await enviar(a, s, 'oi'); assert.equal(r.j.erro && r.j.erro.code, 'folder_untrusted', r.t); assert.ok(r.j.erro.message.includes(outra));
});
test('A3 confirmar a confiança exige dizer o caminho', async () => {
  const a = await subir(), pj = (await a.api('POST', '/projects', { cwd: pasta('a3D') })).j;
  assert.equal((await a.api('PATCH', '/projects/' + pj.id, { revision: pj.revision, trusted: true })).s, 400);
});

// ---------- Alta 4: disco cheio ao gravar o final ----------
function discoCheio(id) {
  const w = fs.writeSync, ctl = { cheio: true };
  fs.writeSync = (...x) => { if (ctl.cheio && Buffer.isBuffer(x[1]) && x[1].includes(id) && x[1].includes('"run.state"') && /"status":"(completed|failed|cancelled|interrupted)"/.test(x[1])) throw Object.assign(new Error('cheio'), { code: 'ENOSPC' }); return w(...x); };
  aoFim(() => { fs.writeSync = w; });
  return ctl;
}
const metaNoDisco = (a, s) => JSON.parse(fs.readFileSync(path.join(a.dir, 'v1', 'conversations', s.id, 'meta.json'), 'utf8'));
test('A4 ENOSPC no evento final: a marca fica, a tela é avisada e o reinício fecha o turno', async () => {
  let a = await subir({ prazos: { regravar: 100 } }); const { s } = await conversa(a), o = ouvir(a, s); await ate(() => o.s);
  const ctl = discoCheio(s.id), r = await run1(a, s, 'eco texto');
  await ate(async () => (await hist(a, s)).some((e) => e.type === 'message.final'));
  await ate(async () => !(await a.api('GET', '/sessions/' + s.id)).j.activeRuns.length);
  assert.deepEqual(metaNoDisco(a, s).pendingRuns, [r]);
  await ate(() => /event: disk/.test(o.bruto));
  const d = (await a.api('GET', '/sessions/' + s.id)).j; assert.equal(d.session.unsaved, true); assert.deepEqual(d.unsavedRuns, [r]);
  assert.equal((await enviar(a, s, 'outra')).j.erro.code, 'disk_error'); // não empilha turno novo em cima
  assert.equal((await a.api('GET', '/backup')).s, 503);
  await a.fechar(); assert.deepEqual(metaNoDisco(a, s).pendingRuns, [r]);
  a = await subir({ raiz: a.raiz, prazos: { regravar: 100 } }); // ainda cheio: continua marcado e avisado
  assert.equal((await a.api('GET', '/sessions/' + s.id)).j.session.unsaved, true);
  await a.fechar(); ctl.cheio = false; a = await subir({ raiz: a.raiz });
  const f = (await hist(a, s)).filter((e) => e.type === 'run.state' && e.runId === r); assert.equal(f[f.length - 1].data.status, 'interrupted');
  assert.deepEqual(metaNoDisco(a, s).pendingRuns, []); assert.equal((await a.api('GET', '/sessions/' + s.id)).j.session.unsaved, false);
});
test('A4 o espaço volta: grava sozinho o final verdadeiro, uma vez só', async () => {
  const a = await subir({ prazos: { regravar: 100 } }), { s } = await conversa(a), o = ouvir(a, s); await ate(() => o.s);
  const ctl = discoCheio(s.id), r = await run1(a, s, 'eco texto');
  await ate(() => /event: disk/.test(o.bruto)); await ate(async () => !(await a.api('GET', '/sessions/' + s.id)).j.activeRuns.length);
  await espera(300); ctl.cheio = false;
  assert.equal((await fimDe(a, s, r)).data.status, 'completed'); await ate(() => o.ev.some((e) => e.data.status === 'completed'));
  await espera(300); assert.equal((await hist(a, s)).filter((e) => e.type === 'run.state' && e.data.status === 'completed').length, 1);
  assert.deepEqual(metaNoDisco(a, s).pendingRuns, []);
  assert.equal((await fimDe(a, s, await run1(a, s, 'eco dois'))).data.status, 'completed');
});
test('A4 falha só no fsync do final: a tela ainda recebe o final quando o disco volta', async () => {
  const a = await subir({ prazos: { regravar: 100 } }), { s } = await conversa(a), o = ouvir(a, s); await ate(() => o.s);
  const w = fs.writeSync, f = fs.fsyncSync; let cheio = true, final = false;
  fs.writeSync = (...x) => { if (Buffer.isBuffer(x[1])) final = x[1].includes(s.id) && /"type":"run.state".*"status":"completed"/.test(x[1]); return w(...x); };
  fs.fsyncSync = (fd) => { if (cheio && final) { final = false; throw Object.assign(new Error('cheio'), { code: 'ENOSPC' }); } return f(fd); };
  aoFim(() => { fs.writeSync = w; fs.fsyncSync = f; });
  const r = await run1(a, s, 'eco texto');
  await ate(() => /event: disk/.test(o.bruto)); await espera(300); cheio = false;
  await ate(() => o.ev.some((e) => e.type === 'run.state' && e.data.status === 'completed'));
  assert.equal((await hist(a, s)).filter((e) => e.type === 'run.state' && e.data.status === 'completed').length, 1);
  assert.equal((await fimDe(a, s, r)).data.status, 'completed');
});
test('A4 falha ao vencer a aprovação ou ao gravar o erro também mantém a marca', async () => {
  const a = await subir({ prazos: { regravar: 100 } }), { s } = await conversa(a, pasta('a4c')), w = fs.writeSync; let cheio = true;
  const r = await run1(a, s, 'ferramenta'); await aprov(a, s);
  fs.writeSync = (...x) => { if (cheio && Buffer.isBuffer(x[1]) && x[1].includes('approval.resolved')) throw Object.assign(new Error('cheio'), { code: 'ENOSPC' }); return w(...x); };
  aoFim(() => { fs.writeSync = w; });
  await a.api('POST', '/sessions/' + s.id + '/cancel'); await ate(async () => !(await a.api('GET', '/sessions/' + s.id)).j.activeRuns.length);
  assert.deepEqual(metaNoDisco(a, s).pendingRuns, [r]); cheio = false;
  await fimDe(a, s, r); const h = await hist(a, s);
  assert.equal(h.filter((e) => e.type === 'approval.resolved').length, 1); assert.equal(h.filter((e) => e.type === 'run.state' && ['cancelled', 'interrupted'].includes(e.data.status)).length, 1);
});

// ---------- Alta 5: fechar só depois da saída confirmada ----------
test('A5 close com prazo mínimo só volta com todos os programas (e netos) fora', async () => {
  const a = await subir(); const L = [];
  for (let i = 0; i < 3; i++) { const { s } = await conversa(a, pasta('a5-' + i)); await run1(a, s, 'trava'); L.push(s); }
  await ate(() => log(a).filter((x) => x.ev === 'neto').length === 3);
  const pids = log(a).filter((x) => x.ev === 'abriu' || x.ev === 'neto').map((x) => x.pid);
  const r = await a.fechar(1);
  assert.deepEqual(pids.filter(vivo), []); assert.deepEqual(r, { ok: true, vivos: [] });
});
test('A5 close espera a abertura em andamento e fecha o que ela abriu', async () => {
  const eventos = []; let solta; const demora = new Promise((ok) => { solta = ok; });
  const falso = { id: 'claude', label: 'Falso', modes: [], capabilities: {}, probe: async () => ({ exe: {}, status: 'ready', conta: 'c', installationId: 'i', version: '1' }), catalogo: async () => ({}), conferir() {},
    open: async () => { eventos.push('abrindo'); await demora; eventos.push('abriu'); let ok; const fim = new Promise((x) => { ok = x; }); return { fim, saida: fim, prompt() { eventos.push('prompt'); }, close: async () => { await espera(150); eventos.push('fechou'); ok({ status: 'interrupted' }); }, cancel: async () => {}, matarJa() {} }; } };
  const a = await subir({ providers: [falso] }), { s } = await conversa(a); await run1(a, s, 'oi'); await ate(() => eventos.includes('abrindo'));
  setTimeout(solta, 400); await a.fechar(3000);
  assert.deepEqual(eventos, ['abrindo', 'abriu', 'fechou']);
});
test('A5 close no meio da consulta e do catálogo: nada fica vivo e nada abre depois', async () => {
  const a = await subir(), { s } = await conversa(a); estado(a, { lento: 5000 });
  a.api('GET', '/providers?refresh=1').catch(() => {}); await enviar(a, s, 'oi');
  await ate(() => log(a).some((x) => x.ev === 'consulta'));
  const r = await a.fechar(1), pids = log(a).map((x) => x.pid).filter(Boolean);
  assert.deepEqual(pids.filter(vivo), []); assert.equal(r.ok, true);
  const n = log(a).length; await espera(300); assert.equal(log(a).length, n);
  const b = await subir(); estado(b, { mudo: true }); await b.api('GET', '/providers'); const pf = (await b.api('GET', '/providers')).j.providers[0].profiles[0];
  b.api('GET', '/providers/claude/profiles/' + pf.id + '/options').catch(() => {}); await ate(() => log(b).some((x) => x.ev === 'abriu'));
  await b.fechar(1); assert.deepEqual(log(b).map((x) => x.pid).filter((x) => x && vivo(x)), []);
});
test('A5 fechar duas vezes: as duas esperam o mesmo fim', async () => {
  const a = await subir(), { s } = await conversa(a); await run1(a, s, 'trava'); await ate(() => log(a).some((x) => x.ev === 'neto'));
  const pids = log(a).filter((x) => x.pid).map((x) => x.pid), um = a.chat.close(3000); await a.chat.close(3000);
  assert.deepEqual(pids.filter(vivo), []); await um;
});
test('A5 suíte que falha no meio não fica aberta', async () => {
  const f = path.join(BASE, 'falha.test.js'), ap = JSON.stringify(path.join(__dirname, 'apoio.js'));
  fs.writeFileSync(f, `const { test } = require('node:test'); const A = require(${ap}); test('x', async () => { const a = await A.subir(), { s } = await A.conversa(a); A.ouvir(a, s); await A.enviar(a, s, 'trava'); await A.ate(() => A.log(a).some((x) => x.ev === 'neto')); console.log('PIDS ' + A.log(a).filter((x) => x.pid).map((x) => x.pid).join(',')); throw new Error('de propósito'); });`);
  const env = Object.assign({}, process.env); delete env.NODE_TEST_CONTEXT;
  const ch = cp.spawn(process.execPath, ['--test-reporter=tap', f], { env, windowsHide: true }); let out = ''; ch.stdout.on('data', (c) => { out += c; }); ch.stderr.on('data', (c) => { out += c; });
  const saiu = new Promise((ok) => ch.on('close', ok)); aoFim(() => { if (ch.exitCode === null) cp.spawnSync('taskkill', ['/PID', String(ch.pid), '/T', '/F']); });
  assert.notEqual(await Promise.race([saiu, new Promise((ok) => setTimeout(ok, 45000, 'preso').unref())]), 'preso', out);
  assert.match(out, /de propósito/); assert.deepEqual(out.match(/PIDS ([\d,]+)/)[1].split(',').map(Number).filter(vivo), []);
});

// ---------- Média 6: trava ----------
function donoVivo(dir) {
  const ch = cp.spawn(process.execPath, ['-e', `const s=require(${JSON.stringify(path.join(__dirname, '../../chat/store.js'))})(${JSON.stringify(dir)});s.abrir();console.log('ok');setInterval(()=>{},1000)`], { windowsHide: true });
  const fim = new Promise((ok) => ch.on('close', ok)); aoFim(async () => { ch.kill(); await fim; });
  return new Promise((ok) => ch.stdout.once('data', () => ok({ ch, matar: async () => { ch.kill('SIGKILL'); await fim; } })));
}
test('M6 dono vivo mas sem sinal há 10 minutos não perde a trava; quando termina, ela é recuperada', async () => {
  const d = path.join(BASE, 'm6a'), dono = await donoVivo(d), f = path.join(d, 'v1', 'lock.json'), velho = new Date(Date.now() - 10 * 60e3);
  fs.utimesSync(f, velho, velho); const antes = fs.readFileSync(f, 'utf8'), b = createStore(d); aoFim(() => b.fechar());
  assert.throws(() => b.abrir(), (e) => e.code === 'store_locked'); assert.equal(fs.readFileSync(f, 'utf8'), antes);
  await dono.matar(); b.abrir(); assert.equal(b.aberto, true);
});
test('M6 trava antiga de um processo que ainda existe, sem outra prova, é respeitada', () => {
  const d = path.join(BASE, 'm6b'), f = path.join(d, 'v1', 'lock.json'); fs.mkdirSync(path.join(d, 'v1'), { recursive: true });
  fs.writeFileSync(f, JSON.stringify({ pid: process.ppid, nonce: 'outro' })); const velho = new Date(Date.now() - 3600e3); fs.utimesSync(f, velho, velho);
  const b = createStore(d); aoFim(() => b.fechar()); assert.throws(() => b.abrir(), (e) => e.code === 'store_locked');
});
test('M6 número de processo reaproveitado não prende o chat para sempre', { skip: process.platform === 'linux' && 'no Linux a prova é a hora de nascimento do processo' }, async () => {
  const d = path.join(BASE, 'm6c'), dono = await donoVivo(d), f = path.join(d, 'v1', 'lock.json'); await dono.matar();
  fs.writeFileSync(f, JSON.stringify(Object.assign(JSON.parse(fs.readFileSync(f, 'utf8')), { pid: process.ppid })));
  const b = createStore(d); aoFim(() => b.fechar()); b.abrir(); assert.equal(b.aberto, true);
});
test('M6 quem perdeu a trava não grava cadastro, perfil, conversa, importação, lixeira nem conserta diário', () => {
  const d = path.join(BASE, 'm6d'), s = createStore(d); aoFim(() => s.fechar()); s.abrir();
  const m = (id) => ({ id, projectId: uuid(), cwd: BASE, title: 'x', state: 'active', revision: 1, participants: [], pendingRuns: [] }), a = m(uuid()), b = m(uuid());
  s.criar(a); s.criar(b); fs.appendFileSync(path.join(d, 'v1', 'conversations', b.id, 'events.ndjson'), '{"cortada');
  fs.writeFileSync(path.join(d, 'v1', 'lock.json'), JSON.stringify({ pid: process.ppid, nonce: 'outro' }));
  const foto = () => { const L = []; const anda = (p) => { for (const e of fs.readdirSync(p, { withFileTypes: true })) { const f = path.join(p, e.name); if (e.isDirectory()) { L.push(f); anda(f); } else L.push(f + '=' + fs.readFileSync(f, 'utf8')); } }; anda(path.join(d, 'v1')); return L.sort().join('\n'); };
  const antes = foto(), id = uuid();
  const casos = { projeto: () => s.salvarProjeto({ id, cwd: BASE }), perfil: () => s.salvarPerfil({ id }), manifesto: () => s.salvarMeta(Object.assign({}, a, { title: 'outro' })), criar: () => s.criar(m(id)), importar: () => s.importar(m(id), []), lixeira: () => s.mudarEstado(a.id, 'trashed'), evento: () => s.gravarEvento(a.id, { type: 'session.changed', data: {} }), conta: () => s.marcaConta('x') };
  for (const [n, fn] of Object.entries(casos)) assert.throws(fn, (e) => e.code === 'store_locked', n);
  s.conversa(b.id); // ler pode; consertar, não
  assert.equal(foto(), antes); assert.equal(a.state, 'active');
});

// ---------- Média 7: backup que sempre volta ----------
test('M7 backup maior que o limite sai em partes, e todas voltam', async () => {
  const lim = { backup: 40000 }, a = await subir({ limites: lim }), L = [];
  for (let i = 0; i < 3; i++) { const { s } = await conversa(a, pasta('m7-' + i)); await fimDe(a, s, await run1(a, s, 'eco ' + i + 'y'.repeat(9000))); L.push(s); }
  const semConversa = (await a.api('POST', '/projects', { cwd: pasta('m7-vazia'), trusted: true })).j;
  const pl = (await a.api('GET', '/backup/plan')).j; assert.ok(pl && pl.parts.length > 1, JSON.stringify(pl)); assert.equal(pl.leftCount, 0);
  assert.equal((await a.api('GET', '/backup')).j.erro.code, 'backup_parts');
  const b = await subir({ limites: lim }); let total = 0;
  for (let k = 1; k <= pl.parts.length; k++) {
    const t = (await a.api('GET', '/backup?plan=' + pl.nonce + '&part=' + k)).t; assert.ok(Buffer.byteLength(t) <= lim.backup, String(Buffer.byteLength(t)));
    const p = await b.cru('POST', '/backup/preview', { headers: b.cab(), corpo: t }); assert.equal(p.s, 200, p.t); assert.equal(p.j.invalidas, 0); assert.equal(p.j.conflitos.length, 0);
    total += (await b.api('POST', '/backup/import', { nonce: p.j.nonce })).j.importadas;
  }
  assert.equal(total, 3);
  for (const s of L) assert.deepEqual((await hist(b, s)).map((e) => e.data), (await hist(a, s)).map((e) => e.data));
  assert.ok((await b.api('GET', '/projects')).j.items.some((p) => p.id === semConversa.id));
});
test('M7 conversa que sozinha passa do limite é avisada pelo nome, e o resto do backup volta', async () => {
  const lim = { backup: 30000 }, a = await subir({ limites: lim }), { s } = await conversa(a, pasta('m7g')), { s: s2 } = await conversa(a, pasta('m7p'));
  await fimDe(a, s, await run1(a, s, 'eco ' + 'z'.repeat(20000))); await fimDe(a, s2, await run1(a, s2, 'eco pequena'));
  const pl = (await a.api('GET', '/backup/plan')).j; assert.equal(pl && pl.leftCount, 1); assert.match(pl.left[0].title, /^eco zzz/); assert.equal(pl.left[0].reason, 'too_large');
  assert.equal((await a.api('GET', '/backup')).s, 409); // nunca entrega um arquivo incompleto em silêncio
  const b = await subir({ limites: lim }), p = (await b.cru('POST', '/backup/preview', { headers: b.cab(), corpo: (await a.api('GET', '/backup?plan=' + pl.nonce + '&part=1')).t })).j;
  assert.deepEqual([p.novas, p.invalidas], [1, 0]);
});
test('M7 cadastro de pasta ilegível não tira a conversa do backup', async () => {
  let a = await subir(); const { s, pj } = await conversa(a, pasta('m7i')); await fimDe(a, s, await run1(a, s, 'oi')); await a.fechar();
  fs.writeFileSync(path.join(a.dir, 'v1', 'projects', pj.id + '.json'), '{estragado'); a = await subir({ raiz: a.raiz });
  const b = await subir(), p = (await b.cru('POST', '/backup/preview', { headers: b.cab(), corpo: (await a.api('GET', '/backup')).t })).j;
  assert.deepEqual([p.novas, p.invalidas], [1, 0]);
});
