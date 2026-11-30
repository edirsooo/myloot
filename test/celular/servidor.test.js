// Acesso pelo celular com o MyLoot de verdade: duas portas, um proxy TLS local no papel do Tailscale Serve e o Chrome. Portas 6700-6759.
// O certificado é descartável, criado na pasta da rodada, e só vale no perfil temporário do navegador (nada é instalado no sistema).
'use strict';
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http'), https = require('https'), net = require('net'), cp = require('child_process'), crypto = require('crypto');
const RAIZ = path.resolve(__dirname, '../..');
const LEVE = [process.env.MYLOOT_TESTE_LEVE, path.join(RAIZ, '_ferramentas/teste_leve.js')].find((f) => f && fs.existsSync(f));
const acha = (L) => L.find((f) => f && fs.existsSync(f));
const NAV = acha([process.env.MYLOOT_CHROME, 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', '/usr/bin/google-chrome', '/usr/bin/chromium', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome']);
const SSL = [process.env.MYLOOT_OPENSSL, 'openssl', 'C:/Program Files/Git/mingw64/bin/openssl.exe', 'C:/Program Files/Git/usr/bin/openssl.exe'].find((f) => f && cp.spawnSync(f, ['version'], { windowsHide: true }).status === 0);
const skip = !LEVE ? 'sem teste_leve.js' : !SSL ? 'sem openssl' : !NAV ? 'sem navegador' : false;
const BASE = fs.mkdtempSync(path.join(os.tmpdir(), 'myloot-celular-servidor-'));
const leve = LEVE && require(LEVE); if (leve) leve.preparar(__dirname, BASE);
const CONTA = 'pessoa@exemplo.test', HOST = 'maquina.teste.ts.net', ORIGEM = 'https://' + HOST;
const DADOS = path.join(BASE, 'dados'), FALSO = path.join(BASE, 'falso'), MOB = path.join(DADOS, 'mobile');
const PRINTS = process.env.MYLOOT_PRINTS;
const espera = (n) => new Promise((ok) => setTimeout(ok, n));
async function ate(fn, prazo = 15000) { const f = Date.now() + prazo; for (;;) { const r = await fn(); if (r) return r; if (Date.now() > f) throw new Error('prazo: ' + fn); await espera(40); } }
const livre = (p) => new Promise((ok) => { const s = net.createServer(); s.once('error', () => ok(false)); s.listen(p, '127.0.0.1', () => s.close(() => ok(true))); });
let prox = 6700; const porta = async () => { for (; prox < 6760; prox++) if (await livre(prox)) return prox++; throw new Error('sem porta livre'); };
let P = {}, srv, proxy, cert, spki, nav, ws, seq = 0, vivos = true, pcTok, chTok;
const pend = new Map(), prep = path.join(RAIZ, 'test/chat/servidor-preparo.js'), identidade = { login: CONTA };

function pede(o) {
  return new Promise((ok, no) => {
    const corpo = o.corpo === undefined ? undefined : typeof o.corpo === 'string' ? o.corpo : JSON.stringify(o.corpo);
    const q = (o.tls ? https : http).request({ host: '127.0.0.1', port: o.porta, method: o.m || 'GET', path: o.rota, setHost: false, agent: false, ...(o.tls ? { ca: cert, servername: HOST } : {}),
      headers: { ...(corpo === undefined ? {} : { 'Content-Length': Buffer.byteLength(corpo) }), ...o.h } }, (r) => { const L = []; r.on('data', (c) => L.push(c)); r.on('error', no); r.on('end', () => { const b = Buffer.concat(L), t = b.toString('utf8'); let j = null; try { j = JSON.parse(t); } catch (_) {} ok({ s: r.statusCode, h: r.headers, t, j, b }); }); });
    q.on('error', no); if (corpo !== undefined) q.write(corpo); q.end();
  });
}
const PC = () => 'http://127.0.0.1:' + P.pc;
const pc = (m, rota, corpo, h) => pede({ porta: P.pc, m, rota, corpo, h: { Host: '127.0.0.1:' + P.pc, 'X-MyLoot': '1', ...(m === 'POST' ? { 'Content-Type': 'application/json', Origin: PC() } : {}), ...h } });
async function cel(acao, corpo) {
  const r = await pc(corpo ? 'POST' : 'GET', '/api/celular' + (acao ? '/' + acao : ''), corpo, { 'X-MyLoot-Celular': '1', ...(corpo ? { 'X-MyLoot-Celular-Token': pcTok } : {}) });
  if (r.j?.token) pcTok = r.j.token;
  assert.equal(r.s, 200, acao + ' ' + r.t); return r.j;
}
async function chat(m, rota, corpo) {
  if (!chTok) chTok = (await pc('GET', '/api/chat/bootstrap', undefined, { 'X-MyLoot-Chat': '1' })).j.token;
  const r = await pc(m, '/api/chat' + rota, corpo, { 'X-MyLoot-Chat': '1', 'X-MyLoot-Chat-Token': chTok });
  assert.ok(r.s < 300, rota + ' ' + r.t); return r.j;
}
// pedido do celular passando pelo proxy TLS
const fone = (m, rota, o = {}) => pede({ porta: P.tls, tls: true, m, rota, corpo: m === 'POST' ? o.corpo || {} : undefined, h: { Host: HOST, ...(m === 'POST' ? { Origin: ORIGEM, 'Content-Type': 'application/json', 'X-MyLoot-Mobile': '1' } : {}), ...(o.cookie ? { Cookie: o.cookie } : {}), ...(o.csrf ? { 'X-MyLoot-CSRF': o.csrf } : {}), ...o.h } });
// direto na porta do celular, sem passar pelo proxy
const direto = (rota, h = {}, m = 'GET') => { const c = { Host: HOST, 'Tailscale-User-Login': CONTA, 'X-Forwarded-Proto': 'https', ...h }; for (const k of Object.keys(c)) if (c[k] === undefined) delete c[k]; return pede({ porta: P.cel, m, rota, h: c, corpo: m === 'GET' || m === 'HEAD' ? undefined : {} }); };
const bisc = (r, n) => { const c = [].concat(r.h['set-cookie'] || []).find((x) => x.startsWith(n + '=')); return c && c.split(';')[0]; };
async function subir(extra = {}) {
  const app = leve.app(RAIZ); pcTok = chTok = null;
  srv = cp.spawn(process.execPath, ['-r', prep, path.join(app, 'server.js')], { cwd: app, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, MYLOOT_DATA: DADOS, MYLOOT_PORT: String(P.pc), MYLOOT_SEM_AVISO: '1', MYLOOT_CODEX_PROFILES_DIR: path.join(BASE, 'codex'), FALSO_DIR: FALSO, FALSO_APP: app, ...extra } });
  srv.fim = new Promise((ok) => srv.on('close', ok)); srv.txt = '';
  for (const s of [srv.stdout, srv.stderr]) s.on('data', (c) => { srv.txt += c; });
  await ate(async () => { if (srv.exitCode !== null) throw new Error('servidor não subiu: ' + srv.txt); return pc('GET', '/').then((r) => r.s === 200, () => false); }, 40000);
}
async function descer() {
  await pc('POST', '/api/shutdown', {}).catch(() => {});
  const ok = await Promise.race([srv.fim.then(() => true), espera(15000).then(() => false)]);
  if (!ok) { srv.kill(); await srv.fim; }
  return ok;
}
// o papel do Serve: tira a identidade que veio do cliente, põe a verdadeira e preserva o Host
function ligaProxy(key) {
  proxy = https.createServer({ key, cert }, (q, r) => {
    const h = {};
    for (const [k, v] of Object.entries(q.headers)) if (!k.startsWith('tailscale-') && !k.startsWith('x-forwarded-')) h[k] = v;
    Object.assign(h, identidade.login ? { 'tailscale-user-login': identidade.login, 'tailscale-user-name': 'Pessoa' } : {}, identidade.funnel ? { 'tailscale-funnel-request': '?1' } : {}, { 'x-forwarded-for': '100.64.0.9', 'x-forwarded-proto': 'https', 'x-forwarded-host': q.headers.host });
    const s = http.request({ host: '127.0.0.1', port: P.cel, method: q.method, path: q.url, headers: h, setHost: false, agent: false }, (x) => { r.writeHead(x.statusCode, x.headers); r.flushHeaders(); x.pipe(r); x.on('close', () => { if (!x.complete) r.destroy(); }); });
    s.on('error', () => { if (!r.headersSent) r.writeHead(502); r.end(); }); r.on('close', () => s.destroy()); q.pipe(s);
  });
  return new Promise((ok, no) => { proxy.once('error', no); proxy.listen(P.tls, '127.0.0.1', ok); });
}
async function parear(apelido) {
  const { codigo } = await cel('parear', {}), p = await fone('POST', '/api/mobile/pair', { corpo: { codigo, apelido } }); assert.equal(p.s, 202, p.t);
  await cel('confirmar', { id: (await cel('')).solicitacao.id });
  const f = await fone('POST', '/api/mobile/pair/finish', { cookie: bisc(p, '__Host-myloot-pair') }); assert.equal(f.s, 200, f.t);
  const s = { cookie: bisc(f, '__Host-myloot-mobile') };
  s.csrf = (await fone('GET', '/api/mobile/session', s)).j.csrf; s.id = (await cel('')).aparelhos.at(-1).id;
  return s;
}

// ---------- navegador ----------
const cmd = (method, params = {}, sessionId) => new Promise((ok, no) => { const id = ++seq; pend.set(id, { ok, no }); ws.send(JSON.stringify({ id, method, params, sessionId })); });
async function abreNav() {
  const pn = await porta();
  nav = cp.spawn(NAV, ['--headless=new', '--disable-gpu', '--remote-debugging-port=' + pn, '--user-data-dir=' + path.join(BASE, 'nav'), '--no-first-run', '--no-default-browser-check', '--disable-background-networking', '--disable-component-update', '--disable-sync', '--disable-extensions', '--mute-audio',
    '--ignore-certificate-errors-spki-list=' + spki, `--host-resolver-rules=MAP ${HOST}:443 127.0.0.1:${P.tls}, MAP * ~NOTFOUND, EXCLUDE 127.0.0.1`, 'about:blank'], { stdio: 'ignore', windowsHide: true });
  nav.fim = new Promise((ok) => nav.on('close', ok));
  const v = await ate(() => fetch('http://127.0.0.1:' + pn + '/json/version').then((r) => r.json(), () => null), 30000);
  ws = new WebSocket(v.webSocketDebuggerUrl); await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no; });
  ws.onmessage = (m) => { const o = JSON.parse(m.data), e = pend.get(o.id); if (e) { pend.delete(o.id); if (o.error) e.no(new Error(o.error.message)); else e.ok(o.result); } };
  ws.onclose = () => { for (const e of pend.values()) e.no(new Error('navegador fechou')); pend.clear(); };
}
async function aba(url, ctx = true) {
  const t = {}; if (ctx) t.ctx = (await cmd('Target.createBrowserContext')).browserContextId;
  const { targetId } = await cmd('Target.createTarget', { url: 'about:blank', ...(t.ctx ? { browserContextId: t.ctx } : {}) });
  t.s = (await cmd('Target.attachToTarget', { targetId, flatten: true })).sessionId;
  t.cmd = (m, p) => cmd(m, p, t.s);
  t.js = async (x) => { const r = await t.cmd('Runtime.evaluate', { expression: '(async () => { ' + x + ' })()', awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value; };
  t.quando = (x, p) => ate(() => t.js('return !!(' + x + ')').catch(() => false), p).catch(async (e) => { throw new Error(e.message + ' ' + x + ' | ' + String(await t.js('return document.body.innerText').catch(() => '')).slice(0, 600)); });
  t.api = (m, r, c, h = {}) => t.js(`const r = await fetch(${JSON.stringify(r)}, { method: ${JSON.stringify(m)}, headers: ${JSON.stringify(m === 'POST' ? { 'Content-Type': 'application/json', 'X-MyLoot-Mobile': '1', ...h } : h)}${m === 'POST' ? ', body: ' + JSON.stringify(JSON.stringify(c || {})) : ''} }); const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch (_) {} return { s: r.status, t, j };`);
  t.abre = async (u) => { await t.cmd('Page.navigate', { url: u }); await t.quando(`location.href.startsWith(${JSON.stringify(u)}) && document.readyState === "complete"`, 20000); };
  await t.cmd('Page.enable'); await t.abre(url);
  return t;
}

before(async () => {
  if (skip) return;
  fs.mkdirSync(FALSO, { recursive: true }); fs.writeFileSync(path.join(FALSO, 'estado.json'), '{}');
  P.pc = await porta(); P.cel = await porta(); P.tls = await porta();
  const k = path.join(BASE, 'k.pem'), c = path.join(BASE, 'c.pem');
  const r = cp.spawnSync(SSL, ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', k, '-out', c, '-days', '2', '-subj', '/CN=' + HOST, '-addext', 'subjectAltName=DNS:' + HOST], { windowsHide: true, env: { ...process.env, MSYS_NO_PATHCONV: '1', MSYS2_ARG_CONV_EXCL: '*' } });
  assert.equal(r.status, 0, String(r.stderr));
  cert = fs.readFileSync(c); spki = crypto.createHash('sha256').update(crypto.createPublicKey(cert).export({ type: 'spki', format: 'der' })).digest('base64');
  await subir();
}, { timeout: 120000 });
after(async () => {
  vivos = false;
  if (ws && ws.readyState === 1) { cmd('Browser.close').catch(() => {}); await Promise.race([nav.fim, espera(6000)]); if (nav.exitCode === null) nav.kill(); }
  if (proxy) { proxy.closeAllConnections(); proxy.close(); }
  if (srv && srv.exitCode === null) await descer();
}, { timeout: 60000 });

const t = (nome, fn) => test(nome, { skip, timeout: 120000 }, fn);

t('desligado (padrão): nenhuma segunda porta, nenhuma pasta nova e nada muda no PC', async () => {
  assert.equal(fs.existsSync(MOB), false);
  for (const p of [4340, P.cel]) if (p !== 4340 || await livre(4340)) assert.equal(await livre(p), true);
  assert.equal((await pc('GET', '/api/db')).s, 200);
  const e = await cel('');
  assert.equal(e.ligado, false); assert.equal(e.noAr, false);
  assert.equal((await pc('GET', '/api/chat/bootstrap', undefined, { 'X-MyLoot-Chat': '1' })).s, 200);
  assert.equal(fs.existsSync(MOB), false, 'consultar não cria a pasta');
});

t('PC recusa tudo o que vem encaminhado, com o acesso desligado e ligado', async () => {
  for (let i = 0; i < 2; i++) {
    for (const h of [{ 'X-Forwarded-For': '100.64.0.9' }, { Forwarded: 'for=1.2.3.4' }, { 'X-Forwarded-Host': HOST }, { 'Tailscale-User-Login': CONTA }, { 'Tailscale-Funnel-Request': '?1' }, { Host: HOST }, { Host: 'maquina.teste.ts.net:' + P.pc }]) {
      for (const rota of ['/api/db', '/api/chat/bootstrap', '/api/video/jobs', '/api/celular', '/api/backup']) {
        const r = await pc('GET', rota, undefined, { 'X-MyLoot-Chat': '1', 'X-MyLoot-Celular': '1', ...h });
        assert.ok(r.s === 403 || r.s === 401, rota + ' ' + JSON.stringify(h) + ' deu ' + r.s);
      }
    }
    if (!i) { await cel('configurar', { conta: CONTA, origem: ORIGEM, porta: P.cel }); assert.equal((await cel('ligar', {})).noAr, true); await ligaProxy(fs.readFileSync(path.join(BASE, 'k.pem'))); }
  }
  assert.equal((await pc('GET', '/api/db')).s, 200, 'o PC como antes');
});

t('porta do celular: Host, identidade, Funnel e protocolo errados são recusados mesmo em 127.0.0.1', async () => {
  assert.equal((await direto('/')).s, 200);
  for (const h of [{ Host: '127.0.0.1:' + P.cel }, { Host: 'localhost' }, { Host: 'evil.ts.net' }, { Host: HOST + ':' + P.cel }, { Host: HOST + '.' }, { Host: undefined }, { 'Tailscale-User-Login': undefined }, { 'Tailscale-User-Login': 'outra@exemplo.test' }, { 'Tailscale-User-Login': CONTA + ', outra@exemplo.test' },
    { 'Tailscale-User-Login': [CONTA, CONTA] }, { 'Tailscale-Funnel-Request': '?1' }, { 'X-Forwarded-Proto': 'http' }, { 'X-Forwarded-Proto': undefined }, { Origin: 'https://evil.ts.net' }, { Origin: 'null' }]) {
    const r = await direto('/', h); assert.ok(r.s >= 400 && r.s < 500, JSON.stringify(h) + ' deu ' + r.s); assert.ok(!r.t.includes('id="shell"'));
  }
  const cru = (txt) => new Promise((ok) => { let o = ''; const s = net.connect(P.cel, '127.0.0.1', () => s.write(txt)); s.on('data', (c) => { o += c; }); s.on('error', () => ok(o)); s.on('close', () => ok(o)); setTimeout(() => s.destroy(), 1200); });
  const base = `Tailscale-User-Login: ${CONTA}\r\nX-Forwarded-Proto: https\r\n`;
  for (const x of [`GET / HTTP/1.1\r\nHost: ${HOST}\r\nHost: evil.ts.net\r\n${base}\r\n`, `GET http://${HOST}/ HTTP/1.1\r\nHost: ${HOST}\r\n${base}\r\n`, `GET / HTTP/1.1\r\nHost: ${HOST}\r\n${base}Upgrade: websocket\r\nConnection: Upgrade\r\n\r\n`, `CONNECT 127.0.0.1:${P.pc} HTTP/1.1\r\nHost: ${HOST}\r\n${base}\r\n`,
    `GET /api/mobile/session HTTP/1.1\r\nHost: ${HOST}\r\n${base}Expect: 100-continue\r\n\r\n`]) assert.ok(!/^HTTP\/1\.1 (200|100|101)/.test(await cru(x)), x.split('\r')[0]);
});

t('pelo proxy: a identidade escrita pelo cliente não vale; outra conta, conta ausente e Funnel ficam de fora', async () => {
  assert.equal((await fone('GET', '/')).s, 200);
  identidade.login = 'outra@exemplo.test'; assert.equal((await fone('GET', '/', { h: { 'Tailscale-User-Login': CONTA } })).s, 403);
  identidade.login = ''; assert.equal((await fone('GET', '/', { h: { 'Tailscale-User-Login': CONTA } })).s, 403);
  identidade.login = CONTA; identidade.funnel = true; assert.equal((await fone('GET', '/')).s, 403);
  delete identidade.funnel; assert.equal((await fone('GET', '/')).s, 200);
});

t('lista negativa: nenhuma rota do PC, arquivo ou variação de caminho responde no celular, com e sem sessão', async () => {
  const s = await parear('Lista');
  const R = ['/api/db', '/api/backup', '/api/backup/completo', '/api/backup/senha', '/api/exportar-md', '/api/chat/bootstrap', '/api/chat/sessions', '/api/chat/projects', '/api/chat/backup', '/api/chat/providers', '/api/celular', '/api/celular/itens', '/api/celular/ligar', '/api/video', '/api/video/jobs', '/api/shutdown', '/api/open', '/api/reveal', '/api/conexoes', '/api/conexao/v1', '/api/restore', '/api/atualizacao/aplicar', '/api/int/salvar', '/api/ai/key', '/api/fontes', '/api/mobile', '/api/mobile/', '/api/mobile/session/', '/api/mobile//session', '/api/mobile/Session', '/api/mobile/../db', '/api/mobile/%2e%2e/db', '/api/mobile/pair', '/api/mobile/pair/finish',
    '/index.html', '/core.js', '/acesso-celular.js', '/celular.js', '/video-preview', '/files/a.png', '/data/db.json', '/mobile/index.html', '/mobile/acesso.json', '/server.js', '/package.json', '/assets/', '/assets/../core.js', '/assets/%2e%2e/%2e%2e/core.js', '/assets/..%2fcore.js', '/assets/..\\core.js', '/%2e%2e/server.js', '//evil/', '/?x=1', '/sw.js?x=1', '/%00', '/api/mobile/chat/..%2f..', '/api/mobile/chat/' + crypto.randomUUID() + '/approvals', '/api/mobile/chat/' + crypto.randomUUID() + '/backup', '/api/mobile/session?x=1'];
  for (const rota of R) for (const o of [{}, s]) for (const m of ['GET', 'POST']) {
    if (m === 'POST' && /\/pair(\/finish)?$/.test(rota)) continue;
    const r = await fone(m, rota, o).catch(() => ({ s: 499, t: '' }));
    assert.ok(r.s >= 400 && r.s < 500, m + ' ' + rota + ' deu ' + r.s); assert.ok(!/"items"|codex|bootstrap/.test(r.t));
    assert.notEqual(r.s, 429, 'o limite de pedidos esconderia a resposta de verdade');
  }
  for (const m of ['PUT', 'DELETE', 'PATCH', 'OPTIONS', 'TRACE', 'HEAD', 'PROPFIND']) for (const rota of ['/', '/api/mobile/session']) { const r = await direto(rota, {}, m).catch(() => ({ s: 499, h: {} })); assert.ok(r.s >= 400, m + ' ' + rota + ' ' + r.s); assert.equal(r.h['access-control-allow-origin'], undefined); }
  for (const rota of ['session', 'chat', 'video', 'chat/' + crypto.randomUUID(), 'video/vj-' + '0'.repeat(24)]) assert.equal((await fone('GET', '/api/mobile/' + rota)).s, 401);
  for (const rota of ['/', '/manifest.webmanifest', '/sw.js', '/assets/icon-192.png']) { const r = await fone('GET', rota); assert.equal(r.s, 200, rota); assert.equal(r.h['x-content-type-options'], 'nosniff'); assert.equal(r.h['cache-control'], 'no-store'); assert.match(r.h['content-security-policy'], /default-src 'none'.*frame-ancestors 'none'/); }
  assert.equal((await fone('POST', '/api/mobile/logout', s)).s, 200);
});

t('dois navegadores, mesma conta: cookie seguro, Origin, CSRF e SSE pelo Chrome; a permissão é de cada aparelho', async () => {
  await abreNav();
  const A = await aba(ORIGEM + '/'), B = await aba(ORIGEM + '/');
  assert.equal(await A.js('return isSecureContext'), true);
  const entra = async (n, nome) => {
    const { codigo } = await cel('parear', {});
    assert.equal((await n.api('POST', '/api/mobile/pair', { codigo, apelido: nome })).s, 202);
    assert.equal((await n.api('POST', '/api/mobile/pair/finish')).s, 202, 'espera a confirmação');
    await cel('confirmar', { id: (await cel('')).solicitacao.id });
    assert.equal((await (n === A ? B : A).api('POST', '/api/mobile/pair/finish')).s, 410, 'o outro navegador não conclui');
    assert.equal((await n.api('POST', '/api/mobile/pair/finish')).s, 200);
    n.id = (await cel('')).aparelhos.at(-1).id;
  };
  await entra(A, 'Navegador A'); assert.equal((await B.api('GET', '/api/mobile/session')).s, 401); await entra(B, 'Navegador B');
  const ck = (await A.cmd('Network.getCookies', { urls: [ORIGEM + '/'] })).cookies;
  assert.deepEqual(ck.map((c) => [c.name, c.secure, c.httpOnly, c.sameSite, c.path, c.domain]), [['__Host-myloot-mobile', true, true, 'Strict', '/', HOST]]);
  assert.equal(await A.js('return document.cookie'), '');
  // conversa de verdade, com o Claude de mentira
  const pasta = path.join(BASE, 'pasta-da-conversa'); fs.mkdirSync(pasta);
  const pf = (await chat('GET', '/providers')).providers[0].profiles[0], pj = await chat('POST', '/projects', { cwd: pasta, trusted: true });
  const ss = await chat('POST', '/sessions', { projectId: pj.id, participants: [{ profileId: pf.id }] });
  P.sessao = ss.id; P.participante = ss.participants[0].id;
  const envia = (text) => chat('POST', '/sessions/' + ss.id + '/messages', { clientMessageId: crypto.randomUUID(), text, participantIds: [P.participante] });
  assert.equal((await A.api('GET', '/api/mobile/chat/' + ss.id)).s, 404);
  await cel('permissao', { aparelho: A.id, tipo: 'chat', id: ss.id, nivel: 'ver' });
  assert.equal((await B.api('GET', '/api/mobile/chat/' + ss.id)).s, 404);
  await A.js(`window.ev = []; window.es = new EventSource('/api/mobile/chat/${ss.id}/events?after=0'); es.addEventListener('chat', (e) => ev.push(JSON.parse(e.data)));`);
  await envia('Mensagem do computador');
  await A.quando(`ev.some((e) => e.tipo === 'message.user' && e.dados.texto === 'Mensagem do computador') && ev.some((e) => e.tipo === 'run.state' && e.dados.estado === 'completed')`, 20000);
  const tudo = await A.js('return JSON.stringify(ev)') + (await A.api('GET', '/api/mobile/chat/' + ss.id)).t + (await A.api('GET', '/api/mobile/chat/' + ss.id + '/history')).t;
  for (const x of ['pasta-da-conversa', pf.id, 'nativeSessionId', 'cwd']) assert.ok(!tudo.includes(x), 'vazou ' + x);
  // CSRF: sem o código, com o código de outro aparelho e a partir de outra origem
  const csA = (await A.api('GET', '/api/mobile/session')).j.csrf, csB = (await B.api('GET', '/api/mobile/session')).j.csrf;
  assert.equal((await A.api('POST', '/api/mobile/logout')).s, 403); assert.equal((await A.api('POST', '/api/mobile/logout', {}, { 'X-MyLoot-CSRF': csB })).s, 403);
  const C = await aba(PC() + '/api/janela', false);
  assert.equal(await C.js(`try { await fetch('${ORIGEM}/api/mobile/session', { credentials: 'include' }); return 'leu'; } catch (e) { return 'barrado'; }`), 'barrado');
  assert.equal(await C.js(`try { await fetch('${ORIGEM}/api/mobile/logout', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json', 'X-MyLoot-Mobile': '1' }, body: '{}' }); return 'leu'; } catch (e) { return 'barrado'; }`), 'barrado');
  assert.equal((await A.api('GET', '/api/mobile/session')).s, 200);
  // a página local também não é alcançada pelo endereço do celular
  assert.equal((await A.api('GET', '/api/db')).s, 404);
  assert.notEqual(await A.js(`try { const r = await fetch('${PC()}/api/db'); return r.status; } catch (e) { return 'barrado'; }`), 200);
  // revogação durante o SSE: o fluxo cai, o seguinte é recusado e nada novo chega
  await cel('revogar', { aparelho: A.id });
  await A.quando('es.readyState === 2', 15000);
  const n = await A.js('return ev.length'); await envia('Depois da revogação');
  await B.api('GET', '/api/mobile/session'); await espera(800);
  assert.equal(await A.js('return ev.length'), n);
  assert.equal((await A.api('GET', '/api/mobile/session')).s, 401); assert.equal((await B.api('GET', '/api/mobile/session')).s, 200);
  assert.equal((await B.api('POST', '/api/mobile/logout', {}, { 'X-MyLoot-CSRF': csB })).s, 200);
  assert.deepEqual((await B.cmd('Network.getCookies', { urls: [ORIGEM + '/'] })).cookies, [], 'sair tira o cookie');
  assert.equal(csA === csB, false);
});

t('backup portátil (banco, completo, Markdown, com senha e conversas) não leva credenciais nem permissões', async () => {
  const s = await parear('APELIDO-MARCADO'); await cel('permissao', { aparelho: s.id, tipo: 'chat', id: P.sessao, nivel: 'pedir' });
  P.s = s;
  const disco = JSON.parse(fs.readFileSync(path.join(MOB, 'acesso.json'), 'utf8')), ap = disco.aparelhos.find((x) => x.id === s.id);
  const marcas = [s.cookie.split('=')[1], ap.hash, ap.id, 'APELIDO-MARCADO', CONTA, HOST, 'acesso.json', 'auditoria.jsonl', 'mobile/'];
  const L = { banco: await pc('GET', '/api/backup'), completo: await pc('GET', '/api/backup/completo'), md: await pc('GET', '/api/exportar-md'), conversas: await ate(async () => { const r = await pc('GET', '/api/chat/backup', undefined, { 'X-MyLoot-Chat': '1', 'X-MyLoot-Chat-Token': chTok }); return r.s !== 409 && r; }), estado: await pc('GET', '/api/db') };
  for (const [k, r] of Object.entries(L)) {
    assert.equal(r.s, 200, k + ' ' + r.t.slice(0, 200)); assert.ok(r.b.length > 50);
    const t = textoDe(r.b); for (const m of marcas) assert.ok(!t.includes(m), k + ' levou ' + m);
  }
  const cif = await pc('POST', '/api/backup/senha', { senha: 'segredo-de-teste' }); assert.equal(cif.s, 200);
  const aberto = require(path.join(RAIZ, 'exportar')).decifrar(cif.j, 'segredo-de-teste'); for (const m of marcas) assert.ok(!aberto.includes(m));
  for (const f of fs.readdirSync(path.join(DADOS, 'backups'))) { const t = fs.readFileSync(path.join(DADOS, 'backups', f), 'latin1'); for (const m of marcas.slice(0, 4)) assert.ok(!t.includes(m)); }
  assert.ok(!srv.txt.includes(marcas[0]), 'o registro do servidor não tem a credencial');
});
// conteúdo de um ZIP (ou o próprio texto), já descompactado
function textoDe(b) {
  if (b.readUInt32LE(0) !== 0x04034b50) return b.toString('utf8');
  let fim = b.lastIndexOf(Buffer.from([0x50, 0x4b, 5, 6])), n = b.readUInt16LE(fim + 10), p = b.readUInt32LE(fim + 16), t = '';
  assert.ok(n > 0);
  while (n--) {
    const met = b.readUInt16LE(p + 10), tam = b.readUInt32LE(p + 20), ln = b.readUInt16LE(p + 28), le = b.readUInt16LE(p + 30), lc = b.readUInt16LE(p + 32), of = b.readUInt32LE(p + 42);
    t += b.toString('utf8', p + 46, p + 46 + ln) + '\n';
    const ini = of + 30 + b.readUInt16LE(of + 26) + b.readUInt16LE(of + 28), d = b.subarray(ini, ini + tam);
    t += (met === 8 ? require('zlib').inflateRawSync(d) : d).toString('utf8') + '\n'; p += 46 + ln + le + lc;
  }
  return t;
}

t('reinício do MyLoot: volta ligado com as mesmas permissões; a porta do celular fecha junto; a verificação da atualização não liga nada', async () => {
  const s = P.s;
  assert.equal(await descer(), true, 'encerra sozinho, mesmo com o acesso ligado');
  assert.equal(await livre(P.cel), true);
  // a verificação que a atualização faz (programa novo, por um instante) não abre a porta nem toca no estado do celular
  const app = leve.app(RAIZ), antes = fs.readFileSync(path.join(MOB, 'acesso.json'), 'utf8');
  const v = cp.spawn(process.execPath, [path.join(app, 'server.js'), '--verificar-atualizacao', String(await porta())], { cwd: app, windowsHide: true, stdio: 'ignore', env: { ...process.env, MYLOOT_DATA: DADOS, MYLOOT_SEM_AVISO: '1', MYLOOT_CODEX_PROFILES_DIR: path.join(BASE, 'codex') } });
  v.fim = new Promise((ok) => v.on('close', ok)); let abriu = false;
  while (v.exitCode === null) { if (!(await livre(P.cel))) abriu = true; await espera(15); }
  assert.equal(await v.fim, 0); assert.equal(abriu, false); assert.equal(fs.readFileSync(path.join(MOB, 'acesso.json'), 'utf8'), antes);
  await subir();
  await ate(async () => (await cel('')).noAr);
  const j = (await fone('GET', '/api/mobile/session', s)).j; assert.equal(j.itens.chat[P.sessao], 'pedir');
  assert.equal((await fone('GET', '/api/mobile/chat/' + P.sessao, s)).s, 200);
  await cel('desligar', {});
  assert.equal(await livre(P.cel), true);
  assert.equal((await fone('GET', '/')).s, 502);
  assert.equal((await pc('GET', '/api/db')).s, 200);
});

t('tela de Configurações: Voxel e Moderno, claro e escuro, 360 e 1440 px, toque de 44 px e sem rolagem lateral', async () => {
  const N = await aba(PC() + '/', true); await N.quando('window.M && M.db && M.db.settings', 30000); await espera(1200);
  await N.js(`M.db.settings.aiSetupDone = true; M.db.settings.tourOff = true; M.checarAtualizacao = async () => {}; M.iaSetup = () => {}; document.querySelector('.pet-ola-pular')?.click(); document.querySelector('.tour-pular')?.click(); M.showNews = () => {};`); await espera(3000);
  await N.js('if (M.closeModal) M.closeModal();'); await espera(500);
  const fases = {};
  for (const [w, h, mob] of [[360, 780, true], [1440, 900, false]]) for (const visual of ['voxel', 'modern']) for (const tema of ['light', 'dark']) {
    await N.cmd('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: mob });
    await N.js(`Object.assign(M.db.settings, { visualStyle: '${visual}', theme: '${tema}', themeAuto: false }); M.applySettings(); M.ui.cfgSec = 'Acesso pelo celular'; M.go('cfg'); document.querySelector('.pet-ola-pular')?.click(); document.querySelector('.tour-pular')?.click();`);
    await N.quando('document.querySelector("#celBox .cfg-row")');
    await N.js(`const b = [...document.querySelectorAll('#cfgMenu [data-s]')].find((x) => /celular/.test(x.textContent)); if (b) b.click();`);
    const tela = async (fase) => {
      await N.js(`document.querySelector('#celSec').scrollIntoView({ block: 'start' });`); await espera(250);
      const r = await N.js(`const box = document.querySelector('#celBox'), vis = (e) => e.getClientRects().length; return { vis: !!vis(box), lado: document.documentElement.scrollWidth - innerWidth,
        fora: [...box.querySelectorAll('*')].filter((e) => vis(e) && !e.closest('svg') && (e.getBoundingClientRect().right > innerWidth + 1 || e.getBoundingClientRect().left < -1)).map((e) => e.className || e.tagName),
        baixos: [...box.querySelectorAll('button,select,input,summary')].filter((e) => vis(e) && e.getBoundingClientRect().height < 43.5).map((e) => (e.id || e.textContent).trim().slice(0, 20) + ' ' + e.getBoundingClientRect().height) };`);
      const nome = [fase, visual, tema, w].join('-');
      assert.deepEqual(r, { vis: true, lado: Math.min(0, r.lado), fora: [], baixos: [] }, nome);
      if (PRINTS) { fs.mkdirSync(PRINTS, { recursive: true }); const { data } = await N.cmd('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(PRINTS, nome + '.png'), Buffer.from(data, 'base64')); }
      fases[nome] = 1;
    };
    const clica = async (c) => { await N.quando(`document.querySelector('#celBox [data-c="${c}"]:not([disabled])')`); await N.js(`document.querySelector('#celBox [data-c="${c}"]').click()`); };
    await tela('desligado'); await N.js('document.querySelector(".cel-cfg").open = true'); await tela('config'); await N.js('document.querySelector(".cel-cfg").open = false'); await clica('ligar'); await clica('parear'); await N.quando('document.querySelector(".cel-num") && document.querySelector(".cel-qr svg")');
    const cod = await N.js('return document.querySelector(".cel-num").textContent.replace(/\\s/g, "")'); await tela('codigo');
    assert.ok(!(await N.js('return document.querySelector(".cel-qr").innerHTML')).includes(cod));
    const p = await fone('POST', '/api/mobile/pair', { corpo: { codigo: cod, apelido: 'Celular da sala' } }); assert.equal(p.s, 202, p.t);
    await N.quando('document.querySelector("#celBox [data-c=confirmar]")', 6000); await tela('confirmar'); await clica('confirmar'); await N.quando('/Confirmado/.test(document.querySelector("#celBox").innerText)');
    const f = await fone('POST', '/api/mobile/pair/finish', { cookie: bisc(p, '__Host-myloot-pair') }); assert.equal(f.s, 200);
    await clica('itens'); await N.quando('document.querySelector("#celBox [data-perm]")');
    await N.js(`const s = document.querySelector('#celBox [data-perm]'); s.value = 'ver'; s.dispatchEvent(new Event('change', { bubbles: true }));`);
    await ate(async () => Object.keys((await cel('')).aparelhos[0].itens.chat).length === 1); await N.quando('/1 item liberado/.test(document.querySelector("#celBox").innerText)'); await tela('aparelho');
    await clica('desligar'); await N.quando('[...document.querySelectorAll("button")].some((b) => b.textContent.trim() === "Desligar" && !b.closest("#celBox") && b.offsetParent)');
    await N.js('[...document.querySelectorAll("button")].find((b) => b.textContent.trim() === "Desligar" && !b.closest("#celBox") && b.offsetParent).click()');
    await ate(async () => !(await cel('')).ligado); await N.quando('document.querySelector("#celBox [data-c=ligar]")');
  }
  assert.equal(Object.keys(fases).length, 40);
});
