// Segunda revisão do acesso pelo celular (origem do turno, retirada de vídeo e marca da sessão). IA de mentira, nada real. Portas 7400-7479.
// MYLOOT_TESTE_APP=<pasta> roda contra outra cópia do app (para ver a falha antes da correção).
'use strict';
const { test, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http'), crypto = require('crypto');
const { spawn } = require('child_process'), RAIZ = path.resolve(process.env.MYLOOT_TESTE_APP || path.join(__dirname, '../..'));
const createChat = require(path.join(RAIZ, 'chat')), createMobile = require(path.join(RAIZ, 'mobile')), createVideo = require(path.join(RAIZ, 'video')), { jsonAtomico, revNome } = require(path.join(RAIZ, 'video/arquivos'));
const BASE = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'myloot-celular-revisao2-')));
const LEVE = [process.env.MYLOOT_TESTE_LEVE, path.join(__dirname, '../../_ferramentas/teste_leve.js')].find((f) => f && fs.existsSync(f));
if (LEVE) require(LEVE).preparar(__dirname, BASE);
const CONTA = 'pessoa@exemplo.test', HOST = 'maquina.teste.ts.net', ORIGEM = 'https://' + HOST;
const CASA = path.join(BASE, 'casa'); fs.mkdirSync(CASA); process.env.USERPROFILE = process.env.HOME = CASA;
const uuid = () => crypto.randomUUID(), espera = (n) => new Promise((ok) => setTimeout(ok, n));
async function ate(fn, prazo = 8000) { const f = Date.now() + prazo; for (;;) { const r = await fn(); if (r) return r; if (Date.now() > f) throw new Error('prazo: ' + fn); await espera(15); } }
const abertos = new Set();
let n = 0, porta = 7400;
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
  for (;;) { const ok = await new Promise((v) => { const nao = () => v(false); a.srv.once('error', nao); a.srv.listen(porta, '127.0.0.1', () => { a.srv.off('error', nao); v(true); }); }); porta = porta >= 7479 ? 7400 : porta + 1; if (ok) break; }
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
      a.cp = porta; porta = porta >= 7479 ? 7400 : porta + 1;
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
function edicao(a, rev = 1) {
  const id = 'vj-' + crypto.randomBytes(12).toString('hex'), dir = path.join(a.raiz, 'video-jobs', id), poe = (r) => { fs.mkdirSync(path.join(dir, 'revisoes', revNome(r)), { recursive: true }); jsonAtomico(path.join(dir, 'job.json'), { id, titulo: 'Edição', revisao: r, direcao: 'SEGREDO', pastaTrabalho: path.join(dir, 'trabalho'), criadoEm: '2026-11-29T00:00:00Z', atualizadoEm: '2026-11-29T00:00:00Z' }); };
  for (let r = 1; r <= rev; r++) poe(r);
  return { id, dir, poe };
}

// ---------- 4. origem do turno ----------
for (const depois of ['recusar', 'confirmar', 'queda']) test('4. o PC usa o mesmo código e texto do pedido que espera: o celular não herda o turno (' + depois + ')', async () => {
  const { a, c, s } = await pronto({ semContencao: true }), id = uuid();
  assert.equal((await a.msg(s, c, 'ferramenta', id)).j.pedido.estado, 'aguardando_confirmacao');
  assert.ok((await a.pcMsg(c, 'ferramenta', id)).s < 300);
  const apr = await aprDe(a, s, c);
  if (depois === 'confirmar') {
    const [p] = (await a.pc('')).j.pedidos, r = await a.pc('pedido-confirmar', { id, marca: p.marca });
    assert.equal(r.s, 409, 'o pedido herdou o turno do PC: ' + r.t); assert.equal((await a.ped(s, c, id)).estado, 'interrompido'); assert.deepEqual((await a.pc('')).j.pedidos, []);
  }
  if (depois === 'queda') { // despachando sem retorno: a reconciliação olha o histórico
    const f = path.join(a.raiz, 'mobile', 'pedidos.json'), o = JSON.parse(fs.readFileSync(f, 'utf8'));
    Object.assign(o.pedidos[0], { estado: 'despachando' }); fs.writeFileSync(f, JSON.stringify(o));
    const P = require(path.join(RAIZ, 'mobile/pedidos'))({ store: require(path.join(RAIZ, 'mobile/store'))(a.raiz), chat: a.chat.interno, video: a.vivo.interno, podeMandar: () => true, falha(x, k, m) { throw Object.assign(new Error(m), { status: x, code: k }); } });
    assert.equal(P.doAparelho(s.id, 'chat', c.id).find((p) => p.id === id).estado, 'interrompido', 'o pedido herdou o turno do PC');
    assert.throws(() => P.decidir({ aparelho: { id: s.id } }, c.id, apr.dados.approvalId, { decisionId: 'deny' }), (e) => e.status === 404);
  }
  const r = await decide(a, s, c, apr.dados.approvalId, { decisionId: 'deny' });
  assert.equal(r.s, 404, 'o celular negou a aprovação do turno do PC'); assert.deepEqual(a.ia.decisoes, []);
  assert.equal((await decidePC(a, c, apr.dados.approvalId, { decisionId: 'deny' })).s, 200);
});
test('4. o turno do celular grava a origem, e o PC não o reaproveita com o mesmo código', async () => {
  const { a, c, s } = await pronto(), id = uuid(); await a.msg(s, c, 'oi', id); await a.vira(s, c, id, 'concluido');
  assert.equal((await a.hist(c)).find((e) => e.type === 'message.user').data.origem, 'celular');
  assert.equal((await a.pcMsg(c, 'oi', id)).s, 409);
  const doPC = uuid(); await a.pcMsg(c, 'pc', doPC); assert.ok((await a.pcMsg(c, 'pc', doPC)).s < 300, 'o reenvio do próprio PC continua idempotente');
});

// ---------- 5. retirada de vídeo ----------
const TIRAR = [['revogar', (a, s) => a.pc('revogar', { aparelho: s.id })], ['tirar a permissão', (a, s, v) => a.pc('permissao', { aparelho: s.id, tipo: 'video', id: v.id, nivel: 'ver' })], ['desligar', (a) => a.pc('desligar', {})]];
async function reservado() {
  const a = await subir(); await a.ligar(); const s = await a.parear(), v = edicao(a), c = await a.conversa(), id = uuid(); await a.permite(s, 'video', v.id);
  assert.equal((await a.cel('POST', '/video/' + v.id + '/requests', s, { id, texto: 'mais rápido', rev: 1, escopo: 'geral' })).s, 202);
  v.ped = () => a.vivo.interno.pedidoDe(v.id, id); v.job = () => JSON.parse(fs.readFileSync(path.join(v.dir, 'job.json'), 'utf8'));
  v.acao = (rota, corpo) => pede(a.lp, 'POST', '/api/video/jobs/' + v.id + rota, { Host: '127.0.0.1:' + a.lp, Origin: 'http://127.0.0.1:' + a.lp, 'Content-Type': 'application/json', 'X-MyLoot': '1' }, JSON.stringify(corpo));
  jsonAtomico(path.join(v.dir, 'job.json'), { ...v.job(), chatSessionId: c.id, execucao: { rev: 1, fim: 'failed', runId: uuid() } });
  jsonAtomico(path.join(v.dir, 'revisoes', revNome(1), 'estado.json'), { estado: 'failed', rev: 1, erro: 'x', atualizadoEm: new Date().toISOString() });
  v.reserva = async () => { const r = await v.acao('/iniciar', { pedidoId: v.ped().id }); assert.equal(r.s, 200, r.t); assert.ok(r.j.clientMessageId, r.t); return r.j; };
  return { a, s, v, c, id };
}
for (const [nome, tira] of TIRAR) test('5. ' + nome + ' depois da reserva e antes do turno: a correção não começa e o painel sai da espera', async () => {
  const { a, s, v, c } = await reservado(), r = await v.reserva();
  assert.equal((await tira(a, s, v)).s, 200);
  const m = await a.pcMsg(c, r.promptInicial, r.clientMessageId);
  await espera(150); assert.equal(a.ia.prompts.length, 0, 'a IA recebeu a correção retirada'); assert.equal(m.s, 409, m.t);
  assert.equal(v.ped().status, 'cancelado'); assert.equal(a.vivo.interno.estado(v.job()).estado, 'cancelled');
  assert.equal((await v.acao('/iniciar', { pedidoId: v.ped().id })).s, 409);
  const p = (await v.acao('/corrigir', { texto: 'do pc', escopo: 'geral', rev: 1, modo: 'aplicar_agora' })).j, i = await v.acao('/iniciar', { pedidoId: p.id });
  assert.equal(i.s, 200, 'o PC continua podendo corrigir'); assert.ok((await a.pcMsg(c, i.j.promptInicial, i.j.clientMessageId)).s < 300); await ate(() => a.ia.prompts.length === 1);
});
test('5. turno criado que ainda não chegou à IA: retirar cancela', async () => {
  const { a, s, v, c } = await reservado(); let solta; a.ia.antesDeAbrir = () => new Promise((ok) => { solta = ok; });
  const r = await v.reserva(); assert.ok((await a.pcMsg(c, r.promptInicial, r.clientMessageId)).s < 300); await ate(() => solta);
  assert.equal((await a.pc('revogar', { aparelho: s.id })).s, 200); solta(); await espera(150);
  assert.equal(a.ia.prompts.length, 0, 'a IA recebeu a correção retirada'); assert.equal(v.ped().status, 'cancelado');
});
test('5. sem nada retirado, a correção do celular aplicada no PC segue até a IA, e retirar depois não derruba o que já roda', async () => {
  const { a, s, v, c } = await reservado(), r = await v.reserva();
  assert.ok((await a.pcMsg(c, r.promptInicial, r.clientMessageId)).s < 300); await ate(() => a.ia.prompts.length === 1);
  assert.ok(!(await a.hist(c)).some((e) => e.data.origem), 'o turno é do computador');
  jsonAtomico(path.join(v.dir, 'revisoes', revNome(v.job().revisao), 'estado.json'), { estado: 'running', rev: v.job().revisao, atualizadoEm: new Date().toISOString() });
  assert.equal((await a.pc('revogar', { aparelho: s.id })).s, 200); assert.equal(a.vivo.interno.estado(v.job()).estado, 'running'); assert.equal(v.ped().status, 'pendente');
});
function quebra(dir) {
  const r = { appendFileSync: fs.appendFileSync, openSync: fs.openSync, renameSync: fs.renameSync, writeFileSync: fs.writeFileSync }, o = { ruim: true, volta: () => Object.assign(fs, r) };
  const nega = (f) => { if (o.ruim && path.resolve(String(f)).startsWith(dir)) throw Object.assign(new Error('EIO'), { code: 'EIO' }); };
  fs.appendFileSync = (f, ...x) => { nega(f); return r.appendFileSync(f, ...x); };
  fs.writeFileSync = (f, ...x) => { if (typeof f === 'string') nega(f); return r.writeFileSync(f, ...x); };
  fs.openSync = (f, m, ...x) => { if (/[wa+]/.test(String(m))) nega(f); return r.openSync(f, m, ...x); };
  fs.renameSync = (x, y) => { nega(y); return r.renameSync(x, y); };
  return o;
}
test('5. o diário da edição não grava: a resposta não é 200, nada remoto funciona e a retirada é retomada ao reabrir', async () => {
  const { a, s, v, c } = await reservado(), r = await v.reserva(), d = quebra(v.dir);
  try {
    const t = await a.pc('revogar', { aparelho: s.id }); assert.equal(t.s, 503, 'respondeu ' + t.s);
    const e = (await a.pc('')).j; assert.equal(e.noAr, false); assert.equal(e.aparelhos.length, 0);
    assert.equal((await a.pcMsg(c, r.promptInicial, r.clientMessageId)).s, 409); await espera(120); assert.equal(a.ia.prompts.length, 0);
    assert.match(a.disco(), /"retirada":true/);
    await a.fechar(); d.ruim = false;
    const b = await subir({ raiz: a.raiz }); await ate(() => b.vivo.interno.pedidoDe(v.id, JSON.parse(a.disco()).pedidos[0].id).status === 'cancelado');
    assert.equal(b.vivo.interno.estado(v.job()).estado, 'cancelled');
    assert.equal((await b.pcMsg(c, r.promptInicial, r.clientMessageId)).s, 409); await espera(80); assert.equal(b.ia.prompts.length, 0);
  } finally { d.volta(); }
});
test('5. sem reabrir: quando o disco volta, a retirada pendente termina sozinha e o acesso reabre', async () => {
  const { a, s, v } = await reservado(); await v.reserva(); const d = quebra(v.dir);
  try { assert.equal((await a.pc('revogar', { aparelho: s.id })).s, 503); d.ruim = false; await ate(async () => (await a.pc('')).j.noAr); assert.equal(v.ped().status, 'cancelado'); }
  finally { d.volta(); }
});

// ---------- 6. marca da sessão ----------
// cada vez que o MyLoot "abre" é um processo de verdade; "ruim" = todos os lugares recusam gravação
const FILHO = [
  "const fs = require('fs'), path = require('path'), [raiz, casa, app, modo] = process.argv.slice(1); process.env.USERPROFILE = process.env.HOME = casa;",
  "let ruim = false; const nega = (f) => { const x = path.resolve(String(f)); if (ruim && (x.startsWith(raiz) || x.startsWith(casa))) throw Object.assign(new Error('EIO'), { code: 'EIO' }); };",
  "const o = fs.openSync, r = fs.renameSync, t = fs.truncateSync; fs.openSync = (f, m, ...x) => { if (/[wa+]/.test(String(m))) nega(f); return o(f, m, ...x); }; fs.renameSync = (a, b) => { nega(a); return r(a, b); }; fs.truncateSync = (f, ...x) => { nega(f); return t(f, ...x); };",
  "const S = require(path.join(app, 'mobile/store')), s = S(raiz), H = S.sha('cookie');",
  "if (/^criar/.test(modo)) { s.mudar((e) => Object.assign(e, { ligado: true, aparelhos: [], conta: 'pessoa@exemplo.test', origem: 'https://maquina.teste.ts.net' })); s.novoAparelho({ hash: H, apelido: 'C', login: 'pessoa@exemplo.test' }); }",
  "if (/ruim/.test(modo)) { ruim = true; try { s.tirarAparelhos(() => true); } catch (_) {} if (/volta/.test(modo)) ruim = false; }",
  "if (/fechando/.test(modo)) { S.encerrar(); if (/recusa/.test(modo)) { ruim = true; try { s.tirarAparelhos(() => true); } catch (e) { process.stdout.write(e.code + ' '); } } }",
  "process.stdout.write('estado:' + JSON.stringify({ ligado: s.estado.ligado, entra: !!s.porToken('cookie'), aviso: s.aviso }) + ';');",
  "if (/morre/.test(modo)) setInterval(() => {}, 1000); else if (/sai/.test(modo)) process.exit(0);",
].join('\n');
function vida(raiz, modo) {
  return new Promise((ok, no) => {
    const f = spawn(process.execPath, ['-e', FILHO, raiz, CASA, RAIZ, modo], { windowsHide: true }); let t = '', e = '';
    f.stdout.on('data', (d) => { t += d; if (/morre/.test(modo) && t.includes('};')) f.kill('SIGKILL'); }); f.stderr.on('data', (d) => { e += d; });
    f.on('close', () => { const m = /estado:(.*);/.exec(t); if (!m) return no(new Error(t + e)); ok({ ...JSON.parse(m[1]), texto: t }); });
  });
}
const nova = () => { const d = path.join(BASE, 'v' + ++n); fs.mkdirSync(d); return d; };
for (const fim of ['sai', 'morre', '']) test('6. tudo bloqueado ao revogar, e o MyLoot fecha antes de o disco voltar (' + (fim || 'fim normal') + '): o cookie antigo não entra', async () => {
  const d = nova(); assert.equal((await vida(d, 'criar sai')).entra, true);
  await vida(d, 'ruim ' + fim);
  for (let i = 0; i < 2; i++) { const x = await vida(d, 'abrir sai'); assert.equal(x.entra, false, 'cookie antigo entrou'); assert.equal(x.ligado, false); assert.match(x.aviso, /ligue e pareie de novo/); }
  assert.equal((await vida(d, 'criar sai')).entra, true); assert.equal((await vida(d, 'abrir sai')).entra, true, 'reativado no computador, volta a valer');
});
test('6. reinício normal não exige reativação, quantas vezes for', async () => {
  const d = nova(); await vida(d, 'criar sai');
  for (const m of ['abrir sai', 'abrir', 'abrir fechando sai', 'abrir fechando morre', 'abrir sai']) { const x = await vida(d, m); assert.equal(x.entra, true, m); }
  await vida(d, 'ruim volta sai'); assert.equal((await vida(d, 'abrir sai')).entra, false, 'o disco voltou antes de fechar: a retirada foi gravada');
});
test('6. sem encerramento íntegro, fecha; com a marca já gravada, retirar só vale se a marca voltar', async () => {
  const d = nova(); await vida(d, 'criar sai'); await vida(d, 'abrir morre'); assert.equal((await vida(d, 'abrir sai')).entra, false);
  const e = nova(); await vida(e, 'criar sai'); const x = await vida(e, 'abrir fechando recusa sai');
  assert.ok(x.texto.startsWith('closing'), x.texto); assert.equal(x.entra, true, 'recusado por inteiro: nada mudou na memória nem no disco');
});
