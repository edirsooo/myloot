// Teste de interface (Playwright no Chrome) da tela remota do celular contra servidor real e proxy TLS simulado. Portas 7200-7299.
'use strict';
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const https = require('https');
const net = require('net');
const cp = require('child_process');
const crypto = require('crypto');
const zlib = require('zlib');

const RAIZ = path.resolve(__dirname, '../..');
const LEVE = [process.env.MYLOOT_TESTE_LEVE, path.join(RAIZ, '_ferramentas/teste_leve.js')].find((f) => f && fs.existsSync(f));
const SSL = [process.env.MYLOOT_OPENSSL, 'openssl', 'C:/Program Files/Git/mingw64/bin/openssl.exe', 'C:/Program Files/Git/usr/bin/openssl.exe'].find((f) => f && cp.spawnSync(f, ['version'], { windowsHide: true }).status === 0);
const PY = ['python', 'python3'].find((c) => cp.spawnSync(c, ['-c', 'import playwright'], { windowsHide: true }).status === 0);
const skip = !LEVE ? 'sem teste_leve.js' : !SSL ? 'sem openssl' : !PY ? 'sem python playwright' : false;

const { jsonAtomico, sha, revNome } = require(path.join(RAIZ, 'video/arquivos'));
const BASE = fs.mkdtempSync(path.join(os.tmpdir(), 'myloot-celular-tela-'));
const leve = LEVE && require(LEVE);
if (leve) leve.preparar(__dirname, BASE);

const CONTA = 'pessoa@exemplo.test';
const HOST = 'maquina.teste.ts.net';
const ORIGEM = 'https://' + HOST;
const DADOS = path.join(BASE, 'dados');
const FALSO = path.join(BASE, 'falso');
const PRINTS = process.env.MYLOOT_PRINTS || path.join(BASE, 'prints');

const espera = (n) => new Promise((ok) => setTimeout(ok, n));
async function ate(fn, prazo = 15000) {
  const f = Date.now() + prazo;
  for (;;) {
    const r = await fn();
    if (r) return r;
    if (Date.now() > f) throw new Error('prazo: ' + fn);
    await espera(40);
  }
}
const livre = (p) => new Promise((ok) => {
  const s = net.createServer();
  s.once('error', () => ok(false));
  s.listen(p, '127.0.0.1', () => s.close(() => ok(true)));
});
let prox = 7200;
const porta = async () => {
  for (; prox < 7300; prox++) if (await livre(prox)) return prox++;
  throw new Error('sem porta livre em 7200-7299');
};

function makePng(w = 160, h = 90) {
  const crc = (b) => {
    let c = 0xffffffff;
    for (const x of b) {
      c ^= x;
      for (let i = 0; i < 8; i++) c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0);
    }
    const o = Buffer.alloc(4);
    o.writeUInt32BE((c ^ 0xffffffff) >>> 0, 0);
    return o;
  };
  const chunk = (t, d) => {
    const tb = Buffer.from(t);
    const len = Buffer.alloc(4);
    len.writeUInt32BE(d.length, 0);
    return Buffer.concat([len, tb, d, crc(Buffer.concat([tb, d]))]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 2; // RGB
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) {
    const row = y * (w * 3 + 1);
    raw[row] = 0;
    for (let x = 0; x < w; x++) {
      raw[row + 1 + x * 3] = 255;
      raw[row + 1 + x * 3 + 1] = 126;
      raw[row + 1 + x * 3 + 2] = 0;
    }
  }
  return Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

let P = {};
let srv;
let proxy;
let ctrlSrv;
let cert;
let spki;
let pcTok;
let chTok;
let modo = ''; // a rede: '' normal, '503' o Tailscale responde sem o computador, 'corta' nada responde, 'engole' o pedido chega e a resposta se perde
const fluxos = new Set();
let chatPrincipal;
let chatPendente;
let videoJob;
const prep = path.join(RAIZ, 'test/chat/servidor-preparo.js');

function pede(o) {
  return new Promise((ok, no) => {
    const corpo = o.corpo === undefined ? undefined : typeof o.corpo === 'string' ? o.corpo : JSON.stringify(o.corpo);
    const q = (o.tls ? https : http).request({
      host: '127.0.0.1',
      port: o.porta,
      method: o.m || 'GET',
      path: o.rota,
      setHost: false,
      agent: false,
      ...(o.tls ? { ca: cert, servername: HOST } : {}),
      headers: { ...(corpo === undefined ? {} : { 'Content-Length': Buffer.byteLength(corpo) }), ...o.h },
    }, (r) => {
      const L = [];
      r.on('data', (c) => L.push(c));
      r.on('error', no);
      r.on('end', () => {
        const b = Buffer.concat(L);
        const t = b.toString('utf8');
        let j = null;
        try { j = JSON.parse(t); } catch (_) {}
        ok({ s: r.statusCode, h: r.headers, t, j, b });
      });
    });
    q.on('error', no);
    if (corpo !== undefined) q.write(corpo);
    q.end();
  });
}

const PC = () => 'http://127.0.0.1:' + P.pc;
const pc = (m, rota, corpo, h) => pede({
  porta: P.pc,
  m,
  rota,
  corpo,
  h: { Host: '127.0.0.1:' + P.pc, 'X-MyLoot': '1', ...(m === 'POST' ? { 'Content-Type': 'application/json', Origin: PC() } : {}), ...h },
});

async function cel(acao, corpo) {
  const r = await pc(corpo ? 'POST' : 'GET', '/api/celular' + (acao ? '/' + acao : ''), corpo, {
    'X-MyLoot-Celular': '1',
    ...(corpo ? { 'X-MyLoot-Celular-Token': pcTok } : {}),
  });
  if (r.j?.token) pcTok = r.j.token;
  assert.equal(r.s, 200, acao + ' ' + r.t);
  return r.j;
}

async function chat(m, rota, corpo) {
  if (!chTok) chTok = (await pc('GET', '/api/chat/bootstrap', undefined, { 'X-MyLoot-Chat': '1' })).j.token;
  const r = await pc(m, '/api/chat' + rota, corpo, { 'X-MyLoot-Chat': '1', 'X-MyLoot-Chat-Token': chTok });
  assert.ok(r.s < 300, rota + ' ' + r.t);
  return r.j;
}

async function subir() {
  const app = leve.app(process.env.MYLOOT_TESTE_APP || RAIZ); // MYLOOT_TESTE_APP: outra versão do app, para comparar
  pcTok = chTok = null;
  srv = cp.spawn(process.execPath, ['-r', prep, path.join(app, 'server.js')], {
    cwd: app,
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe'],
    env: {
      ...process.env,
      MYLOOT_DATA: DADOS,
      MYLOOT_PORT: String(P.pc),
      MYLOOT_SEM_AVISO: '1',
      MYLOOT_CODEX_PROFILES_DIR: path.join(BASE, 'codex'),
      FALSO_DIR: FALSO,
      FALSO_APP: app,
    },
  });
  srv.fim = new Promise((ok) => srv.on('close', ok));
  srv.txt = '';
  for (const s of [srv.stdout, srv.stderr]) s.on('data', (c) => { srv.txt += c; });
  await ate(async () => {
    if (srv.exitCode !== null) throw new Error('servidor não subiu: ' + srv.txt);
    return pc('GET', '/').then((r) => r.s === 200, () => false);
  }, 40000);
}

async function descer() {
  await pc('POST', '/api/shutdown', {}).catch(() => {});
  const ok = await Promise.race([srv.fim.then(() => true), espera(15000).then(() => false)]);
  if (!ok) { srv.kill(); await srv.fim; }
  return ok;
}

function ligaProxy(key) {
  proxy = https.createServer({ key, cert }, (q, r) => {
    if (modo === 'corta') return q.socket.destroy();
    if (modo === '503') {
      r.writeHead(503, { 'Content-Type': 'application/json' });
      r.end(JSON.stringify({ erro: { code: 'unavailable', message: 'Sem conexão com o computador.' } }));
      return;
    }
    const h = {};
    for (const [k, v] of Object.entries(q.headers)) if (!k.startsWith('tailscale-') && !k.startsWith('x-forwarded-')) h[k] = v;
    Object.assign(h, {
      'tailscale-user-login': CONTA,
      'tailscale-user-name': 'Pessoa',
      'x-forwarded-for': '100.64.0.9',
      'x-forwarded-proto': 'https',
      'x-forwarded-host': q.headers.host,
    });
    const s = http.request({ host: '127.0.0.1', port: P.cel, method: q.method, path: q.url, headers: h, setHost: false, agent: false }, (x) => {
      if (modo === 'engole' && q.method === 'POST') { modo = 'corta'; x.resume(); return x.on('end', () => { r.destroy(); proxy.closeAllConnections(); }); }
      r.writeHead(x.statusCode, x.headers);
      r.flushHeaders();
      if (/event-stream/.test(x.headers['content-type'])) { const f = { x, r }; fluxos.add(f); r.on('close', () => fluxos.delete(f)); }
      x.pipe(r);
      x.on('close', () => { if (!x.complete) r.destroy(); });
    });
    s.on('error', () => {
      if (!r.headersSent) r.writeHead(502);
      r.end();
    });
    r.on('close', () => s.destroy());
    q.pipe(s);
  });
  return new Promise((ok, no) => { proxy.once('error', no); proxy.listen(P.tls, '127.0.0.1', ok); });
}

function criaVideoJob(id, titulo) {
  const dir = path.join(DADOS, 'video-jobs', id);
  const revDir = path.join(dir, 'revisoes', revNome(1));
  fs.mkdirSync(revDir, { recursive: true });
  const j = {
    id,
    titulo,
    revisao: 1,
    direcao: 'SEGREDO',
    pastaTrabalho: path.join(dir, 'trabalho'),
    criadoEm: '2026-11-29T00:00:00Z',
    atualizadoEm: '2026-11-29T00:00:00Z',
  };
  jsonAtomico(path.join(dir, 'job.json'), j);
  const buf = makePng();
  fs.writeFileSync(path.join(revDir, 'ultimo.png'), buf);
  fs.writeFileSync(path.join(revDir, 'ultimo.json'), JSON.stringify({ rev: 1, t: 3.5, sha256: sha(buf), arquivo: 'ultimo.png' }));
  return { id, dir, j };
}

function ligaControle() {
  ctrlSrv = http.createServer(async (req, res) => {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const b = chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {};
    const send = (o) => { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); };
    try {
      if (req.url === '/pc/parear') {
        const r = await cel('parear', {});
        return send({ codigo: r.codigo });
      }
      if (req.url === '/pc/confirmar') {
        const s = await cel('');
        await cel('confirmar', { id: s.solicitacao.id });
        return send({ ok: true });
      }
      if (req.url === '/pc/permissao') {
        const s = await cel('');
        const ap = s.aparelhos.at(-1);
        await cel('permissao', { aparelho: ap.id, tipo: b.tipo, id: b.id, nivel: b.nivel });
        return send({ ok: true });
      }
      if (req.url === '/pc/revogar') {
        const s = await cel('');
        await cel('revogar', { aparelho: s.aparelhos.at(-1).id });
        return send({ ok: true });
      }
      if (req.url === '/pc/pedido-confirmar') {
        const s = await ate(async () => {
          const st = await cel('');
          return st.pedidos && st.pedidos.length ? st.pedidos : null;
        });
        for (const p of s) await cel('pedido-confirmar', { id: p.id, marca: p.marca });
        return send({ ok: true, count: s.length });
      }
      if (req.url === '/pc/chat-msg') {
        const meta = await chat('GET', '/sessions/' + b.id);
        const part = meta.session.participants[0].id;
        const corpo = { clientMessageId: crypto.randomUUID(), text: b.text, participantIds: [part] };
        await ate(() => chat('POST', '/sessions/' + b.id + '/messages', corpo).then(() => true, () => false), 50000); // a fila pode estar cheia
        return send({ ok: true });
      }
      if (req.url === '/pc/decide') {
        const hist = await ate(async () => {
          const h = await chat('GET', '/sessions/' + b.id + '/history?limit=50&after=0');
          const reqEv = h.items.filter((e) => e.type === 'approval.requested').at(-1);
          const resolved = reqEv && h.items.some((e) => e.type === 'approval.resolved' && e.data.approvalId === reqEv.data.approvalId);
          return reqEv && !resolved ? reqEv : null;
        });
        await chat('POST', '/sessions/' + b.id + '/approvals/' + hist.data.approvalId, { answers: b.answers });
        return send({ ok: true });
      }
      if (req.url === '/proxy/drop') {
        modo = b.modo;
        if (modo !== 'engole') proxy.closeAllConnections();
        return send({ ok: true });
      }
      if (req.url === '/proxy/pendura') { // a conexão ao vivo continua aberta, mas não chega mais nada
        for (const f of fluxos) { f.x.unpipe(f.r); f.x.resume(); }
        return send({ ok: true, n: fluxos.size });
      }
      if (req.url === '/pc/mensagens') {
        const L = [];
        for (let depois = 0; ;) {
          const h = await chat('GET', '/sessions/' + b.id + '/history?limit=200&after=' + depois);
          if (!h.items.length) break;
          L.push(...h.items); depois = h.items.at(-1).seq;
        }
        return send({ textos: L.filter((e) => e.type === 'message.user').map((e) => e.data.text) });
      }
      if (req.url === '/proxy/restore') {
        modo = '';
        return send({ ok: true });
      }
      if (req.url === '/video/rev2') {
        const rev2Dir = path.join(videoJob.dir, 'revisoes', revNome(2));
        fs.mkdirSync(rev2Dir, { recursive: true });
        jsonAtomico(path.join(videoJob.dir, 'job.json'), { ...videoJob.j, revisao: 2, atualizadoEm: new Date().toISOString() });
        const buf = makePng();
        fs.writeFileSync(path.join(rev2Dir, 'ultimo.png'), buf);
        fs.writeFileSync(path.join(rev2Dir, 'ultimo.json'), JSON.stringify({ rev: 2, t: 5.0, sha256: sha(buf), arquivo: 'ultimo.png' }));
        return send({ ok: true });
      }
      if (req.url === '/server/restart') {
        await descer();
        await subir();
        await ate(async () => (await cel('')).noAr);
        return send({ ok: true });
      }
      res.writeHead(404);
      res.end('{}');
    } catch (e) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ erro: e.message }));
    }
  });
  return new Promise((ok, no) => { ctrlSrv.once('error', no); ctrlSrv.listen(P.ctrl, '127.0.0.1', ok); });
}

before(async () => {
  if (skip) return;
  fs.mkdirSync(FALSO, { recursive: true });
  fs.writeFileSync(path.join(FALSO, 'estado.json'), '{}');
  P.pc = await porta();
  P.cel = await porta();
  P.tls = await porta();
  P.ctrl = await porta();
  const k = path.join(BASE, 'k.pem');
  const c = path.join(BASE, 'c.pem');
  const r = cp.spawnSync(SSL, ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', k, '-out', c, '-days', '2', '-subj', '/CN=' + HOST, '-addext', 'subjectAltName=DNS:' + HOST], {
    windowsHide: true,
    env: { ...process.env, MSYS_NO_PATHCONV: '1', MSYS2_ARG_CONV_EXCL: '*' },
  });
  assert.equal(r.status, 0, String(r.stderr));
  cert = fs.readFileSync(c);
  spki = crypto.createHash('sha256').update(crypto.createPublicKey(cert).export({ type: 'spki', format: 'der' })).digest('base64');

  await subir();
  await cel('');
  await cel('configurar', { conta: CONTA, origem: ORIGEM, porta: P.cel });
  assert.equal((await cel('ligar', {})).noAr, true);
  await ligaProxy(fs.readFileSync(k));
  await ligaControle();

  const pastaOk = path.join(BASE, 'pasta-ok');
  const pastaNao = path.join(BASE, 'pasta-nao');
  fs.mkdirSync(pastaOk);
  fs.mkdirSync(pastaNao);
  const pf = (await chat('GET', '/providers')).providers[0].profiles[0];
  const pjOk = await chat('POST', '/projects', { cwd: pastaOk, trusted: true });
  const pjNao = await chat('POST', '/projects', { cwd: pastaNao, trusted: false });
  chatPrincipal = (await chat('POST', '/sessions', { projectId: pjOk.id, title: 'Conversa Principal', participants: [{ profileId: pf.id }] })).id;
  chatPendente = (await chat('POST', '/sessions', { projectId: pjNao.id, title: 'Conversa Pendente', participants: [{ profileId: pf.id }] })).id;
  videoJob = criaVideoJob('vj-' + crypto.randomBytes(12).toString('hex'), 'Edição Piloto');
}, { timeout: 120000 });

after(async () => {
  if (ctrlSrv) { ctrlSrv.closeAllConnections(); ctrlSrv.close(); }
  if (proxy) { proxy.closeAllConnections(); proxy.close(); }
  if (srv && srv.exitCode === null) await descer();
}, { timeout: 60000 });

test('tela do celular (Playwright no Chrome): pareamento, chat, vídeo, 360/390/1440 px, Voxel/Moderno claro/escuro e queda de rede', { skip, timeout: 400000 }, async (t) => {
  const pyScript = path.join(__dirname, 'tela_playwright.py');
  const res = await new Promise((resolve) => {
    const child = cp.spawn(PY, [
      '-u',
      pyScript,
      'http://127.0.0.1:' + P.ctrl,
      ORIGEM,
      spki,
      String(P.tls),
      HOST,
      chatPrincipal,
      chatPendente,
      videoJob.id,
      PRINTS,
    ], { cwd: BASE, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    const onAbort = () => { try { child.kill(); } catch (_) {} };
    t.signal.addEventListener('abort', onAbort, { once: true });
    let out = '';
    let err = '';
    child.stdout.on('data', (c) => { out += c; process.stdout.write(c); });
    child.stderr.on('data', (c) => { err += c; process.stderr.write(c); });
    child.on('close', (code) => { t.signal.removeEventListener('abort', onAbort); resolve({ code, out, err }); });
  });
  assert.equal(res.code, 0, 'Playwright falhou:\nSTDOUT:\n' + res.out + '\nSTDERR:\n' + res.err);
  assert.match(res.out, /CHROME_OK/);
  console.log('Prints salvos em:', PRINTS);
});
