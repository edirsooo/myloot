'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { PASTA, subir, conversa, enviar, hist, fimDe, aprov, ate, log, estado, uuid, vivo, aoFim } = require('./apoio');

const cfg = (a, values) => fs.writeFileSync(path.join(a.falso, 'rpc-estado.json'), JSON.stringify(values));
const rpcLog = (a) => fs.readFileSync(path.join(a.falso, 'rpc-log.ndjson'), 'utf8').trim().split('\n').map(JSON.parse);
const provider = async (a, id) => (await a.api('GET', '/providers?refresh=1')).j.providers.find((x) => x.id === id);
const session = async (a, s) => (await a.api('GET', '/sessions/' + s.id)).j.session;
const participante = async (a, s) => (await session(a, s)).participants[0];
const altera = async (a, s, attrs) => {
  const atual = await session(a, s);
  return a.api('PATCH', '/sessions/' + s.id, { revision: atual.revision, participants: [{ id: atual.participants[0].id, ...attrs }] });
};
async function criar(a, tool, attrs = {}) {
  const pf = (await provider(a, tool)).profiles[0];
  const p = (await a.api('POST', '/projects', { cwd: PASTA, trusted: true })).j;
  const r = await a.api('POST', '/sessions', { projectId: p.id, participants: [{ profileId: pf.id, ...attrs }] });
  assert.equal(r.s, 201, r.t);
  return r.j;
}
async function envia(a, s, t) {
  const r = await enviar(a, s, t);
  assert.equal(r.s, 202, r.t);
  return r.j.runs[0].id;
}
const resultado = async (a, s, t) => (await fimDe(a, s, await envia(a, s, t))).data.status;

test('Codex exige revisor humano e sandbox integral antes do primeiro turno', async () => {
  const a = await subir({ rpc: true });
  const s = await criar(a, 'codex', { modeId: 'workspace-write' });
  for (const state of [
    { reviewerRetornado: 'auto_review' },
    { sandbox: { writableRoots: [PASTA], networkAccess: true } },
    { sandbox: { novaPermissao: true } },
    { rebaixa: true },
  ]) {
    cfg(a, state);
    assert.equal(await resultado(a, s, 'teste'), 'failed');
    assert.equal((await participante(a, s)).started, false);
  }
  assert.equal(rpcLog(a).some((e) => e.event === 'start' || e.event === 'thread/resume'), false);
  cfg(a, { reviewer: 'auto_review', recusaTurno: true });
  assert.equal(await resultado(a, s, 'recusa anterior ao início'), 'failed');
  assert.equal((await participante(a, s)).started, false);
  cfg(a, { reviewer: 'auto_review' });
  assert.equal(await resultado(a, s, 'primeira resposta'), 'completed');
  assert.equal((await altera(a, s, { modeId: null })).j.erro.code, 'native_default_requires_new');
  assert.equal(await resultado(a, s, 'segunda resposta'), 'completed');
  for (const e of rpcLog(a).filter((e) => ['thread/start', 'thread/resume'].includes(e.event))) {
    assert.equal(e.reviewer, 'user');
    assert.deepEqual(e.config, { 'sandbox_workspace_write.writable_roots': [], 'sandbox_workspace_write.network_access': false });
  }
  cfg(a, { reviewerRetornado: 'auto_review' });
  assert.equal(await resultado(a, s, 'retomada com revisor divergente'), 'failed');
  assert.equal(rpcLog(a).filter((e) => e.event === 'start').length, 2);
  const vinculado = await participante(a, s);
  cfg(a, { sidFixo: vinculado.nativeSessionId });
  const duplicado = await criar(a, 'codex');
  assert.equal(await resultado(a, duplicado, 'código duplicado'), 'failed');
  assert.equal((await participante(a, duplicado)).started, false);
  cfg(a, {});
  assert.equal(await resultado(a, duplicado, 'novo código'), 'completed');
});

test('backup preserva leitura e perfil ilegível pode ser religado', async () => {
  let a = await subir({ rpc: true });
  const s = await criar(a, 'codex', { modeId: 'read-only' });
  assert.equal(await resultado(a, s, 'antes do backup'), 'completed');
  const herdado = await criar(a, 'codex');
  cfg(a, { rebaixa: true, defaultPolicy: 'never' });
  assert.equal(await resultado(a, herdado, 'padrão de leitura'), 'completed');
  const bk = await a.api('GET', '/backup');
  assert.equal(bk.j.conversations.find((x) => x.meta.id === herdado.id).meta.participants[0].modeId, 'read-only');
  cfg(a, {});
  await a.fechar();
  const dir = path.join(a.dir, 'v1', 'profiles');
  for (const f of fs.readdirSync(dir)) fs.writeFileSync(path.join(dir, f), '{');
  a = await subir({ rpc: true, raiz: a.raiz });
  assert.equal((await participante(a, s)).profileId, null);
  const pf = (await provider(a, 'codex')).profiles[0];
  assert.equal((await altera(a, s, { profileId: pf.id })).s, 200);
  assert.equal((await participante(a, s)).modeId, 'read-only');
  assert.equal(await resultado(a, s, 'depois de religar'), 'completed');

  const b = await subir({ rpc: true });
  const novo = (await provider(b, 'codex')).profiles[0];
  const preview = await b.cru('POST', '/backup/preview', { headers: b.cab(), corpo: bk.t });
  assert.equal(preview.s, 200, preview.t);
  assert.equal((await b.api('POST', '/backup/import', { nonce: preview.j.nonce })).s, 200);
  assert.equal((await altera(b, s, { profileId: novo.id })).s, 200);
  assert.equal((await participante(b, s)).modeId, 'read-only');
});

test('muda de workspace do Codex com mesmo e-mail e o turno não sai', async () => {
  const a = await subir({ rpc: true });
  cfg(a, { workspaceName: 'Time A' });
  const s = await criar(a, 'codex');
  assert.equal(await resultado(a, s, 'primeiro'), 'completed');
  cfg(a, { workspaceName: 'Time B' });
  assert.equal(await resultado(a, s, 'segundo'), 'failed');
  assert.equal((await hist(a, s)).findLast((e) => e.type === 'run.error').data.code, 'account_changed');
  assert.equal(rpcLog(a).filter((e) => e.event === 'start').length, 1);
});

test('perfil extra migra inteiro para fora dos dados, incluindo arquivo de login', async () => {
  const a = await subir({ rpc: true });
  await provider(a, 'codex');
  const pf = (await a.api('POST', '/profiles', { provider: 'codex', label: 'Teste migração' })).j;
  const antigo = path.join(a.dir, 'v1', 'codex-perfis', path.basename(pf.home));
  fs.mkdirSync(path.dirname(antigo), { recursive: true });
  fs.renameSync(pf.home, antigo);
  fs.writeFileSync(path.join(antigo, 'auth.json'), '{"inventado":true}');
  await provider(a, 'codex');
  assert.equal(fs.existsSync(antigo), false);
  assert.ok(path.relative(a.raiz, pf.home).startsWith('..' + path.sep));
  assert.equal(fs.readFileSync(path.join(pf.home, 'auth.json'), 'utf8'), '{"inventado":true}');
});

test('Antigravity lista vazia mantém login em aberto, nega edição incompleta e revisa novo conteúdo', async () => {
  const a = await subir({ rpc: true });
  assert.equal((await provider(a, 'antigravity')).status, 'unknown');
  const s = await criar(a, 'antigravity');
  const semDiff = await envia(a, s, 'aprovação edição sem detalhes');
  const pedido = (await aprov(a, s)).data;
  assert.deepEqual(pedido.options.map((d) => d.id), ['deny']);
  assert.equal((await a.api('POST', '/sessions/' + s.id + '/approvals/' + pedido.approvalId, { decisionId: 'deny' })).s, 200);
  await fimDe(a, s, semDiff);
  const r = await envia(a, s, 'aprovação edição com atualização');
  const pedidos = await ate(async () => {
    const found = (await hist(a, s)).filter((e) => e.runId === r && e.type === 'approval.requested');
    return found.length === 2 && found.map((e) => e.data);
  });
  assert.deepEqual(pedidos[0].options.map((d) => d.id), ['deny']);
  assert.deepEqual(pedidos[1].options.map((d) => d.id), ['allow', 'deny']);
  for (const code of ['U+3164', 'U+115F', 'U+034F', 'U+FFA0']) assert.ok(pedidos[1].description.includes(code));
  assert.ok(pedidos[1].description.includes('CONTEÚDO NOVO'));
  const decide = (id, decisionId) => a.api('POST', '/sessions/' + s.id + '/approvals/' + id, { decisionId });
  assert.equal((await decide(pedidos[0].approvalId, 'allow')).s, 409);
  assert.equal((await decide(pedidos[1].approvalId, 'allow')).s, 200);
  await fimDe(a, s, r);
});

test('Claude e Antigravity interrompem permissões ampliadas e Claude orienta quando falta identidade', async () => {
  const a = await subir({ rpc: true });
  const c = (await conversa(a, PASTA, { modeId: 'plan' })).s;
  estado(a, { modoReal: 'bypassPermissions' });
  assert.equal(await resultado(a, c, 'eco sem publicar'), 'failed');
  assert.equal((await hist(a, c)).findLast((e) => e.type === 'run.error').data.code, 'permission_unsupported');
  estado(a, { semIdentidade: true });
  assert.equal(await resultado(a, c, 'sem login identificável'), 'failed');
  const outro = (await conversa(a, PASTA)).s;
  assert.equal(await resultado(a, outro, 'sem identidade'), 'failed');
  assert.equal((await hist(a, outro)).findLast((e) => e.type === 'run.error').data.code, 'account_identity_missing');

  const s = await criar(a, 'antigravity');
  const options = await a.api('POST', '/sessions/' + s.id + '/participants/' + s.participants[0].id + '/options', {});
  assert.equal(options.s, 200, options.t);
  assert.equal((await altera(a, s, { modeId: 'plan' })).s, 200);
  assert.equal(await resultado(a, s, 'modo muda'), 'failed');
  assert.equal((await hist(a, s)).findLast((e) => e.type === 'run.error').data.code, 'permission_unsupported');
});

for (const agente of ['codex', 'antigravity']) test(agente + ' encerra netos com ou sem a saída herdada e libera a pasta', async () => {
  const a = await subir({ rpc: true });
  const s = await criar(a, agente);
  for (const [i, txt] of ['neto', 'neto solto'].entries()) {
    assert.equal(await resultado(a, s, txt), 'completed');
    const g = rpcLog(a).filter((e) => e.event === 'neto')[i].pid;
    aoFim(() => { if (vivo(g)) process.kill(g); });
    await ate(() => !vivo(g), 8000);
  }
  assert.equal(await resultado(a, s, 'pasta livre'), 'completed');
});

test('falha de fsync e truncate deixa o mesmo código ser aceito uma vez após recuperar', async () => {
  const a = await subir();
  const s = (await conversa(a)).s;
  assert.equal(await resultado(a, s, 'primeiro'), 'completed');
  const f = path.join(a.dir, 'v1', 'conversations', s.id, 'events.ndjson');
  const antes = fs.statSync(f).size, sync = fs.fsyncSync, truncate = fs.truncateSync, ftruncate = fs.ftruncateSync;
  const id = uuid();
  fs.fsyncSync = (fd) => {
    if (fs.fstatSync(fd).size > antes) throw Object.assign(new Error('erro simulado'), { code: 'EIO' });
    return sync(fd);
  };
  fs.ftruncateSync = fs.truncateSync = () => { throw new Error('erro simulado'); };
  try {
    assert.equal((await enviar(a, s, 'segundo', id)).s, 503);
    assert.equal((await enviar(a, s, 'segundo', id)).s, 503);
  } finally {
    fs.fsyncSync = sync;
    fs.truncateSync = truncate;
    fs.ftruncateSync = ftruncate;
  }
  const r = await enviar(a, s, 'segundo', id);
  assert.equal(r.s, 202, r.t);
  await fimDe(a, s, r.j.runs[0].id);
  assert.equal(log(a).filter((e) => e.ev === 'mensagem').length, 2);
});

test('atualização reserva a entrada de mensagens até liberar a operação', async () => {
  const a = await subir();
  const s = (await conversa(a)).s;
  assert.equal(a.chat.bloquearAtualizacao(), true);
  assert.equal(a.chat.bloquearAtualizacao(), false);
  assert.equal((await enviar(a, s, 'durante')).j.erro.code, 'closing');
  a.chat.liberarAtualizacao();
  assert.equal(await resultado(a, s, 'depois'), 'completed');
});

test('perfil Codex acompanha o UUID ao renomear os dados e não recria pasta ausente', async () => {
  const raiz = path.join(PASTA, 'data original');
  const opts = { rpc: true, rpcInstallationKey: 'instalacao-externa-teste' };
  let a = await subir({ ...opts, raiz });
  await provider(a, 'codex');
  const pf = (await a.api('POST', '/profiles', { provider: 'codex', label: 'Renomeado' })).j;
  assert.ok(path.isAbsolute(pf.home));
  fs.writeFileSync(path.join(pf.home, 'auth.json'), 'login inventado');
  await a.fechar();
  const renomeada = raiz + ' nova';
  fs.renameSync(raiz, renomeada);
  a = await subir({ ...opts, raiz: renomeada });
  const perfil = async () => (await provider(a, 'codex')).profiles.find((p) => p.id === pf.id);
  const depois = await perfil();
  assert.equal(depois.home, pf.home);
  assert.equal(depois.status, 'ready');
  assert.equal(fs.readFileSync(path.join(pf.home, 'auth.json'), 'utf8'), 'login inventado');
  fs.renameSync(pf.home, pf.home + '.guardado');
  assert.match((await perfil()).issue, /ausente/);
  assert.equal(fs.existsSync(pf.home), false);
});

test('perfil Codex migra do diretório com hash antigo e informa conflito ou arquivo em uso', async () => {
  const a = await subir({ rpc: true, raiz: path.join(PASTA, 'dados migracao') });
  await provider(a, 'codex');
  const pf = (await a.api('POST', '/profiles', { provider: 'codex', label: 'Legado' })).j;
  const antiga = path.join(PASTA, '.myloot-codex-perfis', '1'.repeat(20), path.basename(pf.home));
  fs.mkdirSync(path.dirname(antiga), { recursive: true });
  fs.renameSync(pf.home, antiga);
  fs.writeFileSync(path.join(antiga, 'auth.json'), 'login inventado');
  const perfil = async () => (await provider(a, 'codex')).profiles.find((p) => p.id === pf.id);
  const renomear = fs.renameSync;
  fs.renameSync = (origem, destino) => {
    if (origem === antiga && destino === pf.home) throw Object.assign(new Error(), { code: 'EBUSY' });
    return renomear(origem, destino);
  };
  try {
    assert.match((await perfil()).issue, /Feche o Codex/);
    assert.ok(fs.existsSync(path.join(antiga, 'auth.json')));
  } finally { fs.renameSync = renomear; }
  // Simula a primeira tentativa de mover o perfil entre unidades.
  fs.renameSync = (origem, destino) => {
    if (origem === antiga && destino === pf.home) throw Object.assign(new Error(), { code: 'EXDEV' });
    return renomear(origem, destino);
  };
  try {
    assert.equal((await perfil()).status, 'ready');
    assert.equal(fs.readFileSync(path.join(pf.home, 'auth.json'), 'utf8'), 'login inventado');
    assert.equal(fs.readFileSync(path.join(antiga + '.migrando', 'auth.json'), 'utf8'), 'login inventado');
  } finally { fs.renameSync = renomear; }
  fs.mkdirSync(antiga);
  assert.match((await perfil()).issue, /duas pastas/);
  assert.equal(fs.readFileSync(path.join(pf.home, 'auth.json'), 'utf8'), 'login inventado');
});

test('dados por junction ou link abrem o perfil Codex', async () => {
  const real = path.join(PASTA, 'dados reais'), atalho = real + ' atalho';
  fs.mkdirSync(real);
  fs.symlinkSync(real, atalho, process.platform === 'win32' ? 'junction' : 'dir');
  const a = await subir({ rpc: true, raiz: atalho });
  await provider(a, 'codex');
  const r = await a.api('POST', '/profiles', { provider: 'codex', label: 'Pasta por atalho' });
  assert.equal(r.s, 201, r.t);
  assert.ok(fs.existsSync(r.j.home));
});

test('Codex migra marca de e-mail sem workspace para userId e exige o workspace após gravar', async () => {
  const a = await subir({ rpc: true });
  const s = await criar(a, 'codex', { modeId: 'workspace-write' });
  assert.equal(await resultado(a, s, 'primeiro'), 'completed');
  const meta = () => JSON.parse(fs.readFileSync(path.join(a.dir, 'v1', 'conversations', s.id, 'meta.json'), 'utf8')).participants[0];
  const marcaAntiga = meta().accountRef;
  cfg(a, { workspaceName: 'Time A', userId: 'user-teste', sandbox: { excludeTmpdirEnvVar: true, excludeSlashTmp: true } });
  assert.equal(await resultado(a, s, 'mantém acesso'), 'completed');
  assert.notEqual(meta().accountRef, marcaAntiga);
  cfg(a, { workspaceName: 'Time A', userId: 'user-teste', email: 'mudou@exemplo.invalid' });
  assert.equal(await resultado(a, s, 'mudou o email'), 'completed');
  cfg(a, { workspaceName: 'Time B', userId: 'user-teste' });
  assert.equal(await resultado(a, s, 'bloqueia a troca'), 'failed');
  assert.equal((await hist(a, s)).findLast((e) => e.type === 'run.error').data.code, 'account_changed');
});

for (const [texto, decisao, esperado] of [
  ['plano fundo', 'allow', 'completed'],
  ['plano fundo', 'deny', 'failed'],
  ['plano fundo total', 'allow', 'failed'],
]) test('Claude controla mudança de modo em segundo plano: ' + texto + '/' + decisao, async () => {
  const a = await subir(), { s } = await conversa(a, PASTA, { modeId: 'plan' });
  const r = await envia(a, s, texto), p = (await aprov(a, s)).data;
  const resposta = await a.api('POST', '/sessions/' + s.id + '/approvals/' + p.approvalId, { decisionId: decisao });
  assert.equal(resposta.s, 200);
  assert.equal((await fimDe(a, s, r)).data.status, esperado);
  const h = await hist(a, s);
  assert.equal(h.some((e) => e.type === 'message.final' && e.data.text === 'RESULTADO FINAL'), esperado === 'completed');
  if (esperado === 'failed') assert.equal(h.findLast((e) => e.type === 'run.error').data.code, 'permission_unsupported');
});

for (const pendente of [false, true]) test('Codex apresenta o diff novo ' + (pendente ? 'com pedido aberto' : 'antes do pedido'), async () => {
  const a = await subir({ rpc: true }), s = await criar(a, 'codex');
  const r = await envia(a, s, pendente ? 'patch pendente' : 'patch antes');
  const pedidos = await ate(async () => {
    const eventos = (await hist(a, s)).filter((e) => e.runId === r && e.type === 'approval.requested');
    return eventos.length === (pendente ? 2 : 1) && eventos.map((e) => e.data);
  });
  const decide = (p) => a.api('POST', '/sessions/' + s.id + '/approvals/' + p.approvalId, { decisionId: 'allow' });
  if (pendente) {
    assert.match(pedidos[0].description, /\+ANTIGA/);
    assert.equal((await decide(pedidos[0])).s, 409);
  }
  assert.match(pedidos.at(-1).description, /\+NOVA/);
  assert.equal((await decide(pedidos.at(-1))).s, 200);
  assert.equal((await fimDe(a, s, r)).data.status, 'completed');
});

test('Windows encerra descendente de um filho observado depois que o pai dele sai', { skip: process.platform !== 'win32' }, async () => {
  const cp = require('node:child_process');
  const alheio = cp.spawn(process.execPath, ['-e', 'setTimeout(() => {}, 20000)'], { stdio: 'ignore', windowsHide: true });
  aoFim(() => alheio.kill());
  const a = await subir({ rpc: true }), s = await criar(a, 'codex');
  const r = await envia(a, s, 'neto de filho encerrado');
  const processo = await ate(() => fs.existsSync(path.join(a.falso, 'rpc-log.ndjson')) && rpcLog(a).find((e) => e.event === 'bisneto'));
  aoFim(() => { if (vivo(processo.pid)) process.kill(processo.pid); });
  assert.equal((await fimDe(a, s, r)).data.status, 'completed');
  assert.equal(vivo(processo.pai), false);
  await ate(() => !vivo(processo.pid), 8000);
  assert.equal(vivo(alheio.pid), true);
});

test('sem o vigia, a lista de processos é a reserva: falha de consulta permite fechar e a verificação é refeita', { skip: process.platform !== 'win32' }, async () => {
  for (const f of ['process', 'vigia']) delete require.cache[require.resolve('../../chat/' + f)]; // sem o vigia que outro teste ligou
  const cp = require('node:child_process'), proc = require('../../chat/process');
  const real = cp.execFile, abre = cp.spawn;
  let chamadas = 0;
  cp.spawn = (exe, ...resto) => { if (/powershell\.exe$/i.test(exe)) throw new Error('bloqueado'); return abre(exe, ...resto); };
  cp.execFile = (exe, args, opts, cb) => {
    if (!/powershell\.exe$/i.test(exe)) return real(exe, args, opts, cb);
    assert.ok(opts.timeout > 11000 && opts.timeout <= 12000, String(opts.timeout));
    const n = ++chamadas;
    queueMicrotask(() => cb(n === 2 ? new Error('ETIMEDOUT') : null, '4,0,2026-01-01T00:00:00.0000000Z\n'));
  };
  const dono = proc.grupo();
  try {
    const p = proc.abrir({ file: process.execPath, pre: ['-e', 'process.stdin.resume()'] }, [], {
      cwd: PASTA, env: process.env, dono, aoLer() {}, aoErro() {},
    });
    p.rastrearDescendentes();
    p.fecharEntrada();
    assert.equal((await p.livre).descendentesNaoConfirmados, true);
    assert.deepEqual(await dono.fechar(), { vivos: [], semVerificacao: [] });
    assert.equal(chamadas, 3);
    assert.deepEqual(await dono.fechar(), { vivos: [], semVerificacao: [] });
    assert.equal(chamadas, 3);
  } finally {
    cp.execFile = real; cp.spawn = abre;
    await dono.fechar();
  }
});
