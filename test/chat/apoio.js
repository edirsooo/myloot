// Apoio dos testes do chat: servidor de mentira, cliente HTTP e limpeza. Nada aqui chama um modelo de verdade.
'use strict';
const { afterEach, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http'), net = require('net'), crypto = require('crypto');
const createChat = require('../../chat'), createStore = require('../../chat/store'), proc = require('../../chat/process');
const BASE = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'myloot-chat-teste-')));
const uuid = () => crypto.randomUUID(), espera = (n) => new Promise((ok) => setTimeout(ok, n));
const abertos = new Set(), leitores = new Set(), desfazer = [];
let n = 0;
const PASTA = path.join(BASE, 'Minha pasta & ção 日本'); fs.mkdirSync(PASTA);
async function ate(fn, prazo = 30000) { const f = Date.now() + prazo; for (;;) { const r = await fn(); if (r) return r; if (Date.now() > f) throw new Error('prazo: ' + fn); await espera(25); } }
function estado(a, o) { fs.writeFileSync(path.join(a.falso, 'estado.json'), JSON.stringify(o)); }
const log = (a) => { try { return fs.readFileSync(path.join(a.falso, 'log.ndjson'), 'utf8').trim().split('\n').map(JSON.parse); } catch (_) { return []; } };
async function subir(opts = {}) {
  const raiz = opts.raiz || path.join(BASE, 'a' + ++n), falso = path.join(raiz, 'falso'), dir = path.join(raiz, 'chat');
  fs.mkdirSync(falso, { recursive: true });
  const logs = [];
  const candidatos = (nome) => {
    if (nome === 'claude') return opts.candidatos ? opts.candidatos(nome) : [{ file: process.execPath, pre: [path.join(__dirname, 'claude-falso.js'), '--falso=' + falso] }];
    return opts.rpc ? [{ file: process.execPath, pre: [path.join(__dirname, 'rpc-falso.js'), nome, falso],
      ...(opts.rpcInstallationKey ? { installationKey: opts.rpcInstallationKey + ':' + nome } : {}) }] : [];
  };
  const chat = createChat({ videoEdicao: opts.videoEdicao, storeDir: dir, codexProfilesDir: path.join(BASE, 'codex-perfis'), logger: (m) => logs.push(m), versao: 'teste', prazos: Object.assign({ graca: 700, saida: 4000 }, opts.prazos), limites: opts.limites, providers: opts.providers, discovery: { pathCompleto: () => process.env.PATH || process.env.Path, candidatos, contas: opts.contas } });
  const srv = http.createServer((q, r) => chat.handle(q, r, new URL(q.url, 'http://x')));
  // só portas 6800-6899; outro teste pode estar com a porta, então tenta a próxima
  for (let p = 6800, k = process.pid % 100; ; p++) {
    if (p > 6899) throw new Error('sem porta livre entre 6800 e 6899');
    if (await new Promise((ok) => { const nao = () => ok(false); srv.once('error', nao); srv.listen(6800 + (p - 6800 + k) % 100, '127.0.0.1', () => { srv.off('error', nao); ok(true); }); })) break;
  }
  const a = { fica: !!opts.fica, raiz, falso, dir, chat, srv, logs, porta: srv.address().port, token: null };
  a.origem = 'http://127.0.0.1:' + a.porta;
  a.cru = (metodo, rota, { headers = {}, corpo } = {}) => new Promise((ok, no) => {
    const q = http.request({ host: '127.0.0.1', port: a.porta, method: metodo, path: '/api/chat' + rota, headers: corpo === undefined ? headers : Object.assign({ 'Content-Length': Buffer.byteLength(corpo) }, headers), agent: false }, (r) => { const L = []; r.on('data', (c) => L.push(c)); r.on('end', () => { const t = Buffer.concat(L).toString('utf8'); let j = null; try { j = JSON.parse(t); } catch (_) {} ok({ s: r.statusCode, h: r.headers, j, t }); }); r.on('error', no); });
    q.on('error', no); if (corpo !== undefined) q.write(corpo); q.end();
  });
  a.cab = () => Object.assign({ 'X-MyLoot-Chat': '1', Origin: a.origem, 'Content-Type': 'application/json' }, a.token ? { 'X-MyLoot-Chat-Token': a.token } : {});
  a.api = (m, r, o) => a.cru(m, r, { headers: a.cab(), corpo: m === 'GET' ? undefined : JSON.stringify(o || {}) });
  a.boot = async () => { const b = await a.cru('GET', '/bootstrap', { headers: { 'X-MyLoot-Chat': '1' } }); a.token = b.j && b.j.token; return b; };
  // fechar pode ser chamado de novo: o que o teste deixou aberto (porque falhou no meio) é fechado no fim dele
  a.fechar = async (prazo = 3000) => { if (!abertos.delete(a)) return a.fim; return (a.fim = (async () => { try { return await chat.close(prazo); } finally { srv.closeAllConnections(); await new Promise((ok) => srv.close(ok)); } })()); };
  abertos.add(a);
  if (!opts.semBoot) await a.boot();
  return a;
}
async function conversa(a, cwd = PASTA, part = {}) {
  const pf = (await a.api('GET', '/providers')).j.providers[0].profiles[0];
  const pj = (await a.api('POST', '/projects', { cwd, trusted: true })).j;
  const s = (await a.api('POST', '/sessions', { projectId: pj.id, participants: [Object.assign({ profileId: pf.id }, part)] }));
  assert.equal(s.s, 201, s.t);
  return { s: s.j, pf, pj };
}
const enviar = (a, s, text, id = uuid()) => a.api('POST', '/sessions/' + s.id + '/messages', { clientMessageId: id, text, participantIds: [s.participants[0].id] });
const hist = async (a, s) => (await a.api('GET', '/sessions/' + s.id + '/history?after=0&limit=100')).j.items;
const fimDe = (a, s, run) => ate(async () => (await hist(a, s)).find((e) => e.type === 'run.state' && (!run || e.runId === run) && ['completed', 'failed', 'cancelled', 'interrupted'].includes(e.data.status)));
const aprov = (a, s) => ate(async () => (await hist(a, s)).find((e) => e.type === 'approval.requested'));
function ouvir(a, s, desde = 0) {
  const o = { ev: [], bruto: '' };
  o.q = http.request({ host: '127.0.0.1', port: a.porta, path: '/api/chat/sessions/' + s.id + '/events?after=' + desde, headers: a.cab(), agent: false }, (r) => {
    o.s = r.statusCode; o.h = r.headers; r.setEncoding('utf8'); let b = '';
    r.on('data', (c) => { b += c; o.bruto += c; let i; while ((i = b.indexOf('\n\n')) >= 0) { const q = b.slice(0, i); b = b.slice(i + 2); const d = q.match(/^data: (.*)$/m); if (d && /^event: chat/m.test(q)) o.ev.push(JSON.parse(d[1])); } });
    r.on('close', () => { o.fim = true; }); r.on('error', () => {});
  });
  o.q.on('error', () => {}); o.q.end(); o.parar = () => o.q.destroy(); leitores.add(o);
  return o;
}
const vivo = (pid) => { try { process.kill(pid, 0); return true; } catch (_) { return false; } };
// o teste sempre encerra o que abriu, mesmo quando falha: leitores, remendos no fs, servidores e os programas falsos deles
const aoFim = (fn) => desfazer.push(fn);
async function limpar(tudo) {
  for (const f of desfazer.splice(0).reverse()) { try { await f(); } catch (_) {} }
  for (const o of leitores) o.parar();
  leitores.clear();
  for (const a of [...abertos]) if (tudo || !a.fica) await a.fechar().catch(() => {});
}
afterEach(() => limpar(false));
after(() => limpar(true));
// a mesma mensagem para as três IAs, cada uma na sua pasta, para rodarem ao mesmo tempo
async function tres(a, texto) {
  const L = [];
  for (const ia of ['claude', 'codex', 'antigravity']) {
    const cwd = path.join(BASE, 'p-' + ia + '-' + path.basename(a.raiz)); fs.mkdirSync(cwd, { recursive: true });
    const pf = (await a.api('GET', '/providers')).j.providers.find((p) => p.id === ia).profiles[0], pj = (await a.api('POST', '/projects', { cwd, trusted: true })).j;
    const s = (await a.api('POST', '/sessions', { projectId: pj.id, participants: [{ profileId: pf.id }] })).j, r = await enviar(a, s, texto);
    assert.equal(r.s, 202, r.t);
    L.push({ ia, s, run: r.j.runs[0].id });
  }
  return L;
}
const linhas = (f) => { try { return fs.readFileSync(f, 'utf8').trim().split('\n').map(JSON.parse); } catch (_) { return []; } };
// tudo o que os programas falsos anotaram: quem abriu e o que ficou solto
const registro = (a) => [...linhas(path.join(a.falso, 'log.ndjson')), ...linhas(path.join(a.falso, 'rpc-log.ndjson'))];
const soltos = (a) => registro(a).filter((x) => (x.ev || x.event) === 'neto').map((x) => x.pid);
const todos = (a) => [...new Set(registro(a).map((x) => x.pid).filter(Boolean))];
// esvazia no fim o que ficar grande na pasta da rodada (AGENTS.md)
const LEVE = [process.env.MYLOOT_TESTE_LEVE, path.join(__dirname, '../../_ferramentas/teste_leve.js')].find((f) => f && fs.existsSync(f));
const leve = LEVE ? require(LEVE) : null;
if (leve) leve.preparar(__dirname, BASE);

module.exports = { BASE, PASTA, uuid, espera, ate, estado, log, subir, conversa, enviar, hist, fimDe, aprov, ouvir, vivo, aoFim, tres, soltos, todos, leve };
