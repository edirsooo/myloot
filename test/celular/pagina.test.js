// A página do histórico no celular lê só o trecho de que precisa e, juntando as páginas, nada falta nem repete. Conversa inventada, sem servidor.
// MYLOOT_TESTE_APP=<pasta> roda contra outra cópia do app (para ver a falha antes da correção).
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), os = require('os'), path = require('path'), crypto = require('crypto');
const RAIZ = path.resolve(process.env.MYLOOT_TESTE_APP || path.join(__dirname, '../..'));
const createChat = require(path.join(RAIZ, 'chat')), createMobileChat = require(path.join(RAIZ, 'mobile/chat')), { compactar } = require(path.join(RAIZ, 'chat/backup'));
const BASE = fs.mkdtempSync(path.join(os.tmpdir(), 'myloot-celular-pagina-'));
const LEVE = [process.env.MYLOOT_TESTE_LEVE, path.join(__dirname, '../../_ferramentas/teste_leve.js')].find((f) => f && fs.existsSync(f));
if (LEVE) require(LEVE).preparar(__dirname, BASE);
const uuid = () => crypto.randomUUID(), CTX = { aparelho: { id: 'ap-0000000000000000' } };
let lidos = 0, n = 0;
const readSync = fs.readSync, readFileSync = fs.readFileSync;
fs.readSync = (...a) => { const r = readSync(...a); lidos += r; return r; };
fs.readFileSync = (f, ...x) => { const r = readFileSync(f, ...x); if (/events\.ndjson$/.test(String(f))) lidos += r.length; return r; };

// turnos: { deltas, tam, final, fim, ferramentas }
async function criar(turnos, o = {}) {
  const raiz = path.join(BASE, 'c' + ++n), id = uuid(), part = uuid(), dir = path.join(raiz, 'chat', 'v1');
  let seq = 0; const events = [], bytes = o.bagunca || '';
  const ev = (type, data, run) => events.push({ v: 1, seq: ++seq, ts: '2026-11-29T00:00:00.000Z', sessionId: id, ...(run ? { runId: run, participantId: part } : {}), type, data });
  const runs = [];
  for (const t of turnos) {
    const run = uuid(), msg = uuid(); runs.push(run);
    ev('message.user', { messageId: uuid(), clientMessageId: uuid(), text: 'pergunta', participantIds: [part], runs: [{ id: run, participantId: part }] });
    ev('run.state', { status: 'running' }, run);
    for (let i = 0; i < (t.deltas || 0); i++) ev('message.delta', { messageId: msg, delta: 'x'.repeat(t.tam || 40) }, run);
    if (t.final !== false) ev('message.final', { messageId: msg, text: 'resposta çé ' + 'y'.repeat(t.texto || 100) }, run);
    if (t.fim !== false) ev('run.state', { status: 'completed' }, run);
  }
  const chat = createChat({ storeDir: path.join(raiz, 'chat'), codexProfilesDir: path.join(raiz, 'codex'), logger() {}, versao: 'teste', providers: [] });
  chat.interno.abrir();
  const conv = fs.readdirSync(dir).map((x) => path.join(dir, x)).find((x) => /conv|sess/i.test(path.basename(x)) && fs.statSync(x).isDirectory());
  const pasta = path.join(conv, id); fs.mkdirSync(pasta);
  fs.writeFileSync(path.join(pasta, 'events.ndjson'), events.map((e) => (o.ordem ? JSON.stringify({ type: e.type, data: e.data, ...e }) : JSON.stringify(e)) + '\n' + bytes).join('') + (o.cauda || ''));
  await chat.close();
  const m = { id, projectId: uuid(), cwd: raiz, title: 'Grande', state: 'active', createdAt: '2026-11-29T00:00:00.000Z', updatedAt: '2026-11-29T00:00:00.000Z', revision: 1, participants: [{ id: part, label: 'IA', provider: 'claude', profileId: uuid() }], pendingRuns: [] };
  fs.writeFileSync(path.join(pasta, 'meta.json'), JSON.stringify(m));
  return { raiz, id, runs, events, arq: path.join(pasta, 'events.ndjson') };
}
async function abrir(c, f) {
  const chat = createChat({ storeDir: path.join(c.raiz, 'chat'), codexProfilesDir: path.join(c.raiz, 'codex'), logger() {}, versao: 'teste', providers: [] });
  chat.interno.abrir(); assert.ok(chat.interno.meta(c.id), 'a conversa de teste abriu');
  const v = createMobileChat({ chat: chat.interno, pedidos: { doAparelho: () => [], ehMeu: () => false, ouvir: () => () => {} }, falha: (s, k, m) => { throw Object.assign(new Error(m), { status: s, code: k }); } });
  const pag = (q) => v.historico(c.id, new URLSearchParams(q), CTX, 'ver');
  try { return await f({ chat, v, pag }); } finally { await chat.close(); }
}
function juntar(pag, tras, limit, teto = 20000) {
  const L = []; let cur = tras ? '999999999999' : '0', vezes = 0;
  for (;;) { const p = pag({ [tras ? 'before' : 'after']: cur, limit: String(limit) }); assert.ok(p.itens.length <= limit); if (tras) L.unshift(...p.itens); else L.push(...p.itens); if (p.proximo === null) return L; assert.notEqual(p.proximo, cur, 'o cursor anda'); cur = p.proximo; assert.ok(++vezes < teto); }
}
const esperado = (c) => compactar(c.events).map((e) => e.seq);
const MISTO = [{ deltas: 30 }, { deltas: 0 }, { deltas: 500, tam: 900 }, { deltas: 7, final: false }, { texto: 90000 }, ...Array.from({ length: 60 }, (_, i) => ({ deltas: i * 3, tam: 200 })), { deltas: 5, final: false, fim: false }];

test('6. página curta de conversa grande lê um pedaço, nos dois sentidos e no meio', async () => {
  const c = await criar(Array.from({ length: 900 }, () => ({ deltas: 4, tam: 4000 }))), tam = fs.statSync(c.arq).size; // ~15 MB
  assert.ok(tam > 14e6);
  await abrir(c, async ({ v, pag, chat }) => {
    const mede = (f) => { lidos = 0; const r = f(); return { r, lidos }; };
    for (const q of [{ before: '999999999', limit: '5' }, { after: '0', limit: '5' }, { before: String(c.events.length >> 1), limit: '5' }, { after: String(c.events.length >> 1), limit: '5' }]) {
      const x = mede(() => pag(q)); assert.equal(x.r.itens.length, 5); assert.ok(x.lidos < 3e6, JSON.stringify(q) + ' leu ' + x.lidos);
    }
    const d = mede(() => v.detalhe(c.id, CTX, 'ver')); assert.equal(d.r.ultimoEvento, c.events.length); assert.ok(d.lidos < 3e6, 'detalhe leu ' + d.lidos);
    const r = mede(() => chat.interno.respostas(c.id, [c.runs.at(-1)])); assert.equal(r.r[0].status, 'completed'); assert.ok(r.lidos < 3e6, 'respostas leu ' + r.lidos);
  });
});
test('6. eventos ao vivo retomam pelo cursor sem carregar a conversa', async () => {
  const c = await criar(Array.from({ length: 900 }, () => ({ deltas: 4, tam: 4000 })));
  await abrir(c, async ({ v }) => {
    const ev = [], fluxo = { aberto: () => true, cheio: () => false, enviar: (t, p) => { ev.push(p); return true; }, fechar() {}, abrir() {} };
    lidos = 0; v.eventos(c.id, new URLSearchParams({ after: String(c.events.length - 3) }), { headers: {} }, fluxo, CTX, 'ver');
    assert.deepEqual(ev.filter((e) => e.seq).map((e) => e.seq), c.events.slice(-3).map((e) => e.seq)); assert.ok(lidos < 3e6, 'leu ' + lidos);
    assert.throws(() => v.eventos(c.id, new URLSearchParams({ after: '1' }), { headers: {} }, fluxo, CTX, 'ver'), (e) => e.code === 'cursor_invalid');
  });
});
for (const [nome, o] of [['arquivo comum', {}], ['campos em outra ordem (conversa importada)', { ordem: true }], ['linhas estragadas no meio', { bagunca: '{lixo\n\n' }], ['última linha cortada', { cauda: '{"v":1,"seq":99999999,"ty' }]]) {
  test('6. juntando as páginas não falta nem repete nada: ' + nome, async () => {
    const c = await criar(MISTO, o), quer = esperado(c);
    await abrir(c, async ({ pag }) => { for (const limit of [1, 7, 50, 100]) for (const tras of [true, false]) assert.deepEqual(juntar(pag, tras, limit).map((x) => x.seq), quer, (tras ? 'para trás ' : 'para a frente ') + limit); });
  });
}
test('6. a conversa que já está na memória dá as mesmas páginas', async () => {
  const c = await criar(MISTO), quer = esperado(c);
  await abrir(c, async ({ pag, chat }) => { chat.interno.diario(c.id); for (const tras of [true, false]) assert.deepEqual(juntar(pag, tras, 20).map((x) => x.seq), quer); });
});
test('6. resposta com mais trechos do que um pedido pode ler: continua pelo cursor e mostra o texto final uma vez', async () => {
  const c = await criar([{ deltas: 2 }, { deltas: 9000, tam: 1200 }, { deltas: 2 }]), quer = esperado(c); // ~12 MB de trechos
  await abrir(c, async ({ pag }) => { for (const tras of [true, false]) { const L = juntar(pag, tras, 50); assert.deepEqual(L.map((x) => x.seq), quer); } lidos = 0; pag({ after: '0', limit: '50' }); assert.ok(lidos < 12e6, 'leu ' + lidos); });
});
test('7. resposta enorme interrompida sem texto final: nenhum trecho some, nos dois sentidos', async () => {
  const c = await criar([{ deltas: 2 }, { deltas: 5600, tam: 1200, final: false }, { deltas: 2 }]), quer = esperado(c);
  await abrir(c, async ({ pag }) => { for (const tras of [true, false]) assert.equal(juntar(pag, tras, 100).length, quer.length, tras ? 'para trás' : 'para a frente'); });
  const d = await criar([{ deltas: 5600, tam: 1200, final: false, fim: false }]);
  await abrir(d, async ({ pag }) => { assert.deepEqual(juntar(pag, true, 100).map((x) => x.seq), esperado(d)); });
});
