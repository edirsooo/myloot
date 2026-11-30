// Várias contas no mesmo computador: pastas e programas falsos. Nada aqui olha a pasta pessoal de quem roda o teste.
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const { subir, estado, log, BASE } = require('./apoio');
const createDescoberta = require('../../chat/descoberta');
let n = 0;
function casa(pastas) {
  const home = path.join(BASE, 'casa-' + ++n); fs.mkdirSync(home);
  for (const [p, arqs] of Object.entries(pastas)) { fs.mkdirSync(path.join(home, p), { recursive: true }); for (const a of arqs) fs.writeFileSync(path.join(home, p, a), '{}'); }
  return fs.realpathSync.native(home);
}
const ver = async (a, id, q = '?accounts=1&refresh=1') => (await a.api('GET', '/providers' + q)).j.providers.find((p) => p.id === id);
const nomes = (pr) => pr.detected.map((d) => path.basename(d.folder));

test('descoberta: só pastas com cara de perfil, sem atalho, até 8, e a herdada primeiro', () => {
  const home = casa({ '.claude': [], '.': ['.claude.json'], '.claude-trabalho': ['.claude.json'], '.claude-vazia': [], '.codex': ['config.toml'], '.codex-b': ['auth.json'], '.codex-c': ['notas.txt'], 'outra': ['.claude.json'] });
  fs.symlinkSync(path.join(home, '.claude-trabalho'), path.join(home, '.claude-atalho'), 'junction');
  const acha = (id, env = {}, h = home) => createDescoberta({ contas: () => ({ home: h, env }), carimbo: String }).candidatos(id).map((c) => [path.basename(c.dir), c.padrao, c.emUso]);
  assert.deepEqual(acha('claude'), [['.claude', true, true], ['.claude-trabalho', false, false]]);
  assert.deepEqual(acha('codex'), [['.codex', true, true], ['.codex-b', false, false]]);
  assert.deepEqual(acha('antigravity'), []);
  assert.deepEqual(acha('claude', { CLAUDE_CONFIG_DIR: path.join(home, 'outra') }), [['outra', false, true], ['.claude', true, false], ['.claude-trabalho', false, false]]);
  for (const ruim of ['.claude-vazia', 'nao-existe', '.claude-atalho']) assert.deepEqual(acha('claude', { CLAUDE_CONFIG_DIR: path.join(home, ruim) }).filter((x) => x[2]), [], ruim);
  assert.equal(fs.existsSync(path.join(home, 'nao-existe')), false);
  const muitas = casa(Object.fromEntries(Array.from({ length: 12 }, (_, i) => ['.codex-' + String(i).padStart(2, '0'), ['auth.json']])));
  assert.equal(acha('codex', {}, muitas).length, 8);
  assert.deepEqual(acha('claude', {}, path.join(home, 'nao-existe')), []);
});

test('nenhuma pasta achada: nada é consultado além do normal e não há aviso', async () => {
  const home = casa({ '.claude-vazia': [] }), a = await subir({ rpc: true, contas: () => ({ home, env: {} }) });
  for (const id of ['claude', 'codex', 'antigravity']) { const p = await ver(a, id); assert.deepEqual(p.detected, [], id); assert.equal(p.moreThanOneAccount, false); }
  assert.equal((await ver(a, 'antigravity')).accountsUnverified, true, 'Antigravity nunca confirma a conta');
  assert.equal((await ver(a, 'claude')).accountsUnverified, false);
  assert.deepEqual(fs.readdirSync(home), ['.claude-vazia']);
  assert.deepEqual(fs.readdirSync(path.join(home, '.claude-vazia')), []);
});

test('Claude: duas pastas com a mesma conta, depois duas contas diferentes, sem identidade e pasta que a ferramenta não confirmou', async () => {
  const home = casa({ '.claude': [], '.': ['.claude.json'], '.claude-b': ['.claude.json'], '.claude-vazia': [] });
  const a = await subir({ contas: () => ({ home, env: {} }) }), padrao = path.join(home, '.claude');
  const poe = (pastas) => estado(a, { padrao, pastas });
  poe({ '.claude': { email: 'um@exemplo.invalid' }, '.claude-b': { email: 'um@exemplo.invalid' } });
  let p = await ver(a, 'claude');
  assert.deepEqual(nomes(p), ['.claude', '.claude-b']);
  assert.deepEqual([p.moreThanOneAccount, p.accountsUnverified, p.detected.map((d) => d.account)], [false, false, [1, 1]]);
  poe({ '.claude': { email: 'um@exemplo.invalid' }, '.claude-b': { email: 'dois@exemplo.invalid' } });
  assert.equal((await ver(a, 'claude', '?accounts=1')).moreThanOneAccount, false, 'usa o que já consultou');
  p = await ver(a, 'claude');
  assert.deepEqual([p.moreThanOneAccount, p.detected.map((d) => [d.inUse, d.account, d.status])], [true, [[true, 1, 'ready'], [false, 2, 'ready']]]);
  assert.equal((await ver(a, 'claude', '')).moreThanOneAccount, true, 'a listagem comum repete o resultado sem consultar');
  poe({ '.claude': { email: 'um@exemplo.invalid' }, '.claude-b': { semIdentidade: true } });
  p = await ver(a, 'claude');
  assert.deepEqual([p.moreThanOneAccount, p.accountsUnverified, p.detected[1].account], [false, true, null]);
  poe({ '.claude': { email: 'um@exemplo.invalid' }, '.claude-b': { email: 'dois@exemplo.invalid', outraPasta: padrao } });
  p = await ver(a, 'claude');
  assert.deepEqual([p.moreThanOneAccount, p.accountsUnverified], [false, true], 'resposta de outra pasta não vale');
  poe({ '.claude': { email: 'um@exemplo.invalid' }, '.claude-b': { logado: false } });
  p = await ver(a, 'claude');
  assert.deepEqual([p.moreThanOneAccount, p.accountsUnverified, p.detected[1].status], [false, false, 'login_required']);
  const t = (await a.api('GET', '/providers')).t;
  assert.ok(!t.includes('@exemplo.invalid') && !t.includes('"mark"'));
  assert.ok(!a.logs.join().includes('@'));
  assert.ok(log(a).filter((x) => x.ev === 'auth').every((x) => ['.claude', '.claude-b'].includes(path.basename(x.dir))), 'pasta sem cara de perfil nunca é consultada');
});

test('Codex: pastas com a mesma conta e com contas diferentes, mais o perfil do MyLoot', async () => {
  const home = casa({ '.codex': ['config.toml'], '.codex-b': ['auth.json'] });
  const a = await subir({ rpc: true, contas: () => ({ home, env: {} }) });
  const poe = (contas) => fs.writeFileSync(path.join(a.falso, 'rpc-estado.json'), JSON.stringify({ contas }));
  const real = process.env.CODEX_HOME; // a sondagem normal usa o que o teste herdou
  poe({ '.codex': 'um@exemplo.invalid', ...(real ? { [path.basename(real)]: 'um@exemplo.invalid' } : {}), '.codex-b': 'um@exemplo.invalid' });
  let p = await ver(a, 'codex');
  assert.deepEqual([nomes(p), p.moreThanOneAccount], [['.codex', '.codex-b'], false]);
  poe({ '.codex': 'um@exemplo.invalid', ...(real ? { [path.basename(real)]: 'um@exemplo.invalid' } : {}), '.codex-b': 'dois@exemplo.invalid' });
  p = await ver(a, 'codex');
  assert.deepEqual([p.moreThanOneAccount, p.detected.map((d) => d.account)], [true, [1, 2]]);
  poe({ '.codex': 'um@exemplo.invalid', ...(real ? { [path.basename(real)]: 'um@exemplo.invalid' } : {}), '.codex-b': 'fora' });
  p = await ver(a, 'codex');
  assert.deepEqual([p.moreThanOneAccount, p.detected[1].status], [false, 'login_required']);
  assert.equal((await a.api('POST', '/profiles', { provider: 'codex', label: 'Trabalho' })).s, 201);
  p = await ver(a, 'codex');
  assert.equal(p.moreThanOneAccount, true, 'o perfil do MyLoot está em outra conta');
});

test('no máximo duas consultas ao mesmo tempo', async () => {
  const home = casa({ '.claude': [], '.': ['.claude.json'], ...Object.fromEntries(['b', 'c', 'd', 'e'].map((x) => ['.claude-' + x, ['.claude.json']])) });
  const a = await subir({ contas: () => ({ home, env: {} }) });
  estado(a, { padrao: path.join(home, '.claude'), pastas: {}, demora: 150 });
  const p = await ver(a, 'claude');
  assert.equal(p.detected.length, 5);
  const L = log(a).filter((x) => /^auth/.test(x.ev) && path.basename(x.dir) !== '.claude').sort((x, y) => x.t - y.t || (x.ev === 'auth-fim' ? -1 : 1));
  let agora = 0, maior = 0; for (const x of L) { agora += x.ev === 'auth' ? 1 : -1; maior = Math.max(maior, agora); }
  assert.equal(L.length, 8); assert.ok(maior <= 2, String(maior));
});
