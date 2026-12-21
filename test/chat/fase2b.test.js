'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const { subir, uuid, ate, enviar, hist, fimDe, aprov, BASE, PASTA } = require('./apoio');

const cfg = (a, data) => fs.writeFileSync(path.join(a.falso, 'rpc-estado.json'), JSON.stringify(data));
const log = (a) => {
  const file = path.join(a.falso, 'rpc-log.ndjson');
  return fs.existsSync(file) ? fs.readFileSync(file, 'utf8').trim().split('\n').map(JSON.parse) : [];
};
const post = async (a, url, body) => {
  const res = await a.api('POST', url, body);
  assert.ok(res.s < 300, res.t);
  return res.j;
};
const providers = async (a) => (await a.api('GET', '/providers?refresh=1')).j.providers;
const projeto = (a, cwd = PASTA, trusted = true) => post(a, '/projects', { cwd, trusted });
const sessao = (a, pj, parts) => post(a, '/sessions', { projectId: pj.id, participants: parts });
const cli = async (a, id) => (await providers(a)).find((pr) => pr.id === id);
const send = async (a, s, text, targets, extra = {}) => (await post(a, '/sessions/' + s.id + '/messages', { clientMessageId: uuid(), text, participantIds: targets, ...extra })).runs;
const stop = (a, s, r) => post(a, '/sessions/' + s.id + '/runs/' + r.id + '/cancel', {});
const ends = async (a, s, runs) => await Promise.all(runs.map(async (r) => (await fimDe(a, s, r.id)).data.status));

test('Codex pagina catálogo, usa modelo e esforço escolhidos, retoma o mesmo thread e confirma a conta a cada envio', async () => {
  const a = await subir({ rpc: true }), pr = await cli(a, 'codex'), pf = pr.profiles[0], pj = await projeto(a);
  assert.equal(pr.status, 'ready');
  const { j: opts } = await a.api('GET', '/providers/codex/profiles/' + pf.id + '/options');
  assert.deepEqual(opts.models.map((m) => m.id), ['gpt-6.2-sol', 'gpt-6.2-astra', 'gpt-6-luna']);
  assert.equal(opts.models[0].defaultEffort, 'medium');
  assert.equal(opts.inherited.defaultEffort, 'medium');
  const parts = [{ profileId: pf.id, modelId: opts.models[0].id, effort: 'medium', modeId: 'workspace-write' }];
  const s = await sessao(a, pj, parts), t = 'α\n& $(literal) "teste"';
  const r = (await enviar(a, s, t)).j.runs[0];
  assert.deepEqual(await ends(a, s, [r]), ['completed']);
  const part = (await a.api('GET', '/sessions/' + s.id)).j.session.participants[0];
  assert.match(part.nativeSessionId, /^cd-/);
  assert.equal(part.effectiveMode, 'Editar na pasta e pedir permissão para sair');
  assert.equal(log(a).find((l) => l.event === 'start').text, t);
  assert.equal(log(a).find((l) => l.event === 'start').effort, 'medium');
  assert.equal((await hist(a, s)).find((e) => e.type === 'message.final').data.text, 'Resposta ' + t);
  const next = (await enviar(a, s, 'continua')).j.runs[0];
  assert.deepEqual(await ends(a, s, [next]), ['completed']);
  assert.equal(log(a).find((l) => l.event === 'thread/resume').sid, part.nativeSessionId);
  cfg(a, { email: 'outra@exemplo.invalid' });
  const denied = (await enviar(a, s, 'em outra conta')).j.runs[0];
  assert.deepEqual(await ends(a, s, [denied]), ['failed']);
  assert.ok((await hist(a, s)).some((e) => e.type === 'run.error' && e.data.code === 'account_changed'));
  assert.deepEqual(log(a).filter((l) => l.event === 'start').map((l) => l.text), [t, 'continua']);
  const bad = await sessao(a, pj, [{ profileId: pf.id, modelId: 'inventado' }]);
  const failed = (await enviar(a, bad, 'modelo inválido')).j.runs[0];
  assert.deepEqual(await ends(a, bad, [failed]), ['failed']);
  assert.ok((await hist(a, bad)).some((e) => e.type === 'run.error' && e.data.code === 'model_unavailable'));
});

test('Codex perfis locais distintos, lista paginada, importação idempotente e recusa de pasta divergente', async () => {
  const a = await subir({ rpc: true }), pr = await cli(a, 'codex'), pf = pr.profiles[0], pj = await projeto(a);
  const isolated = await post(a, '/profiles', { provider: 'codex', label: 'Trabalho' });
  assert.match(isolated.home, /codex-perfis/);
  assert.ok(fs.statSync(isolated.home).isDirectory());
  assert.equal((await cli(a, 'codex')).accountCount, 2);
  assert.equal(JSON.stringify(await cli(a, 'codex')).includes('@exemplo.invalid'), false);
  const bad = await a.api('POST', '/profiles', { provider: 'codex', label: 'inválido', profileRef: PASTA });
  assert.equal(bad.s, 400);
  const id = 'cd-importa';
  fs.writeFileSync(path.join(a.falso, id + '.json'), JSON.stringify({ sid: id, cwd: pj.cwd }));
  fs.writeFileSync(path.join(a.falso, 'cd-outro.json'), JSON.stringify({ sid: 'cd-outro', cwd: pj.cwd }));
  const list = (await a.api('GET', '/projects/' + pj.id + '/native-sessions?limit=1&profileId=' + pf.id)).j;
  assert.equal(list.items.length, 1); assert.ok(list.nextCursor);
  assert.equal((await a.api('GET', '/projects/' + pj.id + '/native-sessions?limit=1&profileId=' + pf.id + '&cursor=' + list.nextCursor)).j.items.length, 1);
  const body = { projectId: pj.id, profileId: isolated.id, nativeSessionId: id };
  const s = await post(a, '/sessions/import-native', body);
  assert.equal((await post(a, '/sessions/import-native', body)).id, s.id);
  const url = '/sessions/' + s.id + '/participants/' + s.participants[0].id + '/native-history';
  const history = (await a.api('GET', url)).j;
  assert.deepEqual(history.entries, [{ role: 'user', text: 'Pedido anterior', shortened: false }, { role: 'assistant', text: 'Resposta anterior', shortened: false }]);
  const older = (await a.api('GET', url + '?cursor=' + encodeURIComponent(history.nextCursor))).j;
  assert.equal(older.entries[0].text, 'Resposta antiga');
  assert.equal((await hist(a, s)).length, 0);
  const pasta = path.join(BASE, 'pasta-divergente'); fs.mkdirSync(pasta);
  const outra = await projeto(a, pasta);
  assert.equal((await a.api('POST', '/sessions/import-native', { ...body, projectId: outra.id })).j.erro.code, 'cwd_changed');
  assert.deepEqual(await ends(a, s, [(await enviar(a, s, 'perfil separado')).j.runs[0]]), ['completed']);
  assert.equal(log(a).find((l) => l.event === 'start').home, isolated.home);
  const mudou = await a.api('PATCH', '/sessions/' + s.id, { revision: (await a.api('GET', '/sessions/' + s.id)).j.session.revision, participants: [{ id: s.participants[0].id, profileId: pf.id }] });
  assert.equal(mudou.j.erro.code, 'profile_changed');
});

test('Antigravity negocia ACP, prepara sessão sem prompt, altera opções anunciadas e descarta replay de load', async () => {
  const a = await subir({ rpc: true }), pf = (await cli(a, 'antigravity')).profiles[0], pj = await projeto(a);
  const s = await sessao(a, pj, [{ profileId: pf.id }]);
  const pathOptions = '/sessions/' + s.id + '/participants/' + s.participants[0].id + '/options';
  const prepared = await post(a, pathOptions, {});
  assert.equal(log(a).some((l) => l.event === 'start'), false);
  const part = prepared.participants[0];
  assert.equal(part.nativeSessionId, null);
  assert.equal(part.started, false);
  assert.deepEqual(part.options.models.map((m) => m.id), ['gemini-flash', 'gemini-pro']);
  cfg(a, { legacy: true });
  const body = { revision: prepared.revision, participants: [{ id: part.id, modelId: 'gemini-pro', effort: 'medium', modeId: 'auto' }] };
  assert.equal((await a.api('PATCH', '/sessions/' + s.id, body)).j.erro.code, 'wide_unconfirmed');
  const patched = await a.api('PATCH', '/sessions/' + s.id, { ...body, confirmedWide: true });
  assert.equal(patched.s, 200, patched.t);
  assert.deepEqual(await ends(a, s, [(await enviar(a, s, 'País 🇧🇷')).j.runs[0]]), ['completed']);
  const ligado = (await a.api('GET', '/sessions/' + s.id)).j.session.participants[0];
  assert.match(ligado.nativeSessionId, /^ag-/);
  assert.notEqual(log(a).find((l) => l.event === 'session/new').sid, ligado.nativeSessionId);
  assert.deepEqual(await ends(a, s, [(await enviar(a, s, 'Retomada')).j.runs[0]]), ['completed']);
  assert.equal(log(a).find((l) => l.event === 'session/load').sid, ligado.nativeSessionId);
  assert.deepEqual(log(a).filter((l) => l.event === 'session/set_config_option').map((l) => l.value), ['gemini-pro', 'medium', 'auto', 'gemini-pro', 'medium', 'auto']);
  const events = await hist(a, s);
  assert.equal(events.find((e) => e.type === 'message.final').data.text, 'Resposta País 🇧🇷');
  assert.equal(JSON.stringify(events).includes('REPLAY'), false);
  cfg(a, { acpError: -32000 });
  assert.equal((await cli(a, 'antigravity')).status, 'login_required');
  cfg(a, { acpError: -32603 });
  assert.equal((await cli(a, 'antigravity')).status, 'broken');
});

for (const provider of ['codex', 'antigravity']) {
  test(provider + ' aprova só pedido inteiro e uma vez, nega pedido incompleto e confirma cancelamento no protocolo', async () => {
    const a = await subir({ rpc: true }), pf = (await cli(a, provider)).profiles[0], pj = await projeto(a);
    const allow = provider === 'codex' ? { decision: 'accept' } : { outcome: { outcome: 'selected', optionId: 'one' } };
    const deny = provider === 'codex' ? { decision: 'decline' } : { outcome: { outcome: 'selected', optionId: 'no' } };
    for (const [text, reviewable] of [['aprovação inteira', true], ['aprovação longa', false], ['aprovação sem detalhes', false], ['aprovação cancelar', true]]) {
      const s = await sessao(a, pj, [{ profileId: pf.id }]);
      const r = (await enviar(a, s, text)).j.runs[0], e = (await aprov(a, s)).data;
      assert.equal(e.reviewable, reviewable);
      assert.deepEqual(e.options.map((x) => x.id), reviewable ? ['allow', 'deny'] : ['deny']);
      const url = '/sessions/' + s.id + '/approvals/' + e.approvalId;
      const count = log(a).filter((l) => l.event === 'decision').length;
      if (text.endsWith('cancelar')) {
        await stop(a, s, r);
      } else {
        const result = await a.api('POST', url, { decisionId: 'allow' });
        assert.equal(result.s, reviewable ? 200 : 409);
        if (!reviewable) await post(a, url, { decisionId: 'deny' });
      }
      assert.deepEqual(await ends(a, s, [r]), [text.endsWith('cancelar') ? 'cancelled' : 'completed']);
      assert.equal((await a.api('POST', url, { decisionId: 'allow' })).s, 409);
      assert.deepEqual(log(a).filter((l) => l.event === 'decision').slice(count).map((l) => l.result), [text.endsWith('inteira') ? allow : deny]);
    }
  });
}

test('três Sol na mesma conversa rodam em paralelo em pastas separadas e cancelar um preserva os demais', async () => {
  const a = await subir({ rpc: true }), pf = (await cli(a, 'codex')).profiles[0];
  const pastas = await Promise.all([1, 2, 3].map(async (n) => {
    const dir = path.join(BASE, 'agente-' + n); fs.mkdirSync(dir);
    return projeto(a, dir);
  }));
  const s = await sessao(a, pastas[0], pastas.map((p, i) => ({ label: 'Sol ' + (i + 1), profileId: pf.id, workspaceProjectId: p.id, modelId: 'gpt-6.2-sol', effort: 'medium' })));
  const r = await send(a, s, 'espera o sinal', s.participants.map((p) => p.id));
  await ate(() => log(a).filter((l) => l.event === 'start').length === 3);
  await stop(a, s, r[1]);
  assert.deepEqual(await ends(a, s, [r[1]]), ['cancelled']);
  fs.writeFileSync(path.join(a.falso, 'segue'), ''); // só agora os outros dois podem responder
  const status = await ends(a, s, r);
  assert.deepEqual(status, ['completed', 'cancelled', 'completed']);
  const events = await hist(a, s);
  assert.equal(events.filter((e) => e.type === 'message.user').length, 1);
  assert.deepEqual(new Set(events.filter((e) => e.type === 'message.final').map((e) => e.participantId)), new Set([r[0].participantId, r[2].participantId]));
  assert.equal(new Set(log(a).filter((l) => l.event === 'start').map((l) => l.sid)).size, 3);
  const q = events.find((e) => e.type === 'message.final');
  const selected = q.data.text.slice(0, 8);
  const next = await send(a, s, 'somente para um', [s.participants[0].id], { quotes: [{ messageId: q.data.messageId, start: 0, end: 8 }] });
  assert.deepEqual(await ends(a, s, next), ['completed']);
  assert.equal(JSON.parse(log(a).filter((l) => l.event === 'start').at(-1).text.split('\n').at(-1))[0].text, selected);
});

test('dois participantes no mesmo worktree são serializados e uma opção inválida falha sozinha', async () => {
  const a = await subir({ rpc: true }), pf = (await cli(a, 'codex')).profiles[0], pj = await projeto(a);
  const root = path.join(BASE, 'worktree'), d1 = path.join(root, '1'), d2 = path.join(root, '2');
  for (const d of [path.join(root, '.git'), d1, d2]) fs.mkdirSync(d, { recursive: true });
  const p1 = await projeto(a, d1), p2 = await projeto(a, d2);
  const s = await sessao(a, pj, [{ profileId: pf.id, workspaceProjectId: p1.id }, { profileId: pf.id, workspaceProjectId: p2.id }]);
  const r = await send(a, s, 'espera', s.participants.map((p) => p.id));
  await ate(() => log(a).some((l) => l.event === 'start'));
  assert.equal(log(a).filter((l) => l.event === 'start').length, 1);
  await stop(a, s, r[0]); await ate(() => log(a).filter((l) => l.event === 'start').length === 2); await stop(a, s, r[1]);
  assert.deepEqual(await ends(a, s, r), ['cancelled', 'cancelled']);
  const ordered = log(a).filter((l) => ['start', 'end'].includes(l.event)).map((l) => l.event);
  assert.deepEqual(ordered, ['start', 'end', 'start', 'end']);
  const mixed = await sessao(a, pj, [{ profileId: pf.id, modelId: 'não disponível' }, { profileId: pf.id }]);
  const next = await send(a, mixed, 'olá', mixed.participants.map((p) => p.id));
  assert.deepEqual(await ends(a, mixed, next), ['failed', 'completed']);
});

test('Codex não envia mensagem se a confiança na pasta for revogada durante a abertura', async () => {
  const a = await subir({ rpc: true }), pf = (await cli(a, 'codex')).profiles[0], pj = await projeto(a);
  cfg(a, { openDelay: 1000 });
  const s = await sessao(a, pj, [{ profileId: pf.id }]);
  const r = (await enviar(a, s, 'não enviar')).j.runs[0];
  await ate(() => log(a).some((l) => l.event === 'thread/start'));
  assert.equal((await a.api('PATCH', '/projects/' + pj.id, { revision: pj.revision, trusted: false })).s, 200);
  assert.deepEqual(await ends(a, s, [r]), ['failed']);
  assert.equal(log(a).some((l) => l.event === 'start'), false);
  assert.ok((await hist(a, s)).some((e) => e.type === 'run.error' && e.data.code === 'folder_untrusted'));
});

test('Codex cancela abertura em andamento e fecha o processo sem enviar mensagem', async () => {
  const a = await subir({ rpc: true }), pf = (await cli(a, 'codex')).profiles[0], pj = await projeto(a);
  cfg(a, { openDelay: 10000 });
  const s = await sessao(a, pj, [{ profileId: pf.id }]);
  const r = (await enviar(a, s, 'não enviar')).j.runs[0];
  const open = await ate(() => log(a).find((l) => l.event === 'thread/start'));
  await stop(a, s, r);
  assert.deepEqual(await ends(a, s, [r]), ['cancelled']);
  assert.equal(log(a).some((l) => l.event === 'start'), false);
  assert.throws(() => process.kill(open.pid, 0), { code: 'ESRCH' });
});
