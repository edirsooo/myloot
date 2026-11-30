// Acesso pelo celular, sem subir o MyLoot: relógio controlado, disco que falha e o chat e o vídeo de verdade por dentro. Portas 6760-6779.
'use strict';
const { test, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http'), crypto = require('crypto');
const createMobile = require('../../mobile'), createStore = require('../../mobile/store');
const { projeta } = require('../../mobile/chat');
const createVideo = require('../../video'), { jsonAtomico, sha, revNome } = require('../../video/arquivos');
const RAIZ = path.resolve(__dirname, '../..');
const BASE = fs.mkdtempSync(path.join(os.tmpdir(), 'myloot-celular-unidade-'));
const LEVE = [process.env.MYLOOT_TESTE_LEVE, path.join(RAIZ, '_ferramentas/teste_leve.js')].find((f) => f && fs.existsSync(f));
if (LEVE) require(LEVE).preparar(__dirname, BASE);
const CONTA = 'pessoa@exemplo.test', HOST = 'maquina.teste.ts.net', ORIGEM = 'https://' + HOST, LOCAL = 6760;
const espera = (n) => new Promise((ok) => setTimeout(ok, n));
const PNG = Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), Buffer.alloc(40), Buffer.from('0000000049454e44ae426082', 'hex')]);
const abertos = [];
let n = 0;
afterEach(async () => { for (const a of abertos.splice(0)) { await a.m.parar(); a.srv.closeAllConnections(); a.srv.close(); } });

const CONV = crypto.randomUUID(), PART = crypto.randomUUID(), OUTRA = crypto.randomUUID();
function chatFalso() {
  const metas = new Map([CONV, OUTRA].map((id) => [id, { id, title: 'Conversa de teste', state: 'active', updatedAt: '2026-11-29T00:00:00Z', cwd: 'C:\\segredo', participants: [{ id: PART, label: 'Claude', provider: 'claude', profileId: 'perfil-secreto', cwd: 'C:\\segredo', nativeSessionId: 'nativo-secreto' }], pendingRuns: [] }]));
  const diarios = new Map([CONV, OUTRA].map((id) => [id, { events: [], seq: 0 }])), ouv = new Map();
  return { metas, diarios, listar: () => [...metas.values()], meta: (id) => metas.get(id) || null, diario: (id) => diarios.get(id), compactar: (L) => L, ativos: () => [], semGravar: () => [],
    assinar(id, f) { if (!ouv.has(id)) ouv.set(id, new Set()); ouv.get(id).add(f); return () => ouv.get(id).delete(f); },
    emite(id, type, data) { const d = diarios.get(id); d.events.push({ seq: ++d.seq, ts: 'x', type, data }); for (const f of ouv.get(id) || []) f(); }, ouvintes: (id) => (ouv.get(id) || new Set()).size };
}
async function subir({ raiz, video, limites, porta } = {}) {
  raiz = raiz || path.join(BASE, 'a' + ++n); fs.mkdirSync(raiz, { recursive: true });
  const a = { raiz, agora: Date.now(), logs: [], chat: chatFalso(), porta: porta || 6761 + (n % 18) };
  const vivo = createVideo({ data: raiz, root: RAIZ, settings: () => ({}), readSecrets: () => ({}), send() {}, readBody() {}, serveFile() {}, abrir() {}, integracoes: {}, ipPrivado: () => false, livre: () => null });
  a.m = createMobile({ data: raiz, publico: path.join(RAIZ, 'public'), chat: a.chat, video: video || vivo.interno, portaLocal: LOCAL, logger: (t) => a.logs.push(t), relogio: () => a.agora, limites: { batida: 60, vigia: 100, ...limites } });
  a.srv = http.createServer((q, r) => a.m.local(q, r, new URL(q.url, 'http://x')));
  await new Promise((ok, no) => { a.srv.once('error', no); a.srv.listen(0, '127.0.0.1', ok); });
  a.lp = a.srv.address().port;
  a.pc = async (acao, dados) => {
    const h = { 'X-MyLoot-Celular': '1', ...(dados ? { 'Content-Type': 'application/json', Origin: 'http://127.0.0.1:' + a.lp, 'X-MyLoot-Celular-Token': a.token } : {}) };
    const r = await pede(a.lp, dados ? 'POST' : 'GET', '/api/celular' + (acao ? '/' + acao : ''), { ...h, Host: '127.0.0.1:' + a.lp }, dados && JSON.stringify(dados));
    if (r.j?.token) a.token = r.j.token;
    return r;
  };
  a.cel = (m, rota, o = {}) => pede(a.porta, m, rota, cab(m, o), m === 'POST' ? JSON.stringify(o.corpo || {}) : undefined);
  a.ligar = async () => {
    await a.pc('');
    const c = await a.pc('configurar', { conta: CONTA, origem: ORIGEM, porta: a.porta }); assert.equal(c.s, 200, c.t);
    const l = await a.pc('ligar', {}); assert.equal(l.s, 200, l.t); assert.equal(l.j.noAr, true);
  };
  a.codigo = async () => (await a.pc('parear', {})).j.codigo;
  a.parear = async (apelido = 'Celular') => {
    const p = await a.cel('POST', '/api/mobile/pair', { corpo: { codigo: await a.codigo(), apelido } }); assert.equal(p.s, 202, p.t);
    const par = biscoito(p, '__Host-myloot-pair'), e = (await a.pc('')).j;
    assert.equal((await a.pc('confirmar', { id: e.solicitacao.id })).s, 200);
    const f = await a.cel('POST', '/api/mobile/pair/finish', { cookie: par }); assert.equal(f.s, 200, f.t);
    const s = { cookie: biscoito(f, '__Host-myloot-mobile'), id: (await a.pc('')).j.aparelhos.at(-1).id };
    s.csrf = (await a.cel('GET', '/api/mobile/session', s)).j.csrf;
    return s;
  };
  a.permite = async (s, tipo, id, nivel = 'ver') => { const r = await a.pc('permissao', { aparelho: s.id, tipo, id, nivel }); assert.equal(r.s, 200, r.t); };
  abertos.push(a);
  return a;
}
const cab = (m, o) => ({ Host: HOST, 'Tailscale-User-Login': CONTA, 'X-Forwarded-Proto': 'https', 'X-Forwarded-For': '100.64.0.2', ...(m === 'POST' ? { Origin: ORIGEM, 'Content-Type': 'application/json', 'X-MyLoot-Mobile': '1' } : {}),
  ...(o.cookie ? { Cookie: o.cookie } : {}), ...(o.csrf && m === 'POST' ? { 'X-MyLoot-CSRF': o.csrf } : {}), ...o.h });
function pede(porta, m, rota, headers, corpo) {
  return new Promise((ok, no) => {
    const q = http.request({ host: '127.0.0.1', port: porta, method: m, path: rota, headers: corpo === undefined ? headers : { 'Content-Length': Buffer.byteLength(corpo), ...headers }, agent: false, setHost: false }, (r) => {
      const L = []; r.on('data', (c) => L.push(c)); r.on('error', no); r.on('end', () => { const b = Buffer.concat(L), t = b.toString('utf8'); let j = null; try { j = JSON.parse(t); } catch (_) {} ok({ s: r.statusCode, h: r.headers, j, t, b }); });
    });
    q.on('error', no); if (corpo !== undefined) q.write(corpo); q.end();
  });
}
const biscoito = (r, nome) => { const c = [].concat(r.h['set-cookie'] || []).find((x) => x.startsWith(nome + '=')); return c && c.split(';')[0]; };
async function ate(fn, prazo = 5000) { const f = Date.now() + prazo; for (;;) { const r = await fn(); if (r) return r; if (Date.now() > f) throw new Error('prazo: ' + fn); await espera(20); } }
function ouvir(a, s, rota) {
  const o = { t: '' };
  o.q = http.request({ host: '127.0.0.1', port: a.porta, path: rota, headers: cab('GET', s), agent: false, setHost: false }, (r) => { o.s = r.statusCode; r.setEncoding('utf8'); r.on('data', (c) => { o.t += c; }); r.on('close', () => { o.fim = true; }); r.on('error', () => {}); });
  o.q.on('error', () => { o.fim = true; }); o.q.end();
  return o;
}
// disco que falha: o arquivo provisório vira uma pasta
const estraga = (a) => fs.mkdirSync(path.join(a.raiz, 'mobile', 'acesso.json.tmp'));
const conserta = (a) => fs.renameSync(path.join(a.raiz, 'mobile', 'acesso.json.tmp'), path.join(a.raiz, 'mobile', 'tmp-velho-' + crypto.randomUUID()));

test('desligado: não cria pasta, não abre porta e a gestão exige origem, cabeçalho e código da sessão local', async () => {
  const a = await subir();
  await a.m.iniciar();
  assert.equal(fs.existsSync(path.join(a.raiz, 'mobile')), false);
  await assert.rejects(a.cel('GET', '/'), /ECONNREFUSED/);
  await a.pc('');
  const base = { Host: '127.0.0.1:' + a.lp, 'X-MyLoot-Celular': '1', 'Content-Type': 'application/json', Origin: 'http://127.0.0.1:' + a.lp, 'X-MyLoot-Celular-Token': a.token };
  for (const muda of [{ Host: HOST }, { Host: 'localhost:' + a.lp }, { Origin: ORIGEM }, { Origin: undefined }, { 'X-MyLoot-Celular': undefined }, { 'X-MyLoot-Celular-Token': '0'.repeat(64) }, { 'X-MyLoot-Celular-Token': undefined }, { 'X-Forwarded-For': '1.2.3.4' }, { 'Tailscale-User-Login': CONTA }, { 'Sec-Fetch-Site': 'cross-site' }]) {
    const h = Object.fromEntries(Object.entries({ ...base, ...muda }).filter(([, v]) => v !== undefined));
    assert.equal((await pede(a.lp, 'POST', '/api/celular/configurar', h, JSON.stringify({ conta: CONTA, origem: ORIGEM, porta: a.porta }))).s, 403, JSON.stringify(muda));
  }
  for (const acao of ['parear', 'confirmar']) assert.equal((await a.pc(acao, acao === 'parear' ? {} : { id: 'x' })).s, 409);
  assert.equal((await a.pc('ligar', {})).s, 409);
  for (const origem of ['http://' + HOST, 'https://exemplo.com', 'https://127.0.0.1', ORIGEM + '/x', 'https://u:p@' + HOST, ORIGEM + '?a=1', 'https://ts.net', 'https://a.ts.net.evil.com', 'https://ts.net.']) assert.equal((await a.pc('configurar', { conta: CONTA, origem, porta: a.porta })).s, 400, origem);
  for (const porta of [LOCAL, 80, '6761', 70000]) assert.equal((await a.pc('configurar', { conta: CONTA, origem: ORIGEM, porta })).s, 400);
  assert.equal((await a.pc('configurar', { conta: 'a b', origem: ORIGEM, porta: a.porta })).s, 400);
  assert.equal((await a.pc('configurar', { conta: CONTA, origem: ORIGEM, porta: a.porta, extra: 1 })).s, 400);
  assert.equal(fs.existsSync(path.join(a.raiz, 'mobile')), false, 'recusa não grava nada');
});

test('porta ocupada: não liga e avisa', async () => {
  const a = await subir(), dono = http.createServer();
  await new Promise((ok) => dono.listen(a.porta, '127.0.0.1', ok));
  await a.pc(''); await a.pc('configurar', { conta: CONTA, origem: ORIGEM, porta: a.porta });
  const r = await a.pc('ligar', {});
  assert.equal(r.s, 409); assert.match(r.j.erro, /já está em uso/);
  assert.equal((await a.pc('')).j.ligado, false);
  await new Promise((ok) => dono.close(ok));
});

test('pareamento: expiração, tentativas, janela nova e consumo concorrente', async () => {
  const a = await subir(); await a.ligar();
  const tenta = (codigo, apelido = 'X') => a.cel('POST', '/api/mobile/pair', { corpo: { codigo, apelido } });
  assert.equal((await tenta('12345678')).s, 403, 'sem janela aberta');
  let c = await a.codigo();
  assert.match(c, /^\d{8}$/);
  assert.ok(!fs.readFileSync(path.join(a.raiz, 'mobile', 'acesso.json'), 'utf8').includes(c));
  a.agora += 5 * 60e3; assert.equal((await tenta(c)).s, 403, 'vencido');
  c = await a.codigo(); const c2 = await a.codigo();
  assert.equal((await tenta(c)).s, c === c2 ? 202 : 403, 'a janela nova invalida a anterior');
  c = await a.codigo();
  const errado = c === '00000000' ? '00000001' : '00000000';
  for (let i = 0; i < 5; i++) assert.equal((await tenta(errado)).s, 403);
  assert.equal((await tenta(c)).s, 403, 'cinco tentativas erradas acabam com o código');
  c = await a.codigo();
  const L = await Promise.all(Array.from({ length: 4 }, (_, i) => tenta(c, 'Aparelho ' + i)));
  assert.equal(L.filter((r) => r.s === 202).length, 1, 'só um consome');
  assert.equal(L.filter((r) => r.s === 403).length, 3);
  for (const corpo of [{ codigo: 1, apelido: 'a' }, { codigo: c, apelido: '' }, { codigo: c, apelido: 'a', id: 1 }, { codigo: c, apelido: '\u202e' }]) assert.equal((await a.cel('POST', '/api/mobile/pair', { corpo })).s, 400);
});

test('limite global de tentativas de pareamento, seja qual for a janela', async () => {
  const a = await subir(); await a.ligar();
  let s; for (let i = 0; i < 31; i++) { if (i % 4 === 0) await a.codigo(); s = (await a.cel('POST', '/api/mobile/pair', { corpo: { codigo: 'abcdefgh', apelido: 'X' } })).s; }
  assert.equal(s, 429);
});

test('troca: só o navegador solicitante, uma vez, depois da confirmação no PC; recusa e cancelamento encerram', async () => {
  const a = await subir(); await a.ligar();
  const p = await a.cel('POST', '/api/mobile/pair', { corpo: { codigo: await a.codigo(), apelido: ' Meu   celular ' } });
  const ck = [].concat(p.h['set-cookie'])[0];
  assert.match(ck, /^__Host-myloot-pair=[\w-]{43}; Path=\/; Secure; HttpOnly; SameSite=Strict; Max-Age=300$/);
  const par = biscoito(p, '__Host-myloot-pair'), fim = (o) => a.cel('POST', '/api/mobile/pair/finish', o);
  assert.equal((await fim({ cookie: par })).s, 202, 'ainda sem confirmar');
  assert.equal((await a.cel('GET', '/api/mobile/session', { cookie: par.replace('pair', 'mobile') })).s, 401, 'o cookie do pareamento não é sessão');
  const e = (await a.pc('')).j; assert.equal(e.solicitacao.apelido, 'Meu celular');
  await a.pc('confirmar', { id: e.solicitacao.id });
  assert.equal((await fim({})).s, 410, 'outro navegador, sem o cookie');
  assert.equal((await fim({ cookie: '__Host-myloot-pair=' + 'A'.repeat(43) })).s, 410);
  const L = await Promise.all([fim({ cookie: par }), fim({ cookie: par }), fim({ cookie: par })]);
  assert.deepEqual(L.map((r) => r.s).sort(), [200, 410, 410]);
  const ok = L.find((r) => r.s === 200);
  assert.match([].concat(ok.h['set-cookie']).find((x) => x.startsWith('__Host-myloot-mobile')), /=[\w-]{43}; Path=\/; Secure; HttpOnly; SameSite=Strict; Max-Age=2592000$/);
  const sess = (await a.cel('GET', '/api/mobile/session', { cookie: biscoito(ok, '__Host-myloot-mobile') })).j;
  assert.deepEqual(sess.itens, { chat: {}, video: {} }, 'começa sem nada compartilhado');
  // recusado no PC
  const p2 = await a.cel('POST', '/api/mobile/pair', { corpo: { codigo: await a.codigo(), apelido: 'B' } });
  await a.pc('recusar', { id: (await a.pc('')).j.solicitacao.id });
  assert.equal((await fim({ cookie: biscoito(p2, '__Host-myloot-pair') })).s, 410);
  // cancelado no PC e vencido
  const p3 = await a.cel('POST', '/api/mobile/pair', { corpo: { codigo: await a.codigo(), apelido: 'C' } });
  await a.pc('cancelar-pareamento', {});
  assert.equal((await fim({ cookie: biscoito(p3, '__Host-myloot-pair') })).s, 410);
  const p4 = await a.cel('POST', '/api/mobile/pair', { corpo: { codigo: await a.codigo(), apelido: 'D' } });
  a.agora += 5 * 60e3;
  assert.equal((await fim({ cookie: biscoito(p4, '__Host-myloot-pair') })).s, 410);
  assert.equal((await a.pc('')).j.aparelhos.length, 1);
  const disco = fs.readFileSync(path.join(a.raiz, 'mobile', 'acesso.json'), 'utf8') + fs.readFileSync(path.join(a.raiz, 'mobile', 'auditoria.jsonl'), 'utf8');
  for (const s of [par, biscoito(ok, '__Host-myloot-mobile')]) assert.ok(!disco.includes(s.split('=')[1]), 'credencial não vai para o disco');
  assert.ok(!a.logs.join().includes(par.split('=')[1]));
});

test('sessão: sete dias sem uso, 30 dias no máximo, cookie repetido e CSRF', async () => {
  const a = await subir(); await a.ligar();
  let s = await a.parear();
  const ve = () => a.cel('GET', '/api/mobile/session', s).then((r) => r.s);
  for (let i = 0; i < 4; i++) { a.agora += 6.9 * 86400e3; assert.equal(await ve(), 200, 'uso renova o prazo'); }
  a.agora += 2.5 * 86400e3; assert.equal(await ve(), 401, 'no máximo 30 dias');
  s = await a.parear(); a.agora += 7 * 86400e3; assert.equal(await ve(), 401, 'sete dias sem uso');
  s = await a.parear();
  assert.equal((await a.cel('GET', '/api/mobile/session', { cookie: s.cookie + '; ' + s.cookie })).s, 401, 'cookie dobrado não vale');
  const t = await a.parear('Outro');
  for (const o of [{ cookie: s.cookie }, { cookie: s.cookie, csrf: 'x' }, { cookie: s.cookie, csrf: t.csrf }]) assert.equal((await a.cel('POST', '/api/mobile/logout', o)).s, 403);
  for (const h of [{ Origin: 'https://evil.ts.net' }, { Origin: 'null' }, { 'X-MyLoot-Mobile': '0' }, { 'Sec-Fetch-Site': 'cross-site' }, { 'Sec-Fetch-Site': 'same-site' }]) assert.equal((await a.cel('POST', '/api/mobile/logout', { ...s, h })).s, 403, JSON.stringify(h));
  for (const h of [{ 'Content-Type': 'text/plain' }, { 'Content-Encoding': 'gzip' }]) assert.equal((await a.cel('POST', '/api/mobile/logout', { ...s, h })).s, 400);
  assert.equal((await a.cel('POST', '/api/mobile/logout', { ...s, corpo: { a: 1 } })).s, 400);
  assert.equal((await a.cel('POST', '/api/mobile/logout', { ...s, corpo: { a: 'x'.repeat(9000) } })).s, 413);
  assert.equal((await a.cel('POST', '/api/mobile/logout', s)).s, 200);
  assert.equal(await ve(), 401);
  assert.equal((await a.cel('GET', '/api/mobile/session', t)).s, 200, 'sair de um aparelho não mexe no outro');
});

test('permissão por aparelho e por item, retirada durante o SSE e revogação durante o SSE', async () => {
  const a = await subir(); await a.ligar();
  const s = await a.parear('A'), t = await a.parear('B');
  const rota = '/api/mobile/chat/' + CONV;
  assert.deepEqual([(await a.cel('GET', rota, s)).s, (await a.cel('GET', '/api/mobile/chat/' + crypto.randomUUID(), s)).s], [404, 404]);
  assert.equal((await a.cel('GET', rota, s)).t, (await a.cel('GET', '/api/mobile/chat/' + crypto.randomUUID(), s)).t, 'item fora do escopo responde igual a item inexistente');
  await a.permite(s, 'chat', CONV);
  assert.equal((await a.cel('GET', rota, s)).s, 200);
  assert.equal((await a.cel('GET', rota, t)).s, 404, 'o outro aparelho não ganhou nada');
  assert.equal((await a.cel('GET', '/api/mobile/chat/' + OUTRA, s)).s, 404);
  assert.deepEqual((await a.cel('GET', '/api/mobile/chat', s)).j.itens.map((x) => x.id), [CONV]);
  await a.permite(t, 'chat', CONV); await a.permite(s, 'chat', OUTRA);
  const es = ouvir(a, s, rota + '/events'), es2 = ouvir(a, s, '/api/mobile/chat/' + OUTRA + '/events'), et = ouvir(a, t, rota + '/events');
  await ate(() => [es, es2, et].every((x) => x.t.includes(': ok')));
  a.chat.emite(CONV, 'message.final', { messageId: 'm1', text: 'oi' });
  await ate(() => es.t.includes('"oi"') && et.t.includes('"oi"'));
  assert.ok(!es2.t.includes('"oi"'));
  await a.permite(s, 'chat', CONV, null);
  await ate(() => es.fim);
  a.chat.emite(CONV, 'message.final', { messageId: 'm2', text: 'depois' });
  a.chat.emite(OUTRA, 'message.final', { messageId: 'm3', text: 'outra' });
  await ate(() => et.t.includes('"depois"') && es2.t.includes('"outra"'));
  assert.ok(!es.t.includes('depois'), 'retirar o item encerra só o fluxo dele');
  assert.equal((await a.pc('revogar', { aparelho: s.id })).s, 200);
  await ate(() => es2.fim);
  assert.equal((await a.cel('GET', '/api/mobile/session', s)).s, 401);
  assert.equal(et.fim, undefined);
  await a.pc('desligar', {});
  await ate(() => et.fim);
  await assert.rejects(a.cel('GET', '/', t), /ECONNREFUSED/);
  assert.equal(a.chat.ouvintes(CONV) + a.chat.ouvintes(OUTRA), 0, 'sem ouvinte esquecido');
  await a.pc('ligar', {});
  assert.equal((await a.cel('GET', '/api/mobile/session', t)).s, 401, 'desligar invalida as sessões');
});

test('SSE: cursor, retomada, sessão que vence no meio e limite de fluxos', async () => {
  const a = await subir(); await a.ligar();
  const s = await a.parear(); await a.permite(s, 'chat', CONV);
  for (let i = 0; i < 5; i++) a.chat.emite(CONV, 'message.final', { messageId: 'm' + i, text: 't' + i });
  const r = '/api/mobile/chat/' + CONV + '/events', e = ouvir(a, s, r + '?after=3');
  await ate(() => e.t.includes('"t4"'));
  assert.ok(!e.t.includes('"t2"')); assert.match(e.t, /id: 5\nevent: chat/);
  assert.equal((await a.cel('GET', r + '?after=9', s)).j.erro.code, 'cursor_invalid');
  for (const q of ['?after=-1', '?after=1&after=2', '?after=1&x=2', '?after=%31']) assert.ok((await a.cel('GET', r + q, s)).s >= 400, q);
  const mais = [ouvir(a, s, r), ouvir(a, s, r), ouvir(a, s, r)];
  await ate(() => mais.every((x) => x.t.includes(': ok')));
  assert.equal((await a.cel('GET', r, s)).s, 429);
  mais[0].q.destroy();
  await ate(async () => { const x = ouvir(a, s, r); await espera(60); x.q.destroy(); return x.s === 200; });
  await ate(() => /: ping/.test(e.t));
  a.agora += 8 * 86400e3; // o computador dormiu: ao acordar a sessão já venceu
  await ate(() => e.fim);
});

test('o corpo que chega devagar não passa por cima da revogação', async () => {
  const a = await subir(); await a.ligar();
  const s = await a.parear();
  const r = await new Promise((ok) => {
    const corpo = '{}', q = http.request({ host: '127.0.0.1', port: a.porta, method: 'POST', path: '/api/mobile/logout', headers: { ...cab('POST', s), 'Content-Length': 2 }, agent: false, setHost: false }, (x) => { x.resume(); ok(x.statusCode); });
    q.on('error', () => ok('caiu')); q.write(corpo[0]);
    setTimeout(async () => { await a.pc('revogar', { aparelho: s.id }); q.end(corpo[1]); }, 80);
  });
  assert.ok(r === 'caiu' || r === 401, String(r));
});

test('reinício: guarda sessões, permissões e revogações; perde o pareamento incompleto', async () => {
  const a = await subir(); await a.ligar();
  const s = await a.parear('Fica'), t = await a.parear('Sai'); await a.permite(s, 'chat', CONV, 'pedir');
  await a.pc('revogar', { aparelho: t.id });
  const p = await a.cel('POST', '/api/mobile/pair', { corpo: { codigo: await a.codigo(), apelido: 'Meio' } });
  await a.pc('confirmar', { id: (await a.pc('')).j.solicitacao.id });
  await a.m.parar();
  const b = await subir({ raiz: a.raiz, porta: a.porta }); await b.m.iniciar();
  assert.equal((await b.cel('GET', '/api/mobile/session', s)).j.itens.chat[CONV], 'pedir');
  assert.notEqual((await b.cel('GET', '/api/mobile/session', s)).j.csrf, s.csrf);
  assert.equal((await b.cel('POST', '/api/mobile/logout', s)).s, 403, 'o código antigo da tela não vale mais');
  assert.equal((await b.cel('GET', '/api/mobile/session', t)).s, 401);
  assert.equal((await b.cel('POST', '/api/mobile/pair/finish', { cookie: biscoito(p, '__Host-myloot-pair') })).s, 410);
});

test('abertura com a porta ocupada: insiste até a outra cópia fechar', async () => {
  const a = await subir(); await a.ligar(); const s = await a.parear(); await a.m.parar();
  const dono = http.createServer(); await new Promise((ok) => dono.listen(a.porta, '127.0.0.1', ok));
  const b = await subir({ raiz: a.raiz, porta: a.porta }); await b.m.iniciar();
  assert.equal((await b.pc('')).j.noAr, false); assert.match((await b.pc('')).j.erro, /já está em uso/);
  await new Promise((ok) => dono.close(ok));
  await ate(async () => (await b.pc('')).j.noAr);
  assert.equal((await b.cel('GET', '/api/mobile/session', s)).s, 200);
});

test('falha de gravação: bloqueia o remoto, mantém o PC e volta sozinha; parear sem gravar não cria sessão', async () => {
  const a = await subir({ limites: { vigia: 1e9 } }); await a.ligar();
  const s = await a.parear(); await a.permite(s, 'chat', CONV);
  const e = ouvir(a, s, '/api/mobile/chat/' + CONV + '/events'); await ate(() => e.t.includes(': ok'));
  const p = await a.cel('POST', '/api/mobile/pair', { corpo: { codigo: await a.codigo(), apelido: 'Novo' } });
  await a.pc('confirmar', { id: (await a.pc('')).j.solicitacao.id });
  estraga(a);
  assert.equal((await a.cel('POST', '/api/mobile/pair/finish', { cookie: biscoito(p, '__Host-myloot-pair') })).s, 503);
  await ate(() => e.fim);
  assert.equal((await a.cel('GET', '/api/mobile/session', s)).s, 503);
  assert.equal((await a.cel('GET', '/')).s, 503);
  const pc = await a.pc(''); assert.equal(pc.s, 200, 'o PC continua'); assert.match(pc.j.erro, /gravar/); assert.equal(pc.j.aparelhos.length, 1);
  conserta(a);
  await a.pc('ligar', {});
  assert.equal((await a.cel('GET', '/api/mobile/session', s)).s, 200);
});

for (const acao of ['revogar', 'permissao', 'desligar']) {
  test('falha de gravação ao ' + acao + ': vale na hora e uma reabertura não devolve o acesso', async () => {
    const a = await subir({ limites: { vigia: 1e9 } }); await a.ligar();
    const s = await a.parear(); await a.permite(s, 'chat', CONV);
    estraga(a);
    const r = await a.pc(acao, { revogar: { aparelho: s.id }, permissao: { aparelho: s.id, tipo: 'chat', id: CONV, nivel: null }, desligar: {} }[acao]);
    assert.equal(r.s, 503); assert.equal((await a.pc('')).j.naoGravado, true);
    if (acao === 'desligar') await assert.rejects(a.cel('GET', '/api/mobile/session', s)); else assert.equal((await a.cel('GET', '/api/mobile/session', s)).s, 503);
    await a.m.parar();
    const b = await subir({ raiz: a.raiz, porta: a.porta }); await b.m.iniciar();
    assert.equal((await b.pc('')).j.ligado, false);
    await assert.rejects(b.cel('GET', '/api/mobile/session', s), /ECONNREFUSED/);
  });
}

test('pasta copiada para outra instalação: ignora as credenciais; arquivo danificado abre desligado', async () => {
  const a = await subir(); await a.ligar(); const s = await a.parear(); await a.m.parar();
  const outra = path.join(BASE, 'copia' + n); fs.cpSync(a.raiz, outra, { recursive: true });
  const b = await subir({ raiz: outra, porta: a.porta }); await b.m.iniciar();
  const e = (await b.pc('')).j; assert.equal(e.ligado, false); assert.match(e.erro, /outra instalação/);
  await assert.rejects(b.cel('GET', '/api/mobile/session', s), /ECONNREFUSED/);
  await b.ligar(); assert.equal((await b.cel('GET', '/api/mobile/session', s)).s, 401); await b.m.parar();
  fs.writeFileSync(path.join(a.raiz, 'mobile', 'acesso.json'), '{"v":1,"lig');
  const c = await subir({ raiz: a.raiz, porta: a.porta }); await c.m.iniciar();
  assert.equal((await c.pc('')).j.ligado, false); assert.match((await c.pc('')).j.erro, /danificado/);
});

test('mudar conta, endereço ou porta desliga e retira os aparelhos', async () => {
  const a = await subir(); await a.ligar(); const s = await a.parear();
  assert.equal((await a.pc('configurar', { conta: 'outra@exemplo.test', origem: ORIGEM, porta: a.porta })).s, 200);
  assert.equal((await a.pc('')).j.ligado, false);
  await assert.rejects(a.cel('GET', '/', s), /ECONNREFUSED/);
  await a.pc('configurar', { conta: CONTA, origem: ORIGEM, porta: a.porta }); await a.pc('ligar', {});
  assert.equal((await a.cel('GET', '/api/mobile/session', s)).s, 401);
});

test('revogar o aparelho encerra também o pareamento que ele tinha pendente; parear de novo troca a credencial', async () => {
  const a = await subir(); await a.ligar(); const s = await a.parear('Meu');
  const p = await a.cel('POST', '/api/mobile/pair', { cookie: s.cookie, corpo: { codigo: await a.codigo(), apelido: 'Meu 2' } });
  await a.pc('confirmar', { id: (await a.pc('')).j.solicitacao.id });
  await a.pc('revogar', { aparelho: s.id });
  assert.equal((await a.cel('POST', '/api/mobile/pair/finish', { cookie: biscoito(p, '__Host-myloot-pair') })).s, 410);
  const t = await a.parear('Meu');
  const q = await a.cel('POST', '/api/mobile/pair', { cookie: t.cookie, corpo: { codigo: await a.codigo(), apelido: 'Meu 3' } });
  await a.pc('confirmar', { id: (await a.pc('')).j.solicitacao.id });
  assert.equal((await a.cel('POST', '/api/mobile/pair/finish', { cookie: biscoito(q, '__Host-myloot-pair') + '; ' + t.cookie })).s, 200);
  assert.equal((await a.cel('GET', '/api/mobile/session', t)).s, 401);
  assert.deepEqual((await a.pc('')).j.aparelhos.map((x) => x.apelido), ['Meu 3']);
});

test('limite de pedidos por aparelho', async () => {
  const a = await subir({ limites: { aparelho: 20 } }); await a.ligar(); const s = await a.parear();
  let r; for (let i = 0; i < 30; i++) r = await a.cel('GET', '/api/mobile/session', s);
  assert.equal(r.s, 429);
});

test('projeção: caminhos, perfis, códigos nativos, argumentos e textos de erro ficam no computador', () => {
  const X = 'C:\\Users\\alguem\\SEGREDO';
  const L = [['tool.started', { itemId: 'i', name: X, summary: X, input: X, status: 'running' }], ['tool.finished', { itemId: 'i', name: 'Terminal', summary: X, status: 'done' }], ['run.error', { code: 'x', message: X, retryable: true }],
    ['run.state', { status: 'failed', reason: X }], ['approval.requested', { approvalId: 'a', kind: 'tool', title: 'Terminal', tool: X, description: X, options: [{ id: 'allow', label: X }], expiresAt: 't' }],
    ['session.changed', { state: 'active', cwd: X }], ['message.user', { messageId: 'm', text: 'Edição de vídeo no MyLoot. Revisão 2.\n\nPasta de trabalho: ' + X, participantIds: [], runs: [], prompt: X }]];
  for (const [type, data] of L) assert.ok(!JSON.stringify(projeta({ seq: 1, ts: 't', type, data, cwd: X })).includes('SEGREDO'), type);
  assert.equal(projeta({ seq: 1, type: 'qualquer.novo', data: { X } }), null);
  const q = projeta({ seq: 1, ts: 't', type: 'approval.requested', data: { approvalId: 'a', kind: 'question', title: 'Pergunta', questions: [{ question: 'Cor?', header: 'Cor', options: [{ label: 'Azul', description: 'd' }] }], options: [{ id: 'allow' }] } });
  assert.deepEqual(q.dados.acoes, []); assert.equal(q.dados.soNoComputador, false); assert.equal(q.dados.perguntas[0].opcoes[0].rotulo, 'Azul');
  assert.equal(projeta({ seq: 1, type: 'approval.requested', data: { kind: 'tool', title: 'Terminal' } }).dados.soNoComputador, true);
});

// ---------- vídeo ----------
function edicao(a, rev = 1, extra = {}) {
  const id = 'vj-' + crypto.randomBytes(12).toString('hex'), dir = path.join(a.raiz, 'video-jobs', id, 'revisoes', revNome(rev));
  fs.mkdirSync(dir, { recursive: true });
  const j = { id, titulo: 'Edição de teste', revisao: rev, direcao: 'SEGREDO', pastaTrabalho: 'C:\\SEGREDO', criadoEm: '2026-11-29T00:00:00Z', atualizadoEm: '2026-11-29T00:00:00Z', ...extra };
  jsonAtomico(path.join(a.raiz, 'video-jobs', id, 'job.json'), j);
  return { id, dir, j };
}
function quadro(dir, rev, t, buf = PNG, muda = {}) {
  fs.writeFileSync(path.join(dir, 'ultimo.png'), buf);
  fs.writeFileSync(path.join(dir, 'ultimo.json'), JSON.stringify({ rev, t, sha256: sha(buf), arquivo: 'ultimo.png', ...muda }));
}
async function comVideo(opts) {
  const a = await subir(opts); await a.ligar(); const s = await a.parear(), v = edicao(a);
  await a.permite(s, 'video', v.id);
  const det = () => a.cel('GET', '/api/mobile/video/' + v.id, s).then((r) => r.j);
  const frame = (rev, seq) => a.cel('GET', '/api/mobile/video/' + v.id + '/frame?rev=' + rev + '&v=' + seq, s);
  return { a, s, v, det, frame };
}
const vira = () => espera(520); // o quadro é relido no máximo duas vezes por segundo

test('vídeo: quadro sintético, revisão, sequência, integridade, tipo e tamanho', async () => {
  const { a, s, v, det, frame } = await comVideo();
  assert.equal((await det()).quadro, null);
  quadro(v.dir, 1, 3.5);
  let q = (await det()).quadro;
  assert.equal(q.rev, 1); assert.equal(q.t, 3.5);
  const r = await frame(1, q.seq);
  assert.equal(r.s, 200); assert.equal(r.h['content-type'], 'image/png'); assert.ok(r.b.equals(PNG)); assert.equal(r.h['cache-control'], 'no-store'); assert.equal(r.h['x-content-type-options'], 'nosniff');
  for (const [rev, seq] of [[2, q.seq], [1, 'f'.repeat(24)], [0, q.seq], [1, 'x'], ['1.0', q.seq]]) assert.ok((await frame(rev, seq)).s >= 400);
  const rota = '/api/mobile/video/' + v.id + '/frame';
  for (const x of ['', '?rev=1', '?v=' + q.seq, '?rev=1&v=' + q.seq + '&arquivo=job.json', '?rev=1&rev=1&v=' + q.seq]) assert.ok((await a.cel('GET', rota + x, s)).s >= 400, x);
  const bom = q.seq;
  const ruins = [[Buffer.concat([PNG]), { sha256: '0'.repeat(64) }], [Buffer.from('<html>' + 'x'.repeat(60)), {}], [Buffer.concat([PNG.subarray(0, 8), Buffer.alloc(2 * 1024 * 1024), PNG.subarray(-12)]), {}], [PNG, { rev: 2 }], [PNG, { t: -1 }], [PNG, { t: '4' }], [PNG, { arquivo: '../../../job.json' }], [PNG, { arquivo: 'C:\\x.png' }]];
  for (const [buf, muda] of ruins) { await vira(); quadro(v.dir, 1, 9, buf, muda); assert.equal((await det()).quadro.seq, bom, JSON.stringify(muda)); }
  await vira(); quadro(v.dir, 1, 10); q = (await det()).quadro; assert.equal(q.t, 10);
  assert.equal((await frame(1, bom)).s, 200, 'o quadro anterior ainda confere por um instante');
  const j2 = { ...v.j, revisao: 2 }; fs.mkdirSync(path.join(v.dir, '..', revNome(2))); jsonAtomico(path.join(a.raiz, 'video-jobs', v.id, 'job.json'), j2);
  assert.equal((await det()).quadro, null, 'revisão nova não herda o quadro da anterior');
  assert.equal((await frame(1, q.seq)).s, 404);
  const t = JSON.stringify(await det()); assert.ok(!t.includes('SEGREDO'));
  assert.deepEqual((await a.cel('GET', '/api/mobile/video', s)).j.itens.map((x) => x.id), [v.id]);
});

test('vídeo: junction, link simbólico e hardlink não tiram a leitura da pasta da revisão', async () => {
  const { a, s, v, det } = await comVideo();
  const fora = path.join(BASE, 'fora' + n); fs.mkdirSync(fora); quadro(fora, 1, 1);
  // a própria pasta da revisão vira junction
  fs.renameSync(v.dir, v.dir + '-velha'); fs.symlinkSync(fora, v.dir, 'junction');
  assert.equal((await det()).quadro, null); assert.equal((await det()).situacao.estado, 'idle');
  fs.renameSync(v.dir, v.dir + '-j'); fs.renameSync(v.dir + '-velha', v.dir);
  // a pasta de cima vira junction
  const rs = path.dirname(v.dir), foraRs = path.join(BASE, 'foraRs' + n); fs.mkdirSync(path.join(foraRs, revNome(1)), { recursive: true }); quadro(path.join(foraRs, revNome(1)), 1, 1);
  fs.renameSync(rs, rs + '-velha'); fs.symlinkSync(foraRs, rs, 'junction'); await vira();
  assert.equal((await det()).quadro, null);
  fs.renameSync(rs, rs + '-j'); fs.renameSync(rs + '-velha', rs);
  // arquivo ligado a outro lugar
  quadro(v.dir, 1, 2); fs.renameSync(path.join(v.dir, 'ultimo.png'), path.join(v.dir, 'x.png')); fs.linkSync(path.join(fora, 'ultimo.png'), path.join(v.dir, 'ultimo.png')); await vira();
  assert.equal((await det()).quadro, null, 'hardlink');
  let pode = true; try { fs.symlinkSync(path.join(fora, 'ultimo.png'), path.join(v.dir, 'y.png'), 'file'); } catch (_) { pode = false; }
  if (pode) { fs.renameSync(path.join(v.dir, 'ultimo.png'), path.join(v.dir, 'z.png')); fs.renameSync(path.join(v.dir, 'y.png'), path.join(v.dir, 'ultimo.png')); await vira(); assert.equal((await det()).quadro, null, 'link simbólico'); }
  else console.log('  (link simbólico de arquivo não pôde ser criado nesta conta do Windows; junction e hardlink conferidos)');
  // a edição inteira é uma junction: nem existe para o celular
  const id = 'vj-' + crypto.randomBytes(12).toString('hex'); fs.symlinkSync(path.join(a.raiz, 'video-jobs', v.id), path.join(a.raiz, 'video-jobs', id), 'junction');
  assert.equal((await a.pc('permissao', { aparelho: s.id, tipo: 'video', id, nivel: 'ver' })).s, 404);
});

test('vídeo: SSE com progresso e quadro, etapa com caminho escondida e edição sumida', async () => {
  const { a, s, v } = await comVideo();
  const e = ouvir(a, s, '/api/mobile/video/' + v.id + '/events');
  await ate(() => e.t.includes('event: estado'));
  fs.writeFileSync(path.join(v.dir, 'estado.json'), JSON.stringify({ rev: 1, estado: 'running', progresso: 0.4, tAtual: 2, etapa: 'Lendo C:\\SEGREDO\\x', atualizadoEm: new Date().toISOString() }));
  quadro(v.dir, 1, 2);
  await ate(() => /"progresso":0.4/.test(e.t) && /event: quadro\ndata: \{"rev":1/.test(e.t));
  assert.ok(!e.t.includes('SEGREDO'));
  fs.renameSync(path.join(a.raiz, 'video-jobs', v.id), path.join(a.raiz, 'movida-' + v.id));
  await ate(() => e.fim); assert.match(e.t, /event: fim/);
  assert.equal((await a.cel('GET', '/api/mobile/video/' + v.id, s)).s, 404);
});

test('revogação durante a transferência do quadro: o resto não chega', async () => {
  const { a, s, v, det } = await comVideo();
  quadro(v.dir, 1, 1, Buffer.concat([PNG.subarray(0, 8), Buffer.alloc(2 * 1024 * 1024 - 100), PNG.subarray(-12)]));
  const q = (await det()).quadro; assert.ok(q);
  // seis transferências paradas pelo leitor: o que já saiu cabe na memória da conexão, o resto depende da autorização
  const r = await new Promise((ok) => {
    let n = 0, erro = false;
    const net = require('net'), soq = net.connect({ port: a.porta, host: '127.0.0.1' });
    soq.on('error', () => { erro = true; }); soq.on('close', () => ok({ n, erro })); soq.pause();
    soq.write('GET /api/mobile/video/' + v.id + '/frame?rev=1&v=' + q.seq + ' HTTP/1.1\r\n' + Object.entries(cab('GET', s)).map(([k, x]) => k + ': ' + x).join('\r\n') + '\r\n\r\n');
    setTimeout(async () => { await a.pc('revogar', { aparelho: s.id }); soq.on('data', (c) => { n += c.length; }); soq.resume(); }, 400);
  });
  assert.ok(r.n < 2 * 1024 * 1024, 'recebeu ' + r.n);
});

test('store: aparelho estranho ou adulterado no arquivo não entra', () => {
  const d = path.join(BASE, 'store'); fs.mkdirSync(d);
  const s = createStore(d, { relogio: () => 1e12 });
  s.mudar((e) => Object.assign(e, { ligado: true, conta: CONTA, origem: ORIGEM, porta: 6761 }));
  const a = s.novoAparelho({ hash: 'a'.repeat(64), apelido: 'A', login: CONTA });
  const f = path.join(d, 'mobile', 'acesso.json'), o = JSON.parse(fs.readFileSync(f, 'utf8'));
  o.aparelhos.push({ ...a, id: 'x' }, { ...a, id: 'ap-' + '1'.repeat(16), hash: '' }, { ...a, id: 'ap-' + '2'.repeat(16), login: 'outra@x.test' }, { ...a, id: 'ap-' + '3'.repeat(16), expiraEm: 9e15 }, null,
    { ...a, id: 'ap-' + '4'.repeat(16), itens: { chat: { '../x': 'ver', [CONV]: 'tudo' }, video: { __proto__: 1 } } });
  fs.writeFileSync(f, JSON.stringify(o));
  const L = createStore(d, { relogio: () => 1e12 }).estado.aparelhos;
  assert.deepEqual(L.map((x) => x.id), [a.id, 'ap-' + '4'.repeat(16)]); assert.deepEqual(L[1].itens, { chat: {}, video: {} });
});
