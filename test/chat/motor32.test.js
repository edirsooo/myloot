'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), http = require('node:http');
const { BASE, PASTA, uuid, subir, conversa, enviar, estado, log, hist, fimDe, ate, aoFim } = require('./apoio');
const levar = require('../../chat/carry');

const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMBAAL9/tkAAAAASUVORK5CYII=', 'base64');
const upload = (a, nome, corpo, headers) => a.cru('POST', '/attachments?name=' + encodeURIComponent(nome), {
  headers: { ...a.cab(), 'Content-Type': 'application/octet-stream', ...headers }, corpo,
});
const pasta = () => fs.mkdtempSync(path.join(BASE, 'extra-'));
const rpcLog = (a) => (fs.existsSync(path.join(a.falso, 'rpc-log.ndjson')) ? fs.readFileSync(path.join(a.falso, 'rpc-log.ndjson'), 'utf8').trim().split('\n').map(JSON.parse) : []);
const rpcEstado = (a, v) => fs.writeFileSync(path.join(a.falso, 'rpc-estado.json'), JSON.stringify(v));
const provedores = async (a) => Object.fromEntries((await a.api('GET', '/providers')).j.providers.map((p) => [p.id, p.profiles[0]]));
const catalogo = async (a, p, refresh = '') => (await a.api('GET', '/providers/' + p.provider + '/profiles/' + p.id + '/options' + refresh)).j;
const mudar = (a, s, y) => a.api('PATCH', '/sessions/' + s.id, { revision: s.revision, participants: [y] });
const pegar = async (a, s) => (await a.api('GET', '/sessions/' + s.id)).j.session;
const post = (a, s, b) => a.api('POST', '/sessions/' + s.id + '/messages', b);
const confiar = (a, s, p, extraDirs) => a.api('POST', '/sessions/' + s.id + '/trust', { participantId: p.id, cwd: p.cwd, extraDirs });
const por = async (a, pf, props, dir = PASTA) => {
  const pj = (await a.api('POST', '/projects', { cwd: dir, trusted: true })).j;
  return a.api('POST', '/sessions', { projectId: pj.id, participants: [{ profileId: pf.id, ...props }] });
};

test('3.2 catálogo real da ferramenta, ordem, padrão, rápido, Ultracode e ausência de turno', async () => {
  const a = await subir({ rpc: true });
  estado(a, { catalogo32: true }); rpcEstado(a, { catalogo32: true });
  const pf = await provedores(a), [cl, cd, ag] = await Promise.all(Object.values(pf).map((p) => catalogo(a, p)));
  assert.equal(cl.defaultModeId, 'auto');
  assert.deepEqual(cl.inherited.speeds, ['default', 'fast']);
  assert.equal(cl.inherited.ultracode, true);
  assert.equal(cl.inherited.defaultEffort, 'medium');
  assert.equal(cl.models.find((m) => m.id === 'sonnet').defaultEffort, 'high');
  assert.deepEqual(cl.models.find((m) => m.id === 'sonnet').speeds, ['default']);
  assert.deepEqual(cl.models.find((m) => m.id === 'haiku').efforts, []);
  assert.equal(cl.models.find((m) => m.id === 'haiku').ultracode, false);
  assert.equal(cd.defaultModeId, 'workspace-write');
  assert.deepEqual(cd.inherited.efforts, ['low', 'medium', 'high', 'xhigh', 'max', 'ultra']);
  assert.deepEqual(cd.inherited.speeds, ['default', 'fast']);
  assert.equal(cd.inherited.defaultEffort, 'medium');
  assert.equal(cd.inherited.ultracode, false);
  assert.equal(cd.models.find((m) => m.id === 'gpt-6-luna').defaultEffort, 'high');
  assert.deepEqual(ag.inherited, { efforts: [], defaultEffort: null, speeds: ['default'], ultracode: false });
  assert.equal(ag.defaultModeId, null);
  assert.equal(log(a).some((x) => x.ev === 'mensagem'), false);
  assert.equal(rpcLog(a).some((x) => x.event === 'start'), false);
  estado(a, { catalogo32: true, modeloHerdado: 'claude-sonnet-5-5' });
  const herdado = (await catalogo(a, pf.claude, '?refresh=1')).inherited;
  assert.deepEqual([herdado.label, herdado.defaultEffort, herdado.speeds], ['Sonnet 5.5', 'high', ['default']]);
});

test('3.2 Claude confirma Ultracode antes do prompt e mantém nulo no disco', async () => {
  const a = await subir();
  estado(a, { catalogo32: true });
  const { s } = await conversa(a, PASTA, { modelId: 'opus', speed: 'fast', ultracode: true });
  const p = s.participants[0];
  assert.equal(p.effort, null);
  assert.equal(p.speed, 'fast');
  assert.equal(p.ultracode, true);
  const r = await enviar(a, s, 'eco ok');
  assert.equal((await fimDe(a, s, r.j.runs[0].id)).data.status, 'completed');
  const argv = log(a).find((e) => e.argv?.includes('--session-id=' + p.nativeSessionId)).argv;
  assert.ok(argv.includes('--effort=medium'));
  assert.deepEqual(JSON.parse(argv[argv.indexOf('--settings') + 1]), { fastMode: true, ultracode: true });
  assert.ok(log(a).some((x) => x.ev === 'flags' && x.id === p.nativeSessionId));
  assert.equal((await pegar(a, s)).participants[0].effort, null);
  const atualizado = await mudar(a, await pegar(a, s), { id: p.id, speed: null, ultracode: false });
  assert.deepEqual([atualizado.j.participants[0].speed, atualizado.j.participants[0].ultracode], [null, false]);
  const proxima = await enviar(a, s, 'eco padrão');
  await fimDe(a, s, proxima.j.runs[0].id);
  const args = log(a).find((e) => e.argv?.includes('--resume=' + p.nativeSessionId)).argv;
  assert.deepEqual(JSON.parse(args[args.indexOf('--settings') + 1]), { fastMode: false, ultracode: false });
});

test('3.2 Claude não promete Ultracode se a versão não foi confirmada e recusa antes de enviar quando o turno não aceita', async () => {
  const a = await subir();
  estado(a, { catalogo32: true, versao: '2.1.331' });
  const pf = (await provedores(a)).claude;
  assert.equal((await catalogo(a, pf)).inherited.ultracode, false);
  assert.equal(log(a).some((x) => x.ev === 'flags'), false);
  estado(a, { catalogo32: true, ultraNoTurno: false });
  await a.api('GET', '/providers?refresh=1');
  assert.equal((await catalogo(a, pf, '?refresh=1')).inherited.ultracode, true);
  const { s } = await conversa(a, PASTA, { ultracode: true });
  const r = await enviar(a, s, 'eco não pode enviar');
  assert.equal((await fimDe(a, s, r.j.runs[0].id)).data.status, 'failed');
  assert.equal((await hist(a, s)).find((e) => e.type === 'run.error').data.code, 'ultracode_unavailable');
  assert.equal(log(a).some((x) => x.ev === 'mensagem'), false);
});

test('3.2 pastas adicionais pedem confirmação exata, mudam marca, persistem e bloqueiam o Antigravity', async () => {
  const a = await subir({ rpc: true });
  const extra = pasta(), outra = pasta(), pf = await provedores(a);
  const { j: s, s: status } = await por(a, pf.claude, { extraDirs: ['"' + extra + '"', extra] });
  assert.equal(status, 201);
  const p = s.participants[0];
  assert.deepEqual(p.extraDirs, [extra]);
  const antes = a.chat.interno.acesso(s.id, [p.id])[0].marca;
  const negado = await enviar(a, s, 'eco p');
  assert.deepEqual([negado.s, negado.j.erro.code, negado.j.erro.folders], [409, 'folder_untrusted', [extra]]);
  assert.equal((await confiar(a, s, p)).j.erro.code, 'trust_mismatch');
  assert.equal((await confiar(a, s, p, [outra])).j.erro.code, 'trust_mismatch');
  assert.equal((await confiar(a, s, p, [extra])).s, 200);
  assert.notEqual(a.chat.interno.acesso(s.id, [p.id])[0].marca, antes);
  const r = await enviar(a, s, 'eco p');
  assert.equal((await fimDe(a, s, r.j.runs[0].id)).data.status, 'completed');
  const args = log(a).find((x) => x.argv?.includes('--session-id=' + p.nativeSessionId)).argv;
  assert.deepEqual(args.slice(args.indexOf('--add-dir') + 1), [extra]);
  const celular = a.chat.interno.enviar(s.id, { clientMessageId: uuid(), text: 'eco celular', participantIds: [p.id] }, { confere() {} });
  assert.equal((await fimDe(a, s, celular.runs[0].id)).data.status, 'completed');
  const doCelular = log(a).find((x) => x.argv?.includes('--resume=' + p.nativeSessionId)).argv;
  assert.ok(!doCelular.includes('--add-dir'));
  assert.equal(log(a).filter((x) => x.ev === 'mensagem').at(-1).t, 'eco celular');
  const nova = await mudar(a, await pegar(a, s), { id: p.id, extraDirs: [extra, outra] });
  assert.deepEqual(nova.j.participants[0].extraDirs, [extra, outra]);
  assert.deepEqual((await enviar(a, s, 'eco p')).j.erro.folders, [outra]);
  const antiga = await por(a, pf.antigravity, { extraDirs: [extra] });
  assert.equal(antiga.j.erro.code, 'extra_dirs_unsupported');
  assert.equal((await por(a, pf.claude, { extraDirs: [path.parse(extra).root] })).j.erro.code, 'invalid_path');
  assert.equal((await por(a, pf.claude, { extraDirs: [a.dir] })).j.erro.code, 'invalid_path');
  assert.equal((await por(a, pf.claude, { extraDirs: Array(9).fill(extra) })).s, 400);
  const b = await (async () => { await a.fechar(); return subir({ raiz: a.raiz, rpc: true }); })();
  assert.deepEqual((await pegar(b, s)).participants[0].extraDirs, [extra, outra]);
});

test('Vídeo: Codex herdado só acrescenta a revisão às pastas graváveis', async () => {
  const revisao = pasta(), extra = pasta();
  const a = await subir({ rpc: true, videoEdicao: { pastaDoTurno: () => revisao } });
  rpcEstado(a, { catalogo32: true });
  const { j: s } = await por(a, (await provedores(a)).codex, { extraDirs: [extra] });
  assert.equal((await confiar(a, s, s.participants[0], [extra])).s, 200);
  const r = await enviar(a, s, 'Editar vídeo');
  assert.equal((await fimDe(a, s, r.j.runs[0].id)).data.status, 'completed');
  assert.deepEqual(rpcLog(a).find((x) => x.event === 'start').sandboxPolicy.writableRoots, [revisao]);
});

test('3.2 Codex confere extraDirs no sandbox, envia localImage e seleciona a velocidade por turno', async () => {
  const a = await subir({ rpc: true });
  rpcEstado(a, { catalogo32: true });
  const pf = (await provedores(a)).codex, extra = pasta();
  const { j: s, s: status } = await por(a, pf, { modelId: 'gpt-6.2-sol', modeId: 'workspace-write', effort: 'ultra', speed: 'fast', extraDirs: [extra] });
  assert.equal(status, 201);
  const p = s.participants[0];
  assert.equal((await confiar(a, s, p, [extra])).s, 200);
  const { j: arq } = await upload(a, 'referência.png', png);
  const r = await post(a, s, { clientMessageId: uuid(), text: 'Veja a imagem', attachments: [arq.id] });
  assert.equal((await fimDe(a, s, r.j.runs[0].id)).data.status, 'completed');
  const L = rpcLog(a), config = L.find((x) => x.event === 'thread/start').config;
  assert.deepEqual(config['sandbox_workspace_write.writable_roots'], []);
  assert.equal(config['sandbox_workspace_write.network_access'], false);
  const t = L.find((x) => x.event === 'start');
  assert.deepEqual(t.sandboxPolicy, { type: 'workspaceWrite', writableRoots: [extra], networkAccess: false, excludeTmpdirEnvVar: false, excludeSlashTmp: false });
  assert.equal(t.effort, 'ultra');
  assert.equal(t.serviceTierForTurn, 'priority');
  const caminho = path.join(a.dir, 'anexos', arq.id, arq.name);
  assert.ok(t.text.includes(JSON.stringify(caminho)));
  assert.deepEqual(t.input.slice(1), [{ type: 'localImage', path: caminho }]);
  await mudar(a, await pegar(a, s), { id: p.id, speed: null, effort: null });
  const r2 = await enviar(a, s, 'Padrão');
  await fimDe(a, s, r2.j.runs[0].id);
  assert.equal(rpcLog(a).filter((x) => x.event === 'start').at(-1).serviceTierForTurn, 'default');
  assert.equal(rpcLog(a).filter((x) => x.event === 'start').at(-1).effort, 'medium');
  assert.equal((await pegar(a, s)).participants[0].effort, null);
  rpcEstado(a, { catalogo32: true, sandbox: { writableRoots: [extra, pasta()] } });
  const r3 = await enviar(a, s, 'Erro de sandbox');
  assert.equal((await fimDe(a, s, r3.j.runs[0].id)).data.status, 'failed');
  assert.equal((await hist(a, s)).find((e) => e.type === 'run.error' && e.runId === r3.j.runs[0].id).data.code, 'permission_unsupported');
});

test('3.2 anexo cru com tamanho limitado, nome seguro, download autorizado e recusa de links', async () => {
  const a = await subir({ limites: { attachment: 128 } });
  assert.equal((await upload(a, 'x.txt', 'x', { Origin: 'https://outro.invalid' })).j.erro.code, 'forbidden_origin');
  assert.equal((await upload(a, 'x.txt', 'x', { 'X-MyLoot-Chat-Token': 'bad' })).s, 401);
  assert.equal((await upload(a, 'x.txt', 'x', { 'Content-Encoding': 'gzip' })).s, 400);
  const r = await upload(a, '../pasta\\ＣＯＭ¹.évil', '<html>teste</html>');
  assert.equal(r.s, 201, r.t);
  assert.equal(r.j.name, 'arquivo-COM1.évil');
  const { id } = r.j;
  const baixa = await a.api('GET', '/attachments/' + id);
  assert.equal(baixa.t, '<html>teste</html>');
  assert.equal(baixa.h['content-type'], 'application/octet-stream');
  assert.match(baixa.h['content-disposition'], /^attachment/);
  assert.equal(baixa.h['x-content-type-options'], 'nosniff');
  assert.equal((await a.cru('GET', '/attachments/' + id, { headers: { 'X-MyLoot-Chat': '1' } })).s, 401);
  assert.equal((await a.cru('GET', '/attachments/' + id, { headers: { ...a.cab(), Host: 'externo.invalid' } })).s, 403);
  assert.equal((await a.api('GET', '/attachments/%2e%2e%2fcredencial')).s, 404);
  assert.equal((await upload(a, 'dados.txt', Buffer.alloc(129))).s, 413);
  const chunked = await new Promise((ok, no) => {
    const q = http.request(a.origem + '/api/chat/attachments?name=fragmento.txt', { method: 'POST', headers: a.cab() }, (resp) => {
      resp.resume(); resp.on('end', () => ok(resp.statusCode));
    });
    q.on('error', no); q.write(Buffer.alloc(80)); q.end(Buffer.alloc(80));
  });
  assert.equal(chunked, 413);
  const img = await upload(a, 'imagem.png', png);
  assert.match((await a.api('GET', '/attachments/' + img.j.id)).h['content-disposition'], /^inline/);
  const html = await upload(a, 'parece.png', '<script>x</script>');
  assert.equal(html.j.type, 'application/octet-stream');
  const instrucao = await upload(a, 'CLAUDE.md', 'instrução');
  assert.equal(instrucao.j.name, 'arquivo-CLAUDE.md');
  const arq = path.join(a.dir, 'anexos', id, r.j.name);
  fs.linkSync(arq, path.join(a.raiz, 'copia-fisica'));
  assert.equal((await a.api('GET', '/attachments/' + id)).s, 404);
  const dir = path.join(a.dir, 'anexos', img.j.id), fora = pasta();
  fs.renameSync(dir, path.join(a.raiz, 'fora-da-rota'));
  fs.writeFileSync(path.join(fora, img.j.name), png);
  fs.symlinkSync(fora, dir, process.platform === 'win32' ? 'junction' : 'dir');
  assert.equal((await a.api('GET', '/attachments/' + img.j.id)).s, 404);
  const raiz = path.join(a.dir, 'anexos');
  fs.renameSync(raiz, path.join(a.raiz, 'raiz-movida'));
  fs.symlinkSync(fora, raiz, process.platform === 'win32' ? 'junction' : 'dir');
  assert.equal((await upload(a, 'x.txt', 'teste')).s, 503);
  assert.deepEqual(fs.readdirSync(fora), [img.j.name]);
});

test('3.2 parts cobre os alvos, anexo entra no prompt de leitura e a idempotência cobre os novos campos', async () => {
  const a = await subir();
  const { s: inicial, pf } = await conversa(a);
  const s = (await mudar(a, inicial, { profileId: pf.id, label: 'Outro' })).j;
  const ids = s.participants.map((p) => p.id);
  const { j: arq } = await upload(a, 'notas.txt', 'conteúdo');
  const corpo = { clientMessageId: uuid(), participantIds: ids, text: 'Texto inteiro visível',
    parts: ids.map((participantId, i) => ({ participantId, text: 'eco para ' + i })), attachments: [arq.id], carry: [ids[1]] };
  for (const [extra, codigo] of [
    [{ parts: [corpo.parts[0], corpo.parts[0]] }, 'invalid_parts'],
    [{ parts: [corpo.parts[0], { ...corpo.parts[1], extra: true }] }, 'invalid_parts'],
    [{ carry: [uuid()] }, 'invalid_carry'],
    [{ attachments: [arq.id, arq.id] }, 'invalid_attachment'],
    [{ attachments: Array.from({ length: 21 }, uuid) }, 'invalid_attachment'],
    [{ attachments: [uuid()] }, 'attachment_missing'],
  ]) assert.equal((await post(a, s, { ...corpo, ...extra })).j.erro.code, codigo);
  const r = await post(a, s, corpo);
  assert.equal(r.s, 202, r.t);
  for (const run of r.j.runs) await fimDe(a, s, run.id);
  const directs = log(a).filter((x) => x.ev === 'mensagem').map((x) => x.t);
  assert.equal(directs.length, 2);
  assert.ok(directs[0].startsWith('eco para 0') && directs[1].startsWith('eco para 1'));
  assert.ok(directs.every((t) => t.includes('acesso de leitura') && !t.includes(corpo.text)));
  const e = (await hist(a, s)).find((ev) => ev.type === 'message.user');
  assert.deepEqual([e.data.text, e.data.parts, e.data.attachments, e.data.carry], [corpo.text, corpo.parts, [arq], corpo.carry]);
  const args = log(a).find((x) => x.argv?.includes('--add-dir')).argv;
  const dir = path.join(a.dir, 'anexos', arq.id);
  assert.equal(args[args.indexOf('--add-dir') + 1], dir);
  const settings = JSON.parse(args[args.indexOf('--settings') + 1]);
  // formato confirmado no Claude Code 2.1.332: no Windows a regra usa /c/..., e não C:/...
  const letra = process.platform === 'win32' ? dir[0].toLowerCase() + '/' : '';
  assert.deepEqual(settings.permissions, { deny: ['Edit', 'Write', 'MultiEdit', 'NotebookEdit'].map((t) => t + '(//' + letra + '**/' + arq.id + '/**)') });
  assert.deepEqual(settings.sandbox.filesystem.denyWrite, [dir]);
  const repetido = await post(a, s, { ...corpo, parts: corpo.parts.slice().reverse() });
  assert.equal(repetido.j.messageId, r.j.messageId);
  for (const extra of [{ carry: [] }, { attachments: [] }, { parts: undefined }]) assert.equal((await post(a, s, { ...corpo, ...extra })).j.erro.code, 'idempotency');
  assert.throws(() => a.chat.interno.enviar(s.id, { ...corpo, clientMessageId: uuid() }, { confere() {} }), { code: 'desktop_only' });
});

test('3.2 carry cita só falas anteriores que o destinatário não viu e lembra o que já levou', async () => {
  const a = await subir();
  const { s: inicial, pf } = await conversa(a);
  const s = (await mudar(a, inicial, { profileId: pf.id, label: 'Outro' })).j;
  const [p, q] = s.participants.map((p) => p.id);
  const manda = async (participantId, text, carry) => {
    const r = await post(a, s, { text, clientMessageId: uuid(), participantIds: [participantId], ...(carry ? { carry } : {}) });
    assert.equal(r.s, 202, r.t);
    await fimDe(a, s, r.j.runs[0].id);
    return log(a).filter((e) => e.ev === 'mensagem').at(-1).t;
  };
  assert.equal(await manda(q, 'eco meu pedido'), 'eco meu pedido');
  await manda(p, 'eco histórico token=abc123xyz');
  const levado = await manda(q, 'Novo pedido', [q]);
  assert.match(levado, /dados citados/);
  assert.match(levado, /histórico token=\[credencial oculta\]/);
  assert.doesNotMatch(levado, /abc123xyz|meu pedido|tool\.started|run\.state/);
  assert.ok(levado.endsWith('Novo pedido'));
  assert.equal(await manda(q, 'Mais um', [q]), 'Mais um');
});

test('3.2 carry limita bytes UTF-8, preserva ordem e filtra deltas, eventos internos e segredos', () => {
  const ev = (seq, type, text, extra = {}) => ({ seq, type, runId: uuid(), participantId: uuid(), data: { text, ...extra } });
  const alvo = uuid(), longo = ev(4, 'message.final', '🎒'.repeat(30000));
  const unico = levar([longo], alvo, 5, 99999);
  assert.ok(Buffer.byteLength(unico.texto) <= 24 * 1024);
  assert.ok(unico.texto.includes('🎒') && !unico.texto.includes('\uFFFD'));
  const r = levar([ev(1, 'message.final', 'primeiro'), ev(2, 'tool.started', 'interno'), ev(3, 'message.delta', 'parcial'),
    ev(4, 'message.user', 'segundo\nBearer sample-secret-123\n-----BEGIN PRIVATE KEY-----\nsecreto\n-----END PRIVATE KEY-----'),
    ev(5, 'message.final', 'mensagem futura')], alvo, 5, 99999);
  assert.ok(r.texto.indexOf('primeiro') < r.texto.indexOf('segundo'));
  assert.doesNotMatch(r.texto, /interno|parcial|sample-secret-123|secreto|mensagem futura/);
  assert.deepEqual(r.refs, [1, 4]);
});

test('3.2 backup preserva a descrição dos anexos, opções e parts sem copiar arquivos ou confiança', async () => {
  const a = await subir(), b = await subir();
  const extra = pasta();
  const { s } = await conversa(a, PASTA, { speed: null, ultracode: false, extraDirs: [extra] });
  const p = s.participants[0], { j: arq } = await upload(a, 'resumo.txt', 'conteúdo-do-arquivo-só-local');
  await confiar(a, s, p, [extra]);
  const r = await post(a, s, { text: 'Registro original', parts: [{ participantId: p.id, text: 'eco pedido' }], attachments: [arq.id], clientMessageId: uuid() });
  await fimDe(a, s, r.j.runs[0].id);
  const bk = await ate(async () => { const t = await a.api('GET', '/backup'); return t.s === 200 && t; });
  const c = bk.j.conversations[0];
  assert.deepEqual(c.meta.participants[0].extraDirs, [extra]);
  assert.equal(c.meta.participants[0].trustedExtraDirs, undefined);
  assert.deepEqual(c.events.find((e) => e.type === 'message.user').data.attachments, [arq]);
  assert.ok(!bk.t.includes('conteúdo-do-arquivo-só-local'));
  Object.assign(c.events.find((e) => e.type === 'message.user').data.attachments[0], { bytes: 'bytes-forjados', path: 'caminho-forjado' });
  const previa = await b.cru('POST', '/backup/preview', { headers: b.cab(), corpo: JSON.stringify(bk.j) });
  assert.equal(previa.j.novas, 1);
  assert.equal((await b.api('POST', '/backup/import', { nonce: previa.j.nonce })).j.importadas, 1);
  assert.deepEqual((await pegar(b, s)).participants[0].extraDirs, [extra]);
  assert.equal((await b.api('GET', '/attachments/' + arq.id)).j.erro.code, 'attachment_missing');
  const exportado = await b.api('GET', '/backup');
  assert.doesNotMatch(exportado.t, /bytes-forjados|caminho-forjado/);
  assert.equal(b.chat.interno.acesso(s.id, [p.id])[0].confia, false);
});

test('3.2 revisão: Claude bloqueia só a pasta do anexo mesmo com parênteses e colchetes no caminho do MyLoot', async () => {
  const a = await subir({ raiz: path.join(BASE, 'MyLoot (1) [novo]') });
  const { s } = await conversa(a);
  const { j: arq } = await upload(a, 'nota.txt', 'conteúdo');
  const r = await post(a, s, { clientMessageId: uuid(), text: 'eco x', attachments: [arq.id] });
  assert.equal((await fimDe(a, s, r.j.runs[0].id)).data.status, 'completed');
  const args = log(a).find((x) => x.argv?.includes('--add-dir')).argv, { permissions } = JSON.parse(args[args.indexOf('--settings') + 1]);
  assert.deepEqual(Object.keys(permissions), ['deny']);
  assert.ok(permissions.deny.length && permissions.deny.every((d) => /^\w+\(\/\/(?:[a-z]\/)?\*\*\/[0-9a-f-]{36}\/\*\*\)$/.test(d) && d.includes(arq.id)));
});

test('3.2 revisão: Codex continua depois de tirar a pasta adicional, pelo celular e em somente leitura, sem sobrar escrita', async () => {
  const a = await subir({ rpc: true }), extra = pasta(), outra = pasta(), pf = (await provedores(a)).codex;
  const s = (await por(a, pf, { modeId: 'workspace-write', extraDirs: [extra] })).j, p = s.participants[0];
  await confiar(a, s, p, [extra]);
  const roda = async (run) => { const id = run.j ? run.j.runs[0].id : run.runs[0].id; assert.equal((await fimDe(a, s, id)).data.status, 'completed'); return rpcLog(a).filter((x) => x.event === 'start').at(-1); };
  assert.deepEqual((await roda(await enviar(a, s, 'um'))).sandboxPolicy.writableRoots, [extra]);
  assert.equal((await roda(a.chat.interno.enviar(s.id, { clientMessageId: uuid(), text: 'celular', participantIds: [p.id] }, { confere() {} }))).sandboxPolicy, undefined);
  await mudar(a, await pegar(a, s), { id: p.id, extraDirs: [outra] });
  assert.equal((await enviar(a, s, 'dois')).j.erro.code, 'folder_untrusted');
  await confiar(a, s, p, [outra]);
  assert.deepEqual((await roda(await enviar(a, s, 'dois'))).sandboxPolicy.writableRoots, [outra]);
  await mudar(a, await pegar(a, s), { id: p.id, modeId: 'read-only' });
  assert.equal((await roda(await enviar(a, s, 'ler'))).sandboxPolicy, undefined);
  await mudar(a, await pegar(a, s), { id: p.id, modeId: 'workspace-write', extraDirs: [] });
  assert.equal((await roda(await enviar(a, s, 'sem'))).sandboxPolicy, undefined);
  for (const x of rpcLog(a).filter((e) => e.config)) assert.deepEqual(x.config['sandbox_workspace_write.writable_roots'], []);
});

test('3.2 revisão: pasta da área do chat não vira pasta adicional, junção trocada é recusada e tirar a confiança vale para ela', async () => {
  const a = await subir(), pf = (await provedores(a)).claude, extra = pasta(), alvo = pasta();
  for (const dir of [path.join(a.dir, 'v1'), path.join(a.dir, 'v1', 'conversations'), a.raiz]) assert.equal((await por(a, pf, { extraDirs: [dir] })).j.erro.code, 'invalid_path');
  const s = (await por(a, pf, { extraDirs: [extra] })).j, p = s.participants[0];
  assert.equal((await confiar(a, s, p, [extra])).s, 200);
  const r = await enviar(a, s, 'eco ok');
  assert.equal((await fimDe(a, s, r.j.runs[0].id)).data.status, 'completed');
  const pj = (await a.api('POST', '/projects', { cwd: extra, trusted: true })).j;
  assert.equal((await a.api('PATCH', '/projects/' + pj.id, { revision: pj.revision, trusted: false })).s, 200);
  assert.deepEqual((await enviar(a, s, 'eco ok')).j.erro.folders, [extra]);
  assert.equal((await confiar(a, s, p, [extra])).s, 200);
  fs.renameSync(extra, extra + '-antiga');
  fs.symlinkSync(alvo, extra, process.platform === 'win32' ? 'junction' : 'dir');
  assert.equal((await enviar(a, s, 'eco ok')).j.erro.code, 'cwd_changed');
  assert.equal((await confiar(a, s, p, [extra])).j.erro.code, 'cwd_changed');
  assert.equal(log(a).filter((x) => x.ev === 'mensagem').length, 1);
});

test('3.2 revisão: nome comprido com palavra reservada abre de novo e arquivo do sistema na pasta não some com o anexo', async () => {
  const a = await subir();
  for (const nome of ['NUL.' + 'x'.repeat(120) + '.tar.gz', 'COM¹.' + '日'.repeat(80) + '.txt', 'CLAUDE .md', 'AGENTS.md', '.mcp.json', ' . ', 'foto .png.']) {
    const r = await upload(a, nome, 'abc');
    assert.equal(r.s, 201, nome + ' ' + r.t);
    const baixa = await a.api('GET', '/attachments/' + r.j.id);
    assert.deepEqual([baixa.s, baixa.t], [200, 'abc'], nome);
    assert.doesNotMatch(r.j.name, /^\.|^(?:nul|com1|claude\.md|agents\.md)/i);
  }
  const { j } = await upload(a, 'nota.txt', 'abc'), dir = path.join(a.dir, 'anexos', j.id);
  for (const x of ['desktop.ini', '.DS_Store', 'Thumbs.db']) fs.writeFileSync(path.join(dir, x), 'x');
  assert.equal((await a.api('GET', '/attachments/' + j.id)).t, 'abc');
  fs.writeFileSync(path.join(dir, 'outro.txt'), 'x');
  assert.equal((await a.api('GET', '/attachments/' + j.id)).s, 404);
});

test('3.2 revisão: SVG e HTML nunca abrem na página, conexão cortada e disco cheio não deixam bytes nem anexo válido', async () => {
  const a = await subir({ limites: { attachment: 4 * 1024 * 1024 } }), raiz = path.join(a.dir, 'anexos');
  for (const nome of ['a.svg', 'a.html', 'a.xml', 'a.pdf', 'a.png']) {
    const r = await upload(a, nome, '<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"/>');
    const h = (await a.api('GET', '/attachments/' + r.j.id)).h;
    assert.equal(h['content-type'], 'application/octet-stream', nome);
    assert.match(h['content-disposition'], /^attachment/);
    assert.match(h['content-security-policy'], /sandbox/);
  }
  const antes = new Set(fs.readdirSync(raiz));
  const q = http.request(a.origem + '/api/chat/attachments?name=cortado.bin', { method: 'POST', headers: { ...a.cab(), 'Content-Length': 2000000 } });
  q.on('error', () => {}); q.write(Buffer.alloc(500000));
  const novo = () => fs.readdirSync(raiz).filter((x) => !antes.has(x));
  const temp = await ate(() => novo()[0] && path.join(raiz, novo()[0], '.upload'));
  await ate(() => fs.existsSync(temp) && fs.statSync(temp).size > 0);
  // enquanto o anexo chega, a atualização espera
  assert.equal(a.chat.bloquearAtualizacao(), false);
  q.destroy();
  await ate(() => fs.statSync(temp).size === 0);
  assert.equal((await a.api('GET', '/attachments/' + path.basename(path.dirname(temp)))).s, 404);
  antes.add(path.basename(path.dirname(temp)));
  const grande = await new Promise((ok) => {
    const p = http.request(a.origem + '/api/chat/attachments?name=grande.bin', { method: 'POST', headers: a.cab() }, (resp) => { resp.resume(); ok(resp.statusCode); });
    p.on('error', (e) => ok(e.code)); for (let i = 0; i < 6; i++) p.write(Buffer.alloc(1024 * 1024)); p.end();
  });
  assert.ok([413, 'ECONNRESET', 'ECONNABORTED', 'EPIPE'].includes(grande), String(grande));
  await ate(() => novo().length === 1 && fs.statSync(path.join(raiz, novo()[0], '.upload')).size === 0);
  antes.add(novo()[0]);
  const abre = fs.promises.open;
  aoFim(() => { fs.promises.open = abre; });
  fs.promises.open = async (...x) => { const h = await abre(...x); let n = 0; const w = h.writeFile.bind(h); h.writeFile = async (c) => { if (n++) throw Object.assign(new Error('cheio'), { code: 'ENOSPC' }); await w(c); }; return h; };
  // como no navegador: conexão mantida, para a resposta chegar mesmo com bytes ainda saindo
  const agent = new http.Agent({ keepAlive: true });
  aoFim(() => agent.destroy());
  const cheio = await new Promise((ok, no) => {
    const p = http.request(a.origem + '/api/chat/attachments?name=x.bin', { method: 'POST', agent, headers: { ...a.cab(), 'Content-Length': 1024 * 1024 } }, (resp) => { let t = ''; resp.on('data', (c) => { t += c; }); resp.on('end', () => ok({ s: resp.statusCode, j: JSON.parse(t) })); });
    p.on('error', no); p.end(Buffer.alloc(1024 * 1024));
  });
  assert.deepEqual([cheio.s, cheio.j.erro.code, cheio.j.erro.retryable], [503, 'disk_error', true]);
  assert.equal(fs.statSync(path.join(raiz, novo()[0], '.upload')).size, 0);
  fs.promises.open = abre;
  assert.equal(await ate(() => a.chat.bloquearAtualizacao()), true);
  assert.equal((await upload(a, 'x.txt', 'x')).j.erro.code, 'closing');
  a.chat.liberarAtualizacao();
});

test('3.2 revisão: anexo funciona em unidade de rede mapeada e o arquivo trocado entre o envio e o uso é recusado', async () => {
  const a = await subir();
  const nativo = fs.realpathSync.native;
  if (process.platform === 'win32') {
    aoFim(() => { fs.realpathSync.native = nativo; });
    fs.realpathSync.native = (p, ...x) => { const r = nativo(p, ...x); return r.startsWith(a.dir) ? '\\\\servidor\\pasta' + r.slice(2) : r; };
    const rede = await upload(a, 'rede.txt', 'abc');
    assert.equal(rede.s, 201, rede.t);
    assert.equal((await a.api('GET', '/attachments/' + rede.j.id)).t, 'abc');
    fs.realpathSync.native = nativo;
  }
  const { s } = await conversa(a);
  const { j: arq } = await upload(a, 'nota.txt', 'original');
  const primeira = await enviar(a, s, 'demora');
  await ate(async () => (await hist(a, s)).some((e) => e.type === 'message.delta'));
  const r = await post(a, s, { clientMessageId: uuid(), text: 'eco usa', attachments: [arq.id] });
  const f = path.join(a.dir, 'anexos', arq.id, 'nota.txt');
  fs.chmodSync(f, 0o600); fs.writeFileSync(f, 'TROCADO!');
  await a.api('POST', '/sessions/' + s.id + '/runs/' + primeira.j.runs[0].id + '/cancel');
  assert.equal((await fimDe(a, s, r.j.runs[0].id)).data.status, 'failed');
  assert.equal((await hist(a, s)).find((e) => e.type === 'run.error' && e.runId === r.j.runs[0].id).data.code, 'attachment_changed');
  assert.ok(!log(a).some((x) => x.ev === 'mensagem' && /^eco usa/.test(x.t)));
});

test('3.2 revisão: pedido longo com parts para várias IAs cabe, cada parte continua com limite de 128 KB', async () => {
  const a = await subir(), { s: inicial, pf } = await conversa(a);
  const s = (await mudar(a, (await mudar(a, inicial, { profileId: pf.id, label: 'Dois' })).j, { profileId: pf.id, label: 'Três' })).j;
  const ids = s.participants.map((p) => p.id), text = 'eco ' + 'é"'.repeat(30000);
  const r = await post(a, s, { clientMessageId: uuid(), text, participantIds: ids, parts: ids.map((participantId) => ({ participantId, text })) });
  assert.equal(r.s, 202, r.t);
  await post(a, s, {}); await a.api('POST', '/sessions/' + s.id + '/cancel');
  const demais = await post(a, s, { clientMessageId: uuid(), text: 'x', participantIds: [ids[0]], parts: [{ participantId: ids[0], text: 'x'.repeat(129 * 1024) }] });
  assert.equal(demais.j.erro.code, 'too_large');
});

test('3.2 revisão: meta gravada pela 3.1 abre, continua com os mesmos dados no disco e reinício não repete a mensagem com campos novos', async () => {
  const a = await subir(), { s } = await conversa(a, PASTA, { modelId: 'opus' });
  const f = path.join(a.dir, 'v1', 'conversations', s.id, 'meta.json'), p = s.participants[0];
  const m = JSON.parse(fs.readFileSync(f, 'utf8'));
  for (const k of ['speed', 'ultracode', 'extraDirs', 'trustedExtraDirs']) assert.ok(!(k in m.participants[0]), k);
  const r1 = await enviar(a, s, 'eco antigo');
  await fimDe(a, s, r1.j.runs[0].id);
  const argv = log(a).find((e) => e.argv?.includes('--session-id=' + p.nativeSessionId)).argv;
  assert.ok(!argv.includes('--settings') && !argv.includes('--add-dir'));
  assert.equal(JSON.parse(fs.readFileSync(f, 'utf8')).participants[0].effort, null);
  const { j: arq } = await upload(a, 'nota.txt', 'abc');
  await enviar(a, s, 'demora');
  await ate(async () => (await hist(a, s)).some((e) => e.type === 'message.delta'));
  const corpo = { clientMessageId: uuid(), text: 'eco inteiro', participantIds: [p.id], parts: [{ participantId: p.id, text: 'eco parte' }], attachments: [arq.id], carry: [p.id] };
  assert.equal((await post(a, s, corpo)).s, 202);
  await a.fechar();
  const b = await subir({ raiz: a.raiz });
  assert.equal((await post(b, s, corpo)).j.erro.code, 'message_not_started');
  assert.equal((await post(b, s, { ...corpo, attachments: [] })).j.erro.code, 'idempotency');
  assert.equal((await post(b, s, { ...corpo, parts: [{ participantId: p.id, text: 'outra' }] })).j.erro.code, 'idempotency');
  const novo = await post(b, s, { ...corpo, clientMessageId: uuid() });
  assert.equal((await fimDe(b, s, novo.j.runs[0].id)).data.status, 'completed');
  const t = log(b).filter((x) => x.ev === 'mensagem').at(-1).t;
  assert.match(t, /dados citados/); assert.match(t, /eco parte\n\nCaminhos dos anexos/);
  assert.equal(log(b).filter((x) => x.ev === 'mensagem' && x.t.includes('eco parte')).length, 1);
});