// Acesso retirado não volta depois de reabrir, mesmo com o disco falhando na hora. Nada real: pasta temporária, portas 7020-7049.
// MYLOOT_TESTE_APP=<pasta> roda contra outra cópia do app (para ver a falha antes da correção).
'use strict';
const { test, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http'), crypto = require('crypto');
const RAIZ = path.resolve(process.env.MYLOOT_TESTE_APP || path.join(__dirname, '../..'));
const createMobile = require(path.join(RAIZ, 'mobile')), createStore = require(path.join(RAIZ, 'mobile/store')), createPedidos = require(path.join(RAIZ, 'mobile/pedidos'));
const BASE = fs.mkdtempSync(path.join(os.tmpdir(), 'myloot-celular-revogacao-'));
const LEVE = [process.env.MYLOOT_TESTE_LEVE, path.join(__dirname, '../../_ferramentas/teste_leve.js')].find((f) => f && fs.existsSync(f));
if (LEVE) require(LEVE).preparar(__dirname, BASE);
const CASA = path.join(BASE, 'casa'); fs.mkdirSync(CASA); process.env.USERPROFILE = process.env.HOME = CASA;
const CONTA = 'pessoa@exemplo.test', HOST = 'maquina.teste.ts.net', ORIGEM = 'https://' + HOST;
const CONV = crypto.randomUUID(), PART = crypto.randomUUID();
const abertos = []; let n = 0, porta = 7020;

// disco que recusa: gravar, trocar de nome e cortar, nas pastas escolhidas
const real = { openSync: fs.openSync, renameSync: fs.renameSync, truncateSync: fs.truncateSync };
let ruim = null;
const nega = (f) => { if (ruim && ruim(path.resolve(String(f)))) throw Object.assign(new Error('EIO: disco de teste'), { code: 'EIO' }); };
fs.openSync = (f, m, ...x) => { if (/[wa+]/.test(String(m))) nega(f); return real.openSync(f, m, ...x); };
fs.renameSync = (a, b) => { nega(a); return real.renameSync(a, b); };
fs.truncateSync = (f, ...x) => { nega(f); return real.truncateSync(f, ...x); };
afterEach(async () => { ruim = null; for (const a of abertos.splice(0)) await a.fechar(); });

function pede(p, m, rota, headers, corpo) {
  return new Promise((ok, no) => {
    const q = http.request({ host: '127.0.0.1', port: p, method: m, path: rota, agent: false, setHost: false, headers: corpo === undefined ? headers : { 'Content-Length': Buffer.byteLength(corpo), ...headers } }, (r) => { const L = []; r.on('data', (c) => L.push(c)); r.on('end', () => { const t = Buffer.concat(L).toString(); let j = null; try { j = JSON.parse(t); } catch (_) {} ok({ s: r.statusCode, h: r.headers, j, t }); }); });
    q.on('error', no); if (corpo !== undefined) q.write(corpo); q.end();
  });
}
const bisc = (r, k) => [].concat(r.h['set-cookie'] || []).find((x) => x.startsWith(k + '=')).split(';')[0];
const cab = (m, s = {}) => ({ Host: HOST, 'Tailscale-User-Login': CONTA, 'X-Forwarded-Proto': 'https', 'X-Forwarded-For': '100.64.0.2', ...(m === 'POST' ? { Origin: ORIGEM, 'Content-Type': 'application/json', 'X-MyLoot-Mobile': '1' } : {}), ...(s.cookie ? { Cookie: s.cookie } : {}) });
async function subir(raiz) {
  raiz = raiz || path.join(BASE, 'a' + ++n); fs.mkdirSync(raiz, { recursive: true });
  const meta = { id: CONV, title: 'Conversa', state: 'active', updatedAt: 'x', participants: [], pendingRuns: [] };
  const chat = { listar: () => [meta], meta: (id) => (id === CONV ? meta : null), diario: () => ({ events: [], seq: 0 }), compactar: (L) => L, ativos: () => [], semGravar: () => [], assinar: () => () => {} };
  const a = { raiz };
  a.m = createMobile({ data: raiz, publico: path.join(RAIZ, 'public'), chat, video: { listar: () => [], job: () => null }, portaLocal: 7049, logger() {}, limites: { batida: 60, vigia: 60 } });
  a.srv = http.createServer((q, r) => a.m.local(q, r, new URL(q.url, 'http://x')));
  await new Promise((ok) => a.srv.listen(0, '127.0.0.1', ok));
  const lp = a.srv.address().port;
  a.pc = async (acao, d) => { const r = await pede(lp, d ? 'POST' : 'GET', '/api/celular' + (acao ? '/' + acao : ''), { Host: '127.0.0.1:' + lp, 'X-MyLoot-Celular': '1', ...(d ? { 'Content-Type': 'application/json', Origin: 'http://127.0.0.1:' + lp, 'X-MyLoot-Celular-Token': a.tok } : {}) }, d && JSON.stringify(d)); if (r.j?.token) a.tok = r.j.token; return r; };
  a.cel = (m, rota, s, d) => pede(a.porta, m, '/api/mobile' + rota, cab(m, s), m === 'POST' ? JSON.stringify(d || {}) : undefined);
  a.fechar = async () => { const i = abertos.indexOf(a); if (i >= 0) abertos.splice(i, 1); await a.m.parar(); a.srv.closeAllConnections(); a.srv.close(); };
  abertos.push(a);
  await a.pc('');
  return a;
}
async function pareado() {
  const a = await subir();
  for (;;) { a.porta = porta++; assert.ok(porta < 7048); await a.pc('configurar', { conta: CONTA, origem: ORIGEM, porta: a.porta }); if ((await a.pc('ligar', {})).s === 200) break; }
  const p = await a.cel('POST', '/pair', {}, { codigo: (await a.pc('parear', {})).j.codigo, apelido: 'Celular' }); assert.equal(p.s, 202, p.t);
  await a.pc('confirmar', { id: (await a.pc('')).j.solicitacao.id });
  const f = await a.cel('POST', '/pair/finish', { cookie: bisc(p, '__Host-myloot-pair') });
  const s = { cookie: bisc(f, '__Host-myloot-mobile'), id: (await a.pc('')).j.aparelhos[0].id };
  assert.equal((await a.cel('GET', '/session', s)).s, 200);
  return { a, s };
}
// reabre a mesma pasta e tenta entrar com o cookie antigo
async function reentra(a, s) {
  await a.fechar();
  const b = await subir(a.raiz); b.porta = a.porta; await b.m.iniciar();
  let r; try { r = await b.cel('GET', '/session', s); } catch (_) { r = { s: 0 }; }
  return { b, r };
}
const noData = (raiz) => (f) => f.startsWith(path.resolve(raiz) + path.sep);

for (const [nome, alvo] of [
  ['gravação e troca de nome do arquivo falham', (raiz) => (f) => /acesso\.json/.test(f) && noData(raiz)(f)],
  ['a pasta data/mobile inteira recusa', (raiz) => noData(path.join(raiz, 'mobile'))],
  ['o disco dos dados inteiro recusa', noData],
]) for (const acao of ['revogar', 'desligar']) test('5. ' + acao + ': ' + nome + ' → o cookie antigo não entra depois de reabrir', async () => {
  const { a, s } = await pareado();
  ruim = alvo(a.raiz);
  const r = await a.pc(acao, acao === 'revogar' ? { aparelho: s.id } : {});
  assert.equal(r.s, 503);
  assert.notEqual(await a.cel('GET', '/session', s).then((x) => x.s, () => 0), 200);
  await a.fechar(); ruim = null; abertos.push(a); // queda: reabre com o disco bom
  const { b, r: x } = await reentra(a, s);
  assert.notEqual(x.s, 200, 'cookie antigo entrou');
  assert.equal((await b.pc('')).j.aparelhos.length, 0);
});
test('5. nada persiste: avisa para não fechar, fica fechado e, quando o disco volta, grava antes de reabrir', async () => {
  const { a, s } = await pareado();
  ruim = (f) => f.startsWith(path.resolve(BASE));
  assert.equal((await a.pc('revogar', { aparelho: s.id })).s, 503);
  const e = (await a.pc('')).j;
  assert.equal(e.noAr, false); assert.equal(e.naoGravado, true); assert.match(e.erro, /Não feche/);
  await new Promise((ok) => setTimeout(ok, 200)); assert.equal((await a.pc('')).j.noAr, false);
  ruim = null;
  for (let i = 0; i < 100 && !(await a.pc('')).j.noAr; i++) await new Promise((ok) => setTimeout(ok, 30));
  assert.equal((await a.cel('GET', '/session', s)).s, 401);
  const { r } = await reentra(a, s); assert.notEqual(r.s, 200);
});
test('5. depois de gravar, a nota de invalidação sai e um aparelho novo continua valendo ao reabrir', async () => {
  const { a, s } = await pareado();
  ruim = (f) => noData(path.join(a.raiz, 'mobile'))(f) && /acesso/.test(f) && !/invalidado/.test(f);
  await a.pc('permissao', { aparelho: s.id, tipo: 'chat', id: CONV, nivel: null });
  ruim = null;
  for (let i = 0; i < 100 && !(await a.pc('')).j.noAr; i++) await new Promise((ok) => setTimeout(ok, 30));
  const { r } = await reentra(a, s); assert.equal(r.s, 200, 'a nota não pode derrubar quem já estava gravado de novo');
});

// ---------- pedidos que esperavam confirmação ----------
const uuid = () => crypto.randomUUID();
function pedidos(raiz, AP, pode = () => true) {
  const store = createStore(raiz), chat = { meta: () => ({ title: 'x', state: 'active', participants: [{ id: PART }] }), acesso: () => [], pedido: () => null };
  return { store, p: createPedidos({ store, chat, video: {}, podeMandar: pode, falha: (s, c, m) => { throw Object.assign(new Error(m), { status: s, code: c }); } }) };
}
function comPedido() {
  const raiz = path.join(BASE, 'p' + ++n); fs.mkdirSync(raiz);
  const st = createStore(raiz); st.mudar((e) => Object.assign(e, { ligado: true, conta: CONTA, origem: ORIGEM }));
  const ap = st.novoAparelho({ hash: 'a'.repeat(64), apelido: 'C', login: CONTA }).id, mais = st.novoAparelho({ hash: 'b'.repeat(64), apelido: 'D', login: CONTA }).id;
  const um = (aparelho) => ({ id: uuid(), aparelho, tipo: 'chat', item: CONV, corpo: 'c'.repeat(64), texto: 'faça algo', para: [PART], estado: 'confirmar', criadoEm: Date.now(), mudouEm: Date.now(), runs: [] });
  const P = um(ap), Q = um(mais); st.gravarArquivo('pedidos.json', { pedidos: [P, Q] });
  return { raiz, ap, P, Q };
}
for (const [nome, alvo] of [['só pedidos.json recusa', (raiz) => (f) => /[\\/]pedidos\.json/.test(f)], ['o disco dos dados recusa', noData]]) test('5. pedido retirado não volta a esperar confirmação: ' + nome, () => {
  const { raiz, ap, P, Q } = comPedido(), x = pedidos(raiz, ap);
  assert.equal(x.p.aguardando().length, 2);
  ruim = alvo(raiz); x.p.retirar((y) => y.aparelho === ap);
  assert.deepEqual(x.p.aguardando().map((y) => y.id), [Q.id]); assert.ok(x.store.falha);
  assert.equal(x.store.regravar(), false, 'com o pedido por gravar, o remoto continua fechado'); assert.ok(x.store.falha);
  ruim = null;
  const y = pedidos(raiz, ap); // queda e reabertura, com a permissão de volta
  assert.deepEqual(y.p.aguardando().map((z) => z.id), [Q.id]);
  assert.ok(P.id !== Q.id);
});
test('5. com o disco de volta, regravar guarda a retirada e reabre; aparelho que não existe mais não deixa pedido vivo', () => {
  const { raiz, ap, Q } = comPedido(), x = pedidos(raiz, ap);
  x.p.aguardando(); ruim = noData(raiz); x.p.retirar((y) => y.aparelho === ap); ruim = null;
  assert.equal(x.store.regravar(), true); assert.equal(x.store.falha, '');
  const disco = JSON.parse(fs.readFileSync(path.join(raiz, 'mobile', 'pedidos.json'), 'utf8')).pedidos;
  assert.deepEqual(disco.map((p) => p.estado), ['retirado', 'confirmar']);
  const y = pedidos(raiz, ap); y.store.tirarAparelhos((z) => z.id === Q.aparelho);
  assert.equal(pedidos(raiz, ap).p.aguardando().length, 0);
});
