// Pedidos do celular: chat e vídeo de verdade, com uma IA de mentira dentro do processo. Nada aqui chama um modelo. Portas 6800-6899.
'use strict';
const { test, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http'), crypto = require('crypto');
const createChat = require('../../chat'), createMobile = require('../../mobile'), createVideo = require('../../video'), { jsonAtomico, revNome } = require('../../video/arquivos');
const RAIZ = path.resolve(__dirname, '../..');
const BASE = fs.mkdtempSync(path.join(os.tmpdir(), 'myloot-celular-pedidos-'));
const LEVE = [process.env.MYLOOT_TESTE_LEVE, path.join(RAIZ, '_ferramentas/teste_leve.js')].find((f) => f && fs.existsSync(f));
if (LEVE) require(LEVE).preparar(__dirname, BASE);
const CONTA = 'pessoa@exemplo.test', HOST = 'maquina.teste.ts.net', ORIGEM = 'https://' + HOST;
const uuid = () => crypto.randomUUID(), espera = (n) => new Promise((ok) => setTimeout(ok, n));
async function ate(fn, prazo = 8000) { const f = Date.now() + prazo; for (;;) { const r = await fn(); if (r) return r; if (Date.now() > f) throw new Error('prazo: ' + fn); await espera(15); } }
const abertos = new Set();
let n = 0, porta = 6800;
afterEach(async () => { for (const a of [...abertos]) await a.fechar(); });

// IA falsa. Textos: "pergunta", "ferramenta" e "plano" pedem decisão; "segura" espera a.ia.solta(); o resto responde na hora.
function criarIA(o) {
  const ia = { prompts: [], decisoes: [], abriu: 0, cancelou: 0, presos: [], antesDeAbrir: null, sozinho: o.sozinho !== false, efetivo: 'Seguro' };
  ia.pr = { id: 'claude', label: 'IA falsa', modes: [{ id: 'default', label: 'Pergunta antes' }, { id: 'plan', label: 'Só planeja' }], capabilities: {},
    ...(o.semContencao ? {} : { desacompanhado: () => ia.sozinho }),
    probe: async () => ({ exe: {}, status: 'ready', conta: 'conta', installationId: 'i', version: '1' }), catalogo: async () => ({}), conferir() {},
    async open({ on }) {
      ia.abriu++;
      if (ia.antesDeAbrir) await ia.antesDeAbrir();
      let ok; const fim = new Promise((x) => { ok = x; }), vivas = new Set();
      const acaba = (status) => ok({ status });
      const h = { fim, saida: fim, async close() { acaba('interrupted'); await fim; }, async cancel() { ia.cancelou++; acaba('cancelled'); }, matarJa() { acaba('interrupted'); },
        decide(id, d) { ia.decisoes.push([id, d]); if (!vivas.delete(id)) return null; setImmediate(() => { on.final(uuid(), 'feito'); acaba('completed'); }); return d.answers ? 'answered' : d.decisionId; },
        prompt(t) {
          ia.prompts.push(t);
          const pede = (kind, extra) => { const approvalId = uuid(); vivas.add(approvalId); on.approval({ approvalId, kind, title: 'Pedido', detail: 'C:\\SEGREDO', choices: [], ...extra }); };
          setImmediate(() => {
            on.mode(ia.efetivo, 'default');
            if (/^pergunta/.test(t)) pede('question', { questions: [{ question: 'Qual?', header: 'Cor', options: [{ label: 'A', description: '' }] }] });
            else if (/^ferramenta/.test(t)) pede('tool'); else if (/^plano/.test(t)) pede('plan');
            else if (/^segura/.test(t)) ia.presos.push(() => acaba('completed'));
            else { on.final(uuid(), 'ok: ' + t); acaba('completed'); }
          });
        } };
      return h;
    } };
  ia.solta = () => { for (const f of ia.presos.splice(0)) f(); };
  return ia;
}
async function subir(o = {}) {
  const raiz = o.raiz || path.join(BASE, 'a' + ++n), pasta = path.join(raiz, 'pasta'); fs.mkdirSync(pasta, { recursive: true });
  const a = { raiz, pasta, logs: [], agora: o.agora || Date.now(), ia: criarIA(o) };
  a.chat = createChat({ storeDir: path.join(raiz, 'chat'), codexProfilesDir: path.join(raiz, 'codex'), logger: (m) => a.logs.push(m), versao: 'teste', providers: [a.ia.pr], prazos: { graca: 300, saida: 1500 } });
  a.vivo = createVideo({ data: raiz, root: RAIZ, settings: () => ({}), readSecrets: () => ({}), send: (res, s, j) => { res.writeHead(s || 200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(j)); },
    readBody: (q) => new Promise((ok) => { let t = ''; q.on('data', (c) => { t += c; }); q.on('end', () => ok(Buffer.from(t))); }), serveFile() {}, abrir() {}, integracoes: {}, ipPrivado: () => false, livre: () => null });
  a.m = createMobile({ data: raiz, publico: path.join(RAIZ, 'public'), chat: a.chat.interno, video: a.vivo.interno, portaLocal: 4321, logger: (t) => a.logs.push(t), relogio: () => a.agora, limites: { batida: 60, vigia: 100, ...o.limites } });
  a.srv = http.createServer((q, r) => { const u = new URL(q.url, 'http://x'); return (u.pathname.startsWith('/api/chat') ? a.chat.handle : u.pathname.startsWith('/api/video') ? a.vivo : a.m.local)(q, r, u); });
  for (;;) { const ok = await new Promise((v) => { const nao = () => v(false); a.srv.once('error', nao); a.srv.listen(porta, '127.0.0.1', () => { a.srv.off('error', nao); v(true); }); }); porta = porta >= 6899 ? 6800 : porta + 1; if (ok) break; }
  a.lp = a.srv.address().port;
  a.fechar = async () => { if (!abertos.delete(a)) return; a.ia.solta(); await a.m.parar(); await a.chat.close(1500); a.srv.closeAllConnections(); await new Promise((ok) => a.srv.close(ok)); };
  abertos.add(a);
  const host = '127.0.0.1:' + a.lp, json = { 'Content-Type': 'application/json', Origin: 'http://' + host };
  a.pc = async (acao, dados) => { const r = await pede(a.lp, dados ? 'POST' : 'GET', '/api/celular' + (acao ? '/' + acao : ''), { Host: host, 'X-MyLoot-Celular': '1', ...(dados ? { ...json, 'X-MyLoot-Celular-Token': a.tok } : {}) }, dados && JSON.stringify(dados)); if (r.j?.token) a.tok = r.j.token; return r; };
  a.api = (m, rota, d) => pede(a.lp, m, '/api/chat' + rota, { Host: host, ...json, 'X-MyLoot-Chat': '1', ...(a.ct ? { 'X-MyLoot-Chat-Token': a.ct } : {}) }, m === 'GET' ? undefined : JSON.stringify(d || {}));
  a.ct = (await a.api('GET', '/bootstrap')).j.token;
  a.cel = (m, rota, s, corpo) => pede(a.cp, m, '/api/mobile' + rota, cab(m, s), m === 'POST' ? JSON.stringify(corpo || {}) : undefined);
  a.parear = async (apelido = 'Celular') => {
    const { codigo } = (await a.pc('parear', {})).j, p = await a.cel('POST', '/pair', {}, { codigo, apelido }); assert.equal(p.s, 202, p.t);
    await a.pc('confirmar', { id: (await a.pc('')).j.solicitacao.id });
    const f = await a.cel('POST', '/pair/finish', { cookie: bisc(p, '__Host-myloot-pair') }); assert.equal(f.s, 200, f.t);
    const s = { cookie: bisc(f, '__Host-myloot-mobile'), id: (await a.pc('')).j.aparelhos.at(-1).id };
    s.csrf = (await a.cel('GET', '/session', s)).j.csrf; return s;
  };
  a.renova = async (s) => { s.csrf = (await a.cel('GET', '/session', s)).j.csrf; };
  a.permite = async (s, tipo, id, nivel = 'pedir') => assert.equal((await a.pc('permissao', { aparelho: s.id, tipo, id, nivel })).s, 200);
  a.conversa = async () => {
    const pf = (await a.api('GET', '/providers')).j.providers[0].profiles[0], pj = (await a.api('POST', '/projects', { cwd: a.pasta, trusted: true })).j;
    const r = await a.api('POST', '/sessions', { projectId: pj.id, participants: [{ profileId: pf.id, modeId: 'default' }] }); assert.equal(r.s, 201, r.t);
    return { id: r.j.id, part: r.j.participants[0].id };
  };
  a.hist = async (c) => a.chat.interno.diario(c.id).events;
  a.msg = (s, c, text, id = uuid(), extra) => a.cel('POST', '/chat/' + c.id + '/messages', s, { clientMessageId: id, text, participantIds: [c.part], ...extra });
  a.pcMsg = (c, text, id = uuid()) => a.api('POST', '/sessions/' + c.id + '/messages', { clientMessageId: id, text, participantIds: [c.part] });
  a.det = async (s, c) => (await a.cel('GET', '/chat/' + c.id, s)).j;
  a.ped = async (s, c, id) => (await a.det(s, c)).pedidos.find((p) => p.id === id);
  a.vira = (s, c, id, estado) => ate(async () => { const p = await a.ped(s, c, id); return p && p.estado === estado && p; }).catch(async (e) => { throw new Error(e.message + ' ' + estado + ' | ' + JSON.stringify(await a.ped(s, c, id)) + a.logs.join('|')); });
  a.disco = () => { try { return fs.readFileSync(path.join(raiz, 'mobile', 'pedidos.json'), 'utf8'); } catch (_) { return ''; } };
  a.ligar = async () => {
    await a.pc('');
    for (let k = 0; ; k++) {
      a.cp = porta; porta = porta >= 6899 ? 6800 : porta + 1;
      assert.equal((await a.pc('configurar', { conta: CONTA, origem: ORIGEM, porta: a.cp })).s, 200);
      const l = await a.pc('ligar', {}); if (l.s === 200) return; assert.ok(k < 50, l.t);
    }
  };
  if (o.raiz) { await a.pc(''); await a.m.iniciar(); a.cp = (await a.pc('')).j.porta; await ate(async () => (await a.pc('')).j.noAr); }
  return a;
}
async function pronto(o) { const a = await subir(o); await a.ligar(); const c = await a.conversa(), s = await a.parear(); await a.permite(s, 'chat', c.id); return { a, c, s }; }
const cab = (m, s) => ({ Host: HOST, 'Tailscale-User-Login': CONTA, 'X-Forwarded-Proto': 'https', 'X-Forwarded-For': '100.64.0.2', ...(m === 'POST' ? { Origin: ORIGEM, 'Content-Type': 'application/json', 'X-MyLoot-Mobile': '1' } : {}), ...(s.cookie ? { Cookie: s.cookie } : {}), ...(s.csrf && m === 'POST' ? { 'X-MyLoot-CSRF': s.csrf } : {}) });
function pede(p, m, rota, headers, corpo) {
  return new Promise((ok, no) => {
    const q = http.request({ host: '127.0.0.1', port: p, method: m, path: rota, headers: corpo === undefined ? headers : { 'Content-Length': Buffer.byteLength(corpo), ...headers }, agent: false, setHost: false }, (r) => { const L = []; r.on('data', (c) => L.push(c)); r.on('error', no); r.on('end', () => { const t = Buffer.concat(L).toString('utf8'); let j = null; try { j = JSON.parse(t); } catch (_) {} ok({ s: r.statusCode, h: r.headers, j, t }); }); });
    q.on('error', no); if (corpo !== undefined) q.write(corpo); q.end();
  });
}
const bisc = (r, k) => { const c = [].concat(r.h['set-cookie'] || []).find((x) => x.startsWith(k + '=')); return c && c.split(';')[0]; };
function ouvir(a, s, c, desde = 0) {
  const o = { ev: [] }; let b = '';
  o.q = http.request({ host: '127.0.0.1', port: a.cp, path: '/api/mobile/chat/' + c.id + '/events?after=' + desde, headers: cab('GET', s), agent: false, setHost: false }, (r) => { o.s = r.statusCode; r.setEncoding('utf8'); r.on('data', (x) => { b += x; let i; while ((i = b.indexOf('\n\n')) >= 0) { const t = b.slice(0, i); b = b.slice(i + 2); const e = /^event: (.*)$/m.exec(t), d = /^data: (.*)$/m.exec(t), id = /^id: (.*)$/m.exec(t); if (e) o.ev.push({ tipo: e[1], id: id && Number(id[1]), d: d && JSON.parse(d[1]) }); } }); r.on('error', () => {}); r.on('close', () => { o.fim = true; }); });
  o.q.on('error', () => { o.fim = true; }); o.q.end();
  return o;
}
const aprDe = (a, s, c) => ate(async () => (await a.det(s, c)).aprovacoes[0]);
const decide = (a, s, c, apr, corpo) => a.cel('POST', '/chat/' + c.id + '/approvals/' + apr, s, corpo);
const decidePC = (a, c, apr, corpo) => a.api('POST', '/sessions/' + c.id + '/approvals/' + apr, corpo);

// ---------- enviar ----------
test('contido pelo adaptador: envia, responde e mostra os estados; nada de aparelho no histórico do chat nem texto na auditoria', async () => {
  const { a, c, s } = await pronto(), id = uuid();
  const r = await a.msg(s, c, 'texto bem particular', id);
  assert.equal(r.s, 202, r.t); assert.equal(r.j.pedido.id, id);
  const p = await a.vira(s, c, id, 'concluido');
  assert.equal(p.respostas.length, 1); assert.equal(p.respostas[0].estado, 'concluido');
  assert.equal((await a.cel('GET', '/session', s)).j.recursos.pedir, true);
  const diario = fs.readdirSync(path.join(a.raiz, 'chat'), { recursive: true }).map((f) => path.join(a.raiz, 'chat', String(f))).filter((f) => fs.statSync(f).isFile()).map((f) => fs.readFileSync(f, 'utf8')).join('\n');
  assert.ok(diario.includes('texto bem particular')); assert.ok(!diario.includes(s.id), 'o histórico vai para o backup: sem o aparelho');
  const aud = fs.readFileSync(path.join(a.raiz, 'mobile', 'auditoria.jsonl'), 'utf8');
  assert.ok(aud.includes(id)); assert.ok(!aud.includes('particular'));
  assert.ok(!a.disco().includes('particular'), 'depois de enviado o texto sai do arquivo de pedidos');
  assert.ok(!a.logs.join().includes('particular'));
});
test('reenvio não duplica; conteúdo, conversa ou aparelho diferentes dão conflito; código já usado no PC também', async () => {
  const { a, c, s } = await pronto(), id = uuid();
  const L = await Promise.all(Array.from({ length: 5 }, () => a.msg(s, c, 'uma vez', id)));
  assert.deepEqual(L.map((r) => r.s), [202, 202, 202, 202, 202]);
  await a.vira(s, c, id, 'concluido');
  assert.deepEqual((await a.msg(s, c, 'uma vez', id)).j.pedido.estado, 'concluido');
  assert.equal(a.ia.prompts.length, 1);
  assert.equal((await a.hist(c)).filter((e) => e.type === 'message.user').length, 1);
  assert.equal((await a.msg(s, c, 'outra coisa', id)).s, 409);
  const b = await a.parear('Outro'); await a.permite(b, 'chat', c.id);
  assert.equal((await a.msg(b, c, 'uma vez', id)).s, 409);
  const c2 = await a.conversa(); await a.permite(s, 'chat', c2.id);
  assert.equal((await a.msg(s, c2, 'uma vez', id)).s, 409);
  const doPC = uuid(); assert.ok((await a.pcMsg(c, 'do pc', doPC)).s < 300);
  const r = await a.msg(s, c, 'do pc', doPC); assert.equal(r.s, 409); assert.equal(r.j.erro.code, 'idempotency');
  assert.equal(a.ia.prompts.filter((t) => t === 'do pc').length <= 1, true);
});
test('PC e celular ao mesmo tempo: nenhuma mensagem se perde e cada uma vira um turno', async () => {
  const { a, c, s } = await pronto(), L = [];
  for (let i = 0; i < 2; i++) L.push(a.pcMsg(c, 'pc ' + i), a.msg(s, c, 'cel ' + i));
  for (const r of await Promise.all(L)) assert.ok(r.s < 300, r.t);
  await ate(() => a.ia.prompts.length === 4);
  assert.deepEqual(a.ia.prompts.slice().sort(), [0, 1].flatMap((i) => ['cel ' + i, 'pc ' + i]).sort());
  assert.equal((await a.hist(c)).filter((e) => e.type === 'message.user').length, 4);
});
test('formato: corpo, tamanho, participantes, campos a mais, CSRF e nível', async () => {
  const { a, c, s } = await pronto();
  for (const x of [{ text: '' }, { text: 5 }, { clientMessageId: 'x' }, { participantIds: [] }, { participantIds: [uuid()] }, { participantIds: [c.part, c.part] }, { extra: 1 }, { quotes: [] }, { confirmedWide: true }]) assert.equal((await a.msg(s, c, 'oi', uuid(), x)).s, 400, JSON.stringify(x));
  assert.equal((await a.msg(s, c, 'x'.repeat(33 * 1024))).s, 413);
  assert.equal((await a.msg(s, c, 'x'.repeat(70 * 1024))).s, 413);
  assert.equal((await a.msg(s, c, 'é'.repeat(16 * 1024))).s, 202, '32 KB cabem');
  assert.equal((await a.msg({ ...s, csrf: 'x' }, c, 'oi')).s, 403);
  await a.permite(s, 'chat', c.id, 'ver');
  for (const [r, b] of [['/messages', { clientMessageId: uuid(), text: 'oi', participantIds: [c.part] }], ['/runs/' + uuid() + '/cancel', {}], ['/approvals/' + uuid(), { decisionId: 'deny' }]]) assert.equal((await a.cel('POST', '/chat/' + c.id + r, s, b)).s, 404, r);
  await a.permite(s, 'chat', c.id, null);
  assert.equal((await a.msg(s, c, 'oi')).s, 404);
  for (const r of ['/messages', '/runs', '/approvals', '/runs/' + uuid(), '/trust']) assert.ok([404, 405].includes((await a.cel('GET', '/chat/' + c.id + r, s)).s), r);
});
test('limite por minuto: o excesso é recusado, mas repetir um pedido aceito não gasta cota', async () => {
  const { a, c, s } = await pronto({ limites: { pedidos: 3 } }), id = uuid();
  assert.equal((await a.msg(s, c, 'a', id)).s, 202);
  for (let i = 0; i < 6; i++) assert.equal((await a.msg(s, c, 'a', id)).s, 202);
  await a.msg(s, c, 'b'); await a.msg(s, c, 'c');
  assert.equal((await a.msg(s, c, 'd')).s, 429);
});
test('muitos pedidos em aberto: o décimo primeiro espera', async () => {
  const { a, c, s } = await pronto({ semContencao: true, limites: { pedidos: 50 } });
  for (let i = 0; i < 10; i++) assert.equal((await a.msg(s, c, 'p' + i)).s, 202);
  assert.equal((await a.msg(s, c, 'mais um')).s, 429);
});

// ---------- confirmação no computador ----------
test('modo não verificado: nada é executado até confirmar no PC, e confirmar duas vezes envia uma só', async () => {
  const { a, c, s } = await pronto({ semContencao: true }), id = uuid();
  const r = await a.msg(s, c, 'mexe no arquivo', id);
  assert.equal(r.j.pedido.estado, 'aguardando_confirmacao');
  assert.ok(!r.t.includes(a.pasta.replace(/\\/g, '\\\\')), 'a pasta não vai para o celular');
  await espera(120);
  assert.equal(a.ia.abriu, 0); assert.equal((await a.hist(c)).length, 0);
  const [p] = (await a.pc('')).j.pedidos;
  assert.equal(p.texto, 'mexe no arquivo'); assert.equal(p.apelido, 'Celular'); assert.equal(p.pode, true);
  assert.deepEqual([p.acessos[0].modo, p.acessos[0].confia], ['Pergunta antes', true]); assert.ok(p.acessos[0].pasta.endsWith('pasta'));
  assert.equal((await a.pc('pedido-confirmar', { id, marca: '0'.repeat(64) })).s, 409);
  const D = await Promise.all([1, 2, 3].map(() => a.pc('pedido-confirmar', { id, marca: p.marca })));
  assert.deepEqual(D.map((x) => x.s).sort(), [200, 409, 409]);
  await a.vira(s, c, id, 'concluido');
  assert.deepEqual(a.ia.prompts, ['mexe no arquivo']); assert.deepEqual((await a.pc('')).j.pedidos, []);
});
test('adaptador que diz não, recusa no PC, cancelamento pelo celular e prazo de 24 horas', async () => {
  const { a, c, s } = await pronto({ sozinho: false }), [x, y, z] = [uuid(), uuid(), uuid()];
  for (const id of [x, y, z]) assert.equal((await a.msg(s, c, 't', id)).j.pedido.estado, 'aguardando_confirmacao');
  assert.equal((await a.pc('pedido-recusar', { id: x })).s, 200);
  assert.equal((await a.cel('POST', '/chat/' + c.id + '/runs/' + y + '/cancel', s)).j.pedido.estado, 'cancelado');
  a.agora += 24 * 3600e3;
  assert.deepEqual((await a.det(s, c)).pedidos.map((p) => p.estado), ['recusado', 'cancelado', 'expirado']);
  for (const id of [x, y, z]) assert.equal((await a.pc('pedido-confirmar', { id, marca: 'x' })).s, 409);
  assert.equal((await a.msg(s, c, 't', z)).j.pedido.estado, 'expirado', 'reenviar um pedido vencido não revive');
  assert.equal(a.ia.abriu, 0); assert.ok(!a.disco().includes('"texto"'));
});
test('os acessos mudaram depois do pedido: a confirmação antiga não vale', async () => {
  const { a, c, s } = await pronto({ semContencao: true }), id = uuid(); await a.msg(s, c, 't', id);
  const [p] = (await a.pc('')).j.pedidos;
  const r = await a.api('PATCH', '/sessions/' + c.id + '/participants/' + c.part, { modeId: 'plan' });
  if (r.s >= 300) { // a rota de mudar o modo pode ter outra forma: muda pelo mesmo registro que ela usa
    a.chat.interno.meta(c.id).participants[0].modeId = 'plan';
  }
  assert.equal((await a.pc('pedido-confirmar', { id, marca: p.marca })).s, 409);
  assert.equal(a.ia.abriu, 0);
  const [q] = (await a.pc('')).j.pedidos; assert.equal(q.acessos[0].modo, 'Só planeja');
  assert.equal((await a.pc('pedido-confirmar', { id, marca: q.marca })).s, 200);
  await a.vira(s, c, id, 'concluido');
});
test('acesso que muda entre abrir a IA e mandar o texto: o texto não sai', async () => {
  const { a, c, s } = await pronto(), id = uuid();
  a.ia.antesDeAbrir = () => { a.ia.sozinho = false; };
  await a.msg(s, c, 't', id);
  await a.vira(s, c, id, 'falhou');
  assert.equal(a.ia.abriu, 1); assert.deepEqual(a.ia.prompts, []);
});

// ---------- revogação e queda ----------
for (const [nome, tira] of [['revogação', (a, s) => a.pc('revogar', { aparelho: s.id })], ['permissão reduzida', (a, s, c) => a.pc('permissao', { aparelho: s.id, tipo: 'chat', id: c.id, nivel: 'ver' })], ['sair pelo celular', (a, s) => a.cel('POST', '/logout', s)], ['desligar', (a) => a.pc('desligar', {})]]) {
  test(nome + ' com item na fila e item esperando: nenhum começa, e o que já começou continua', async () => {
    const { a, c, s } = await pronto(), [um, dois] = [uuid(), uuid()];
    await a.msg(s, c, 'segura', um); await ate(() => a.ia.presos.length === 1);
    await a.msg(s, c, 'na fila', dois);
    assert.equal((await a.ped(s, c, dois)).estado, 'na_fila');
    a.ia.sozinho = false; const tres = uuid(); await a.msg(s, c, 'esperando', tres);
    const r = await tira(a, s, c); assert.ok(r.s < 300, r.t);
    a.ia.solta();
    await ate(async () => (await a.hist(c)).filter((e) => e.type === 'run.state' && ['completed', 'cancelled'].includes(e.data.status)).length === 2);
    assert.deepEqual(a.ia.prompts, ['segura']);
    const fins = (await a.hist(c)).filter((e) => e.type === 'run.state' && ['completed', 'cancelled'].includes(e.data.status)).map((e) => e.data.status).sort();
    assert.deepEqual(fins, ['cancelled', 'completed']);
    assert.ok(!(await a.pc('pedido-confirmar', { id: tres, marca: 'x' })).s.toString().startsWith('2'));
    assert.ok(a.disco().includes('"retirado"')); assert.ok(!a.disco().includes('esperando"'));
  });
}
test('revogado enquanto a IA abre: o texto não é enviado', async () => {
  const { a, c, s } = await pronto(); let solta; a.ia.antesDeAbrir = () => new Promise((ok) => { solta = ok; });
  await a.msg(s, c, 'não mande'); await ate(() => solta);
  await a.pc('revogar', { aparelho: s.id }); solta();
  await ate(async () => (await a.hist(c)).some((e) => e.type === 'run.state' && e.data.status === 'cancelled'));
  assert.deepEqual(a.ia.prompts, []);
});
test('queda antes do despacho: o pedido gravado não é disparado sozinho; o que já entrou é reconhecido pelo histórico', async () => {
  const { a, c, s } = await pronto({ semContencao: true }), [perdido, entrou, aguarda] = [uuid(), uuid(), uuid()];
  for (const id of [perdido, entrou, aguarda]) await a.msg(s, c, 't ' + id, id);
  const ps = (await a.pc('')).j.pedidos; assert.equal((await a.pc('pedido-confirmar', { id: entrou, marca: ps.find((p) => p.id === entrou).marca })).s, 200);
  await a.vira(s, c, entrou, 'concluido'); await a.fechar();
  const f = path.join(a.raiz, 'mobile', 'pedidos.json'), o = JSON.parse(fs.readFileSync(f, 'utf8'));
  for (const p of o.pedidos) if (p.id !== aguarda) Object.assign(p, { estado: 'despachando', runs: [], fim: undefined, texto: 'x' });
  fs.writeFileSync(f, JSON.stringify(o));
  const b = await subir({ raiz: a.raiz, semContencao: true, agora: a.agora }); await b.renova(s);
  assert.deepEqual((await b.det(s, c)).pedidos.map((p) => p.estado), ['interrompido', 'concluido', 'aguardando_confirmacao']);
  assert.equal((await b.msg(s, c, 't ' + perdido, perdido)).j.pedido.estado, 'interrompido', 'o mesmo código continua interrompido');
  await espera(150); assert.deepEqual(b.ia.prompts, []);
  const [p] = (await b.pc('')).j.pedidos; assert.equal((await b.pc('pedido-confirmar', { id: aguarda, marca: p.marca })).s, 200, 'confirmar depois de reabrir funciona');
  await b.vira(s, c, aguarda, 'concluido'); assert.deepEqual(b.ia.prompts, ['t ' + aguarda]);
});
test('fechar o MyLoot com turno e fila: nada é reenviado ao reabrir', async () => {
  const { a, c, s } = await pronto(), [um, dois] = [uuid(), uuid()];
  await a.msg(s, c, 'segura', um); await ate(() => a.ia.presos.length === 1); await a.msg(s, c, 'fila', dois);
  a.ia.presos.length = 0; await a.fechar();
  const b = await subir({ raiz: a.raiz, agora: a.agora });
  const P = (await b.det(s, c)).pedidos; assert.ok(P.every((p) => ['interrompido', 'cancelado'].includes(p.estado)), JSON.stringify(P));
  await espera(120); assert.deepEqual(b.ia.prompts, []);
});
test('arquivo de pedidos de outra instalação ou danificado: guardado à parte, nunca apagado, e nada é executado', async () => {
  const { a, c, s } = await pronto({ semContencao: true }); await a.msg(s, c, 'texto guardado'); await a.fechar();
  const f = path.join(a.raiz, 'mobile', 'pedidos.json'); fs.writeFileSync(f, fs.readFileSync(f, 'utf8').slice(0, -5));
  const b = await subir({ raiz: a.raiz, agora: a.agora, semContencao: true }); await b.renova(s);
  assert.deepEqual((await b.pc('')).j.pedidos, []); assert.equal((await b.msg(s, c, 'novo')).s, 202);
  assert.ok(fs.readdirSync(path.join(a.raiz, 'mobile')).some((x) => x.startsWith('pedidos.json.guardado-') && fs.readFileSync(path.join(a.raiz, 'mobile', x), 'utf8').includes('texto guardado')));
});
test('disco que não grava: o pedido não é aceito nem executado; depois o mesmo código funciona', async () => {
  const { a, c, s } = await pronto(), id = uuid(), tmp = path.join(a.raiz, 'mobile', 'pedidos.json.tmp');
  fs.mkdirSync(tmp);
  // sem disco, o acesso derruba as ligações abertas: o celular recebe o erro ou a queda, nunca a confirmação
  assert.equal(await a.msg(s, c, 't', id).then((r) => r.s, () => 503), 503); assert.equal(a.ia.abriu, 0);
  fs.renameSync(tmp, tmp + '-velho');
  await ate(async () => (await a.pc('')).j.noAr && (await a.cel('GET', '/session', s).then((r) => r.s, () => 0)) === 200);
  assert.equal((await a.msg(s, c, 't', id)).s, 202); await a.vira(s, c, id, 'concluido'); assert.equal(a.ia.prompts.length, 1);
});
test('reconexão: o fluxo reabre do cursor e os pedidos chegam como retrato, sem mexer no cursor', async () => {
  const { a, c, s } = await pronto({ semContencao: true }), id = uuid(), o = ouvir(a, s, c);
  await ate(() => o.s === 200); assert.ok(!o.ev.some((e) => e.tipo === 'pedidos'));
  await a.msg(s, c, 't', id);
  const ultimo = () => o.ev.filter((e) => e.tipo === 'pedidos').at(-1)?.d.find((p) => p.id === id)?.estado;
  await ate(() => ultimo() === 'aguardando_confirmacao');
  const [p] = (await a.pc('')).j.pedidos; await a.pc('pedido-confirmar', { id, marca: p.marca });
  await ate(() => ultimo() === 'concluido'); o.q.destroy();
  const seqs = o.ev.filter((e) => e.tipo === 'chat').map((e) => e.d.seq), meio = seqs[1], o2 = ouvir(a, s, c, meio);
  await ate(() => o2.ev.filter((e) => e.tipo === 'chat').length === seqs.length - 2 && o2.ev.some((e) => e.tipo === 'pedidos'));
  assert.ok(o2.ev.every((e) => e.id === null || e.id >= meio)); o2.q.destroy();
  const b = await a.parear('Outro'); await a.permite(b, 'chat', c.id, 'ver');
  assert.deepEqual((await a.det(b, c)).pedidos, [], 'outro aparelho não vê os pedidos deste');
});

// ---------- decidir ----------
test('pergunta: o celular responde uma vez; PC e celular concorrendo, uma decisão só chega à IA', async () => {
  const { a, c, s } = await pronto();
  for (let i = 0; i < 4; i++) {
    a.ia.decisoes.length = 0;
    const id = uuid(); await a.msg(s, c, 'pergunta', id);
    const apr = await aprDe(a, s, c); assert.deepEqual(apr.dados.acoes, ['responder', 'negar']);
    assert.equal((await a.ped(s, c, id)).estado, 'aguardando_resposta');
    const meu = () => decide(a, s, c, apr.dados.approvalId, { answers: { 'Qual?': 'A' } }), doPC = () => decidePC(a, c, apr.dados.approvalId, { decisionId: 'deny' });
    const R = await Promise.all(i % 2 ? [meu(), doPC(), meu()] : [doPC(), meu(), doPC()]);
    assert.deepEqual(R.map((r) => r.s).sort(), [200, 409, 409], R.map((r) => r.t).join());
    assert.equal(a.ia.decisoes.length, 1, 'só uma chegou ao adaptador');
    const perdeu = await decide(a, s, c, apr.dados.approvalId, { decisionId: 'deny' });
    assert.equal(perdeu.s, 409); assert.ok(['answered', 'denied'].includes(perdeu.j.erro.estado));
    await a.vira(s, c, id, 'concluido'); await ate(async () => !(await a.det(s, c)).aprovacoes.length);
  }
});
test('ação reservada ao computador: permitir, sempre permitir, plano e ferramenta com resposta são recusados; negar vale', async () => {
  const { a, c, s } = await pronto();
  for (const t of ['ferramenta', 'plano']) {
    const id = uuid(); await a.msg(s, c, t, id);
    const apr = await aprDe(a, s, c), k = apr.dados.approvalId; assert.deepEqual(apr.dados.acoes, ['negar']);
    a.ia.decisoes.length = 0;
    for (const b of [{ decisionId: 'allow' }, { decisionId: 'allow_once' }, { decisionId: 'allow_always' }, { answers: { x: 'y' } }, { decisionId: 'deny', answers: {} }, {}]) assert.equal((await decide(a, s, c, k, b)).s, 403, JSON.stringify(b));
    assert.equal((await decide(a, s, c, k, { decisionId: 'deny', updatedInput: {} })).s, 400);
    assert.deepEqual(a.ia.decisoes, []);
    assert.equal((await decide(a, s, c, k, { decisionId: 'deny' })).j.estado, 'denied');
    assert.deepEqual(a.ia.decisoes.map((x) => x[1]), [{ decisionId: 'deny' }]);
    await a.vira(s, c, id, 'concluido');
  }
});
test('aprovação de turno do PC ou de outro aparelho: o celular vê, mas não decide nem cancela', async () => {
  const { a, c, s } = await pronto(), b = await a.parear('Outro'); await a.permite(b, 'chat', c.id);
  const r = await a.pcMsg(c, 'pergunta'), run = r.j.runs[0].id, apr = await aprDe(a, s, c);
  assert.deepEqual(apr.dados.acoes, []);
  assert.equal((await decide(a, s, c, apr.dados.approvalId, { answers: { 'Qual?': 'A' } })).s, 404);
  assert.equal((await a.cel('POST', '/chat/' + c.id + '/runs/' + run + '/cancel', s)).s, 404);
  assert.deepEqual(a.ia.decisoes, []); assert.equal(a.ia.cancelou, 0);
  await decidePC(a, c, apr.dados.approvalId, { answers: { 'Qual?': 'A' } });
  const id = uuid(); await a.msg(s, c, 'pergunta', id); const meu = (await a.vira(s, c, id, 'aguardando_resposta')).respostas[0].id, m = await aprDe(a, b, c);
  assert.deepEqual(m.dados.acoes, []); assert.equal((await decide(a, b, c, m.dados.approvalId, { decisionId: 'deny' })).s, 404);
  assert.equal((await a.cel('POST', '/chat/' + c.id + '/runs/' + meu + '/cancel', b)).s, 404);
  assert.equal((await a.cel('POST', '/chat/' + c.id + '/runs/' + meu + '/cancel', s)).s, 202);
  await a.vira(s, c, id, 'cancelado');
});
test('cancelar afeta só o próprio turno: o do PC que está na frente continua', async () => {
  const { a, c, s } = await pronto(), id = uuid();
  await a.pcMsg(c, 'segura'); await ate(() => a.ia.presos.length === 1);
  const run = (await a.msg(s, c, 'meu', id)).j.pedido.respostas[0].id;
  assert.equal((await a.cel('POST', '/chat/' + c.id + '/runs/' + run + '/cancel', s)).s, 202);
  await a.vira(s, c, id, 'cancelado'); assert.equal(a.ia.cancelou, 0); a.ia.solta();
  await ate(async () => (await a.hist(c)).some((e) => e.type === 'run.state' && e.data.status === 'completed')); assert.deepEqual(a.ia.prompts, ['segura']);
});
test('aprovação vencida: recusada com o estado final, sem chegar à IA', async () => {
  const { a, c, s } = await pronto(); await a.msg(s, c, 'pergunta');
  const apr = await aprDe(a, s, c), e = a.chat.interno.diario(c.id).events.find((x) => x.type === 'approval.requested');
  e.data.expiresAt = new Date(Date.now() - 1000).toISOString();
  const r = await decide(a, s, c, apr.dados.approvalId, { answers: { 'Qual?': 'A' } });
  assert.equal(r.s, 409); assert.equal(r.j.erro.estado, 'expired'); assert.deepEqual(a.ia.decisoes, []);
});

// ---------- vídeo ----------
function edicao(a, rev = 1) {
  const id = 'vj-' + crypto.randomBytes(12).toString('hex'), dir = path.join(a.raiz, 'video-jobs', id), poe = (r) => { fs.mkdirSync(path.join(dir, 'revisoes', revNome(r)), { recursive: true }); jsonAtomico(path.join(dir, 'job.json'), { id, titulo: 'Edição', revisao: r, direcao: 'SEGREDO', pastaTrabalho: path.join(dir, 'trabalho'), criadoEm: '2026-11-29T00:00:00Z', atualizadoEm: '2026-11-29T00:00:00Z' }); };
  for (let r = 1; r <= rev; r++) poe(r);
  return { id, dir, poe };
}
async function comVideo(rev) {
  const a = await subir(); await a.ligar(); const s = await a.parear(), v = edicao(a, rev); await a.permite(s, 'video', v.id);
  v.pede = (x, id = uuid()) => a.cel('POST', '/video/' + v.id + '/requests', s, { id, texto: 'mais rápido', rev: 1, escopo: 'instante', t: 3.5, ...x });
  v.det = async () => (await a.cel('GET', '/video/' + v.id, s)).j;
  v.principal = () => { try { return fs.readFileSync(path.join(v.dir, 'pedidos.jsonl'), 'utf8'); } catch (_) { return ''; } };
  v.acao = (m, rota, corpo) => pede(a.lp, m, '/api/video/jobs/' + v.id + rota, { Host: '127.0.0.1:' + a.lp, Origin: 'http://127.0.0.1:' + a.lp, 'Content-Type': 'application/json', 'X-MyLoot': '1' }, JSON.stringify(corpo));
  return { a, s, v };
}
test('vídeo: o pedido fica fora do diário que a IA lê, não duplica e cai em "esperando no computador"', async () => {
  const { a, v } = await comVideo(), id = uuid();
  const L = await Promise.all([1, 2, 3].map(() => v.pede({}, id)));
  assert.deepEqual(L.map((r) => r.s), [202, 202, 202], L[0].t); assert.equal(L[0].j.pedido.estado, 'aguardando_confirmacao');
  const P = a.vivo.interno.pedidoDe(v.id, id); assert.deepEqual([P.rev, P.t, P.status, P.origem], [1, 3.5, 'pendente', 'celular']);
  assert.equal(fs.readFileSync(path.join(v.dir, 'pedidos-celular.jsonl'), 'utf8').trim().split('\n').length, 1);
  assert.equal(v.principal(), '', 'a IA não vê até alguém aplicar');
  assert.ok(!JSON.stringify(P).includes('ap-'));
  assert.equal((await v.pede({ texto: 'outro' }, id)).s, 409); assert.equal((await v.pede({ t: 4 }, id)).s, 409);
  assert.equal((await v.det()).pedidos?.length ?? 1, 1);
});
test('vídeo: formato do pedido', async () => {
  const { v } = await comVideo();
  for (const x of [{ texto: ' ' }, { rev: 0 }, { rev: 2 }, { rev: '1' }, { escopo: 'tudo' }, { t: -1 }, { t: null }, { t: 'a' }, { tFim: 9 }, { escopo: 'trecho' }, { escopo: 'trecho', tFim: 3 }, { escopo: 'geral' }, { confirmaRevisao: 1 }, { modo: 'aplicar_agora' }, { imagem: 'x' }, { snapshot: 'x' }]) assert.equal((await v.pede(x)).s, 400, JSON.stringify(x));
  assert.equal((await v.pede({ texto: 'x'.repeat(13000) })).s, 413);
  for (const x of [{ escopo: 'trecho', tFim: 9 }, { escopo: 'geral', t: undefined }]) assert.equal((await v.pede(x)).s, 202, JSON.stringify(x));
});
test('vídeo: revisão mudou pede confirmação; revisão que sumiu é recusada', async () => {
  const { a, v } = await comVideo(2), id = uuid();
  const r = await v.pede({}, id); assert.equal(r.s, 409); assert.equal(r.j.erro.code, 'revision_changed'); assert.equal(r.j.erro.revisao, 2);
  assert.equal(a.vivo.interno.pedidoDe(v.id, id), null);
  assert.equal((await v.pede({ confirmaRevisao: true }, id)).s, 202); assert.equal(a.vivo.interno.pedidoDe(v.id, id).rev, 1, 'fica preso à revisão vista');
  fs.renameSync(path.join(v.dir, 'revisoes', revNome(1)), path.join(v.dir, 'guardada'));
  const g = await v.pede({ confirmaRevisao: true }); assert.equal(g.s, 409); assert.equal(g.j.erro.code, 'revision_gone');
});
test('vídeo: cancelar no PC, retirar o aparelho e o pedido aceito pelo PC', async () => {
  const { a, s, v } = await comVideo(), [x, y, z] = [uuid(), uuid(), uuid()];
  for (const id of [x, y, z]) assert.equal((await v.pede({}, id)).s, 202);
  const ped = (id) => a.vivo.interno.pedidoDe(v.id, id), estado = async (id) => (await v.pede({}, id)).j.pedido.estado;
  a.vivo.interno.cancelarPedido(v.id, ped(x).id); assert.equal(await estado(x), 'cancelado');
  assert.equal(v.principal(), '');
  // terminou a revisão 1: no PC, aplicar o pedido cria a revisão 2 e só então ele entra no diário da IA
  fs.writeFileSync(path.join(v.dir, 'pedidos.jsonl'), JSON.stringify({ ...ped(y) }) + '\n' + JSON.stringify({ id: ped(y).id, status: 'feito', revAplicada: 2 }) + '\n');
  const feito = (await v.pede({}, y)).j.pedido; assert.deepEqual([feito.estado, feito.revisaoAplicada], ['concluido', 2]);
  await a.pc('revogar', { aparelho: s.id });
  assert.equal(ped(z).status, 'cancelado'); assert.equal(ped(y).status, 'feito');
  assert.equal((await v.pede({})).s, 401);
});
test('vídeo: aplicar no PC copia o pedido para o diário da IA antes do texto sair', async () => {
  const { a, v } = await comVideo(), id = uuid(); await v.pede({}, id);
  const f = path.join(v.dir, 'job.json'), j = JSON.parse(fs.readFileSync(f, 'utf8')), p = a.vivo.interno.pedidoDe(v.id, id);
  jsonAtomico(f, { ...j, execucao: { rev: 1, fim: 'failed', runId: uuid() } });
  jsonAtomico(path.join(v.dir, 'revisoes', revNome(1), 'estado.json'), { estado: 'failed', rev: 1, erro: 'x', atualizadoEm: new Date().toISOString() });
  const r = await v.acao('POST', '/iniciar', { pedidoId: p.id });
  assert.equal(r.s, 200, r.t); assert.ok(r.j.promptInicial.includes('mais rápido'), JSON.stringify(r.j).slice(0, 400));
  assert.ok(v.principal().includes(p.id)); assert.equal(v.principal().trim().split('\n').length, 1);
});
test('vídeo: nível "ver" não manda pedido', async () => {
  const { a, s, v } = await comVideo(); await a.permite(s, 'video', v.id, 'ver');
  assert.equal((await v.pede({})).s, 404);
});
