// Matriz dos anexos: duas referências só são o mesmo anexo com prova de conteúdo. Conteúdo diferente ou incerto mantém as duas.
// lugar (ficha, Lixeira, rascunho, versão salva, histórico, guia) × formato × Juntar/Restaurar × igual/editado/sem prova × onde o arquivo está.
// Dados inventados, pasta temporária, portas 8000-8079. MYLOOT_TESTE_APP=<pasta> roda contra outra cópia do app (para ver a falha antes).
'use strict';
const { test, after, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), http = require('node:http');
const { spawn } = require('node:child_process');

const ORIGEM = path.resolve(process.env.MYLOOT_TESTE_APP || path.join(__dirname, '..'));
const leve = require(process.env.MYLOOT_TESTE_LEVE || path.join(__dirname, '..', '_ferramentas', 'teste_leve.js'));
const RODADA = fs.mkdtempSync(path.join(os.tmpdir(), 'myloot-matriz-'));
leve.preparar(__dirname, RODADA);
process.env.USERPROFILE = process.env.HOME = path.join(RODADA, 'casa'); fs.mkdirSync(process.env.HOME); // a pasta do usuário de verdade não é consultada
const APP = leve.copiar(path.join(RODADA, 'app'), ORIGEM), EXP = require(path.join(APP, 'exportar.js'));
const PRIMEIRA = Number(process.env.MYLOOT_TESTE_PORTA) || 8000;
let num = 0, porta = 0; const abertos = [];
const fechaTudo = async () => { for (const s of abertos.splice(0)) await s.fim(); };
after(fechaTudo); afterEach(fechaTudo);

const json = (o) => Buffer.from(JSON.stringify(o)), clone = (o) => JSON.parse(JSON.stringify(o));
async function servidor(p) {
  for (;;) {
    const P = PRIMEIRA + (porta++ % 80); if (porta > 2000) throw new Error('portas');
    const f = spawn(process.execPath, [path.join(APP, 'server.js')], { env: { ...process.env, MYLOOT_DATA: p.DATA, MYLOOT_PORT: String(P), MYLOOT_SEM_AVISO: '1', MYLOOT_CODEX_PROFILES_DIR: path.join(RODADA, 'codex') }, stdio: 'ignore', windowsHide: true });
    let saiu = false; f.on('exit', () => { saiu = true; });
    const api = (m, rota, corpo, tipo = 'application/json') => new Promise((ok, no) => {
      const q = http.request({ host: '127.0.0.1', port: P, method: m, path: rota, agent: false, headers: { 'X-MyLoot': '1', Host: 'localhost:' + P, ...(corpo ? { 'Content-Type': tipo, 'Content-Length': corpo.length } : {}) } }, (r) => { const L = []; r.on('data', (c) => L.push(c)); r.on('end', () => { const b = Buffer.concat(L); let j = null; try { j = JSON.parse(b.toString('utf8')); } catch (_) {} ok({ s: r.statusCode, j, b }); }); });
      q.on('error', no); q.end(corpo);
    });
    for (let i = 0; i < 200 && !saiu; i++) { try { if ((await api('GET', '/api/db')).s === 200) break; } catch (_) {} await new Promise((ok) => setTimeout(ok, 30)); }
    if (saiu) continue;
    const s = { api, fim: async () => { if (saiu) return; await api('POST', '/api/shutdown', Buffer.from('{}')).catch(() => {}); for (let i = 0; i < 100 && !saiu; i++) await new Promise((ok) => setTimeout(ok, 30)); if (!saiu) f.kill(); } };
    abertos.push(s); return s;
  }
}
const certo = (r) => { assert.equal(r.s, 200, r.b.toString().slice(0, 300)); return r; };

// ---------- computadores ----------
let BASE = null; // um banco de verdade, sem os guias do pacote (os guias da matriz são os daqui)
async function base() {
  if (BASE) return clone(BASE);
  const p = pc('b0', false), s = await servidor(p), db = (await s.api('GET', '/api/db')).j; await s.fim();
  return clone(BASE = { ...db, items: [], trash: [] });
}
function pc(id, nuvem) {
  const dir = path.join(RODADA, 'p' + ++num), DATA = path.join(dir, 'data'), ANX = path.join(DATA, 'anexos'), NUV = path.join(dir, 'nuvem'), PASTA = path.join(NUV, 'MyLoot-sync', 'anexos');
  for (const d of [ANX, path.join(DATA, 'backups'), path.join(DATA, 'versoes'), PASTA]) fs.mkdirSync(d, { recursive: true });
  if (nuvem) fs.writeFileSync(path.join(DATA, 'nuvem.json'), JSON.stringify({ id, on: false, pasta: NUV, ultima: 1000 }));
  const p = { dir, DATA, ANX, PASTA, id };
  p.poe = (db) => fs.writeFileSync(path.join(DATA, 'db.json'), JSON.stringify(db));
  p.banco = () => JSON.parse(fs.readFileSync(path.join(DATA, 'db.json'), 'utf8'));
  p.arq = (n, t) => fs.writeFileSync(path.join(nuvem ? PASTA : ANX, n), t);
  p.hist = (i, L) => { const f = path.join(DATA, 'versoes', 'item-' + i + '.json'); if (L) fs.writeFileSync(f, JSON.stringify(L)); try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (_) { return []; } };
  // o que a ficha abre com esse nome (o daqui ou, sem ele, o da pasta antiga, que com a sincronização desligada é o que o resgate traria); null = pendente
  p.abre = (n) => {
    const le = (d) => { try { return fs.readFileSync(path.join(d, n), 'utf8'); } catch (_) { return null; } };
    const aqui = le(ANX); if (aqui != null || !nuvem) return aqui;
    let f = {}; try { f = JSON.parse(fs.readFileSync(path.join(DATA, 'nuvem-saiu.json'), 'utf8')); } catch (_) {}
    return (f.deOutro || []).includes(n) ? null : le(PASTA);
  };
  return p;
}
const anexo = (file, name, o) => ({ id: 'a-' + name, name, file, size: 10, ...o });
const item = (id, ...L) => ({ id, type: 'nota', title: 'Item ' + id, attachments: L });
// todas as referências a um anexo, em qualquer lugar (ficha, Lixeira, rascunho, versão salva, histórico), também nas versões que vieram
function refs(p, nome) {
  const L = new Set(), ve = (o) => {
    for (const a of (o && o.attachments) || []) if (a.name === nome) L.add(a.file);
    for (const c of ['rascunho', '_salvo']) if (o && typeof o[c] === 'string') ve(JSON.parse(o[c]));
  };
  const db = p.banco(); db.items.forEach(ve); db.trash.forEach((t) => ve(t.data));
  for (const f of fs.readdirSync(path.join(p.DATA, 'versoes'))) if (/\.json$/.test(f)) JSON.parse(fs.readFileSync(path.join(p.DATA, 'versoes', f), 'utf8')).forEach((v) => ve(v.dados));
  return [...L];
}
const retrato = (p) => { const d = p.banco(), h = {}; for (const f of fs.readdirSync(path.join(p.DATA, 'versoes'))) h[f] = fs.readFileSync(path.join(p.DATA, 'versoes', f), 'utf8'); return JSON.stringify([d.items, d.trash, h]); };

const LUGARES = ['ficha', 'lixeira', 'rascunho', 'salvo', 'historico', 'guia', 'guia-outro-nome'];
const arqDe = (p, l) => (l === 'guia-outro-nome' ? p.id + '-' : '') + l + '.txt';
function monta(p, db, txt) {
  for (const l of LUGARES) p.arq(arqDe(p, l), txt(l));
  const g = (l) => anexo(arqDe(p, l), l, { pack: 'pk-0|' + l, packH: 'amostra', packSHA: 'sha', packV: '2.0.0' }), a = (l) => anexo(arqDe(p, l), l);
  const camada = (l, titulo) => JSON.stringify({ ...item(l, a(l)), id: undefined, title: titulo });
  p.poe({ ...db, items: [item('ficha', a('ficha')), { ...item('rascunho'), rascunho: camada('rascunho', 'R') }, { ...item('salvo'), _salvo: camada('salvo', 'S') }, item('historico'), item('guia', g('guia')), item('guia-outro-nome', g('guia-outro-nome'))],
    trash: [{ kind: 'item', at: 1000, data: item('lixeira', a('lixeira')) }].map((t) => ({ ...t, at: Date.now() - 5000 })) });
  p.hist('historico', [{ em: 100, dados: { ...item('historico', a('historico')), title: 'antes' } }]);
}
async function backup(p, formato, semProva) {
  const s = await servidor(p); let b;
  if (formato === 'zip') b = certo(await s.api('GET', '/api/backup/completo')).b;
  else if (formato === 'json') b = certo(await s.api('GET', '/api/backup')).b;
  else b = certo(await s.api('POST', '/api/backup/senha', json({ senha: 'segredo1' }))).b;
  const db = (await s.api('GET', '/api/db')).j; await s.fim();
  if (!semProva) return b;
  // como sai de versões antigas: os mesmos registros, sem a impressão dos anexos (e, no ZIP, sem os arquivos). O histórico vai, para entrar na matriz
  const { PassThrough } = require('node:stream'), vers = fs.readdirSync(path.join(p.DATA, 'versoes')).map((n) => ({ nome: n, dados: fs.readFileSync(path.join(p.DATA, 'versoes', n)) }));
  if (formato === 'zip') {
    const d = path.join(RODADA, 'z' + ++num); fs.mkdirSync(d); const out = new PassThrough(), L = []; out.on('data', (x) => L.push(x));
    await EXP.zipFluxo(out, EXP.backupPlano(db, d, { versoes: vers }).entradas); out.end(); return Buffer.concat(L);
  }
  const J = { ...db, trash: [...db.trash, 'myloot-extras:' + JSON.stringify({ v: 1, conteudo: {}, versoes: Object.fromEntries(vers.map((v) => [v.nome, JSON.parse(v.dados)])) })] };
  return formato === 'json' ? json(J) : json(EXP.cifrar(JSON.stringify(J), 'segredo1'));
}
async function importa(s, modo, formato, b, mesmos) { // mesmos: marca a confirmação da prévia do Juntar
  const cripto = formato === 'myloot' ? { cripto: JSON.parse(b), senha: 'segredo1' } : null;
  if (modo === 'restaurar') return formato === 'zip' ? certo(await s.api('POST', '/api/restore/completo', b, 'application/zip')).j : certo(await s.api('POST', '/api/restore', cripto ? json(cripto) : b)).j;
  const v = certo(await s.api('POST', '/api/trazer/previa', cripto ? json(cripto) : b, formato === 'zip' ? 'application/zip' : undefined)).j;
  return { previa: v, ...certo(await s.api('POST', '/api/trazer/juntar', json({ id: v.id, mesmos }))).j };
}

for (const onde of ['aqui', 'pasta antiga']) for (const formato of ['zip', 'json', 'myloot']) for (const modo of ['juntar', 'restaurar']) for (const estado of ['igual', 'editado', 'sem prova']) {
  test(`matriz: ${formato} · ${modo} · ${estado} · arquivo ${onde}`, async (t) => {
    const nuvem = onde !== 'aqui', A = pc('pca', nuvem), B = pc('pcb', nuvem), db = await base();
    const txtA = (l) => (estado === 'igual' ? 'IGUAL  ' : 'EDIT. A') + l, txtB = (l) => (estado === 'igual' ? 'IGUAL  ' : 'EDIT. B') + l; // mesmo tamanho nos dois
    monta(A, db, txtA); monta(B, db, txtB);
    { const a = A.banco(); a.trash = B.banco().trash; A.poe(a); } // a mesma entrada da Lixeira nos dois
    const b = await backup(A, formato, estado === 'sem prova'), antes = B.banco(), s = await servidor(B), fotos = [];
    for (let i = 0; i < 3; i++) { await importa(s, modo, formato, b); fotos.push(retrato(B)); }
    await s.fim();
    for (const l of LUGARES) await t.test(l, () => {
      const meu = arqDe(B, l), L = refs(B, l), abre = L.map((n) => B.abre(n)), diz = JSON.stringify(L.map((n, i) => [n, abre[i]]));
      assert.equal(B.abre(meu), txtB(l), 'o arquivo daqui continua igual');
      if (modo === 'juntar' || l === 'historico') assert.ok(L.includes(meu), 'a referência daqui continua: ' + diz);
      if (estado === 'igual') {
        assert.ok(abre.includes(txtA(l)) || (modo === 'restaurar' && l === 'guia-outro-nome'), 'abre: ' + diz);
        if (!(formato === 'zip' && nuvem) && l !== 'guia-outro-nome') assert.equal(L.length, 1, 'com prova não duplica: ' + diz); // o ZIP traz bytes que aqui só há na pasta antiga: eles entram
        if (modo === 'juntar' && !(formato === 'zip' && nuvem)) assert.deepEqual(L, [meu], diz);
      } else {
        const deA = L.filter((n) => n !== meu); assert.ok(deA.length, 'a referência de A sumiu sem pendência: ' + diz);
        for (const n of deA) if (formato === 'zip' && estado === 'editado') assert.equal(B.abre(n), txtA(l), diz); else assert.equal(B.abre(n), null, 'a de A não abre o arquivo daqui: ' + diz);
        assert.equal(deA.length, 1, 'repetir não duplica: ' + diz);
      }
    });
    await t.test('repetir o mesmo backup não muda nada', () => { assert.equal(fotos[1], fotos[0]); assert.equal(fotos[2], fotos[0]); });
    await t.test('nada daqui saiu', () => { if (modo === 'juntar') { const d = B.banco(); for (const i of antes.items) assert.deepEqual(d.items.find((x) => x.id === i.id).attachments, i.attachments); } });
  });
}

// ---------- sequências ----------
const um = async (nuvem, ...txt) => { // a mesma ficha x em vários computadores, cada um com o seu conteúdo em doc.txt
  const db = await base(); return txt.map((t, i) => { const p = pc('s' + i, nuvem); p.poe({ ...clone(db), items: [item('x', anexo('doc.txt', 'doc'))] }); if (t != null) p.arq('doc.txt', t); return p; });
};
const com = async (p, f) => { const s = await servidor(p); try { return await f(s); } finally { await s.fim(); } };
for (const modo of ['juntar', 'restaurar']) test('1. o mesmo ZIP nos dois PCs, anexo que só o histórico cita editado em cada um: as duas versões ficam (' + modo + ')', async () => {
  const [O] = await um(false, 'ORIGINAL'); O.arq('v.txt', 'ORIGINAL'); O.hist('x', [{ em: 100, dados: { ...item('x', anexo('v.txt', 'v')), title: 'antes' } }]);
  const zip = await backup(O, 'zip'), A = pc('a', false), B = pc('b', false);
  for (const p of [A, B]) await com(p, (s) => importa(s, 'restaurar', 'zip', zip));
  A.arq('v.txt', 'EDICAO A'); B.arq('v.txt', 'EDICAO B'); const j = await backup(A, 'json');
  await com(B, async (s) => { for (let i = 0; i < 3; i++) await importa(s, modo, 'json', j); });
  const H = B.hist('x').map((v) => v.dados.attachments[0].file);
  assert.equal(H.length, 2, String(H)); assert.ok(H.includes('v.txt')); assert.equal(B.abre('v.txt'), 'EDICAO B'); assert.equal(B.abre(H.find((n) => n !== 'v.txt')), null);
});
test('2. sincronização desligada, guia editado na pasta antiga de cada PC: a edição de A fica pendente', async () => {
  const db = await base(), [A, B] = ['a', 'b'].map((id) => { const p = pc(id, true), n = id + '-guia.pdf'; p.poe({ ...clone(db), items: [item('g', anexo(n, 'guia.pdf', { pack: 'pk-0|guia.pdf', packH: 'h', packSHA: 's', packV: '2.0.0' }))] }); p.arq(n, 'EDICAO ' + id); return p; });
  const j = await backup(A, 'json'); await com(B, async (s) => { for (let i = 0; i < 2; i++) await importa(s, 'juntar', 'json', j); });
  const L = refs(B, 'guia.pdf'); assert.equal(L.length, 2, String(L)); assert.ok(L.includes('b-guia.pdf')); assert.equal(B.abre(L.find((n) => n !== 'b-guia.pdf')), null);
});
for (const formato of ['json', 'zip']) test('3. já tinha vindo igual, o arquivo daqui foi editado depois: trazer de novo mantém as duas (' + formato + ')', async () => {
  const [A, B] = await um(false, 'ORIGINAL', 'ORIGINAL'), b = await backup(A, formato);
  await com(B, async (s) => {
    await importa(s, 'juntar', formato, b); assert.deepEqual(refs(B, 'doc'), ['doc.txt']);
    B.arq('doc.txt', 'EDITADO.'); for (let i = 0; i < 2; i++) await importa(s, 'juntar', formato, b);
  });
  const L = refs(B, 'doc'); assert.equal(L.length, 2, String(L)); assert.equal(B.abre('doc.txt'), 'EDITADO.'); assert.equal(B.abre(L.find((n) => n !== 'doc.txt')), formato === 'zip' ? 'ORIGINAL' : null);
});
test('4. dois backups antigos, sem prova, de dois computadores: cada um fica com a sua referência', async () => {
  const [A, C, B] = await um(false, 'EDICAO A', 'EDICAO C', 'EDICAO B'), L0 = []; for (const p of [A, C]) { const d = JSON.parse(await backup(p, 'json', true)); d.settings.nomeQualquer = p.dir; L0.push(json(d)); }
  await com(B, async (s) => { for (const j of [...L0, ...L0]) await importa(s, 'juntar', 'json', j); });
  const L = refs(B, 'doc'); assert.equal(L.length, 3, String(L)); assert.ok(L.includes('doc.txt')); for (const n of L) assert.equal(B.abre(n), n === 'doc.txt' ? 'EDICAO B' : null);
});
test('4. um anexo com prova e outro sem: o incerto não é dado como já trazido', async () => {
  const db = await base(), [A, B] = ['a', 'b'].map((id) => { const p = pc(id, false); p.poe({ ...clone(db), items: [item('x', anexo('sim.txt', 'sim'), anexo('nao.txt', 'nao'))] }); p.arq('sim.txt', 'IGUAL'); p.arq('nao.txt', 'EDICAO ' + id); return p; });
  const j = JSON.parse(await backup(A, 'json')), i = j.trash.findIndex((x) => typeof x === 'string'), ex = JSON.parse(j.trash[i].slice(14)); delete ex.conteudo['nao.txt']; j.trash[i] = 'myloot-extras:' + JSON.stringify(ex);
  const k = clone(j); k.settings.nomeQualquer = 'outro backup';
  await com(B, async (s) => { for (const b of [j, k, j, k]) await importa(s, 'juntar', 'json', json(b)); });
  assert.deepEqual(refs(B, 'sim'), ['sim.txt']); assert.equal(refs(B, 'nao').length, 3, String(refs(B, 'nao')));
});
test('5. primeiro o JSON (pendente) e depois o ZIP do mesmo computador: os bytes chegam, uma vez só', async () => {
  for (const meu of ['EDICAO B', null]) {
    const [A, B] = await um(false, 'EDICAO A', meu); if (meu == null) B.poe({ ...B.banco(), items: [] });
    const j = await backup(A, 'json'), z = await backup(A, 'zip');
    await com(B, async (s) => { await importa(s, 'juntar', 'json', j); assert.ok(!refs(B, 'doc').some((n) => B.abre(n) === 'EDICAO A')); for (let i = 0; i < 3; i++) await importa(s, 'juntar', 'zip', z); await importa(s, 'juntar', 'json', j); });
    const L = refs(B, 'doc').map((n) => B.abre(n)); assert.equal(L.filter((t) => t === 'EDICAO A').length, 1, String(L)); assert.ok(meu == null || L.includes(meu));
  }
});
for (const semProva of [false, true]) test('6. o pendente foi resolvido e depois editado: restaurar o mesmo backup não abre o editado no lugar (' + (semProva ? 'sem' : 'com') + ' prova)', async () => {
  const [A, B] = await um(false, 'EDICAO A', 'EDICAO B'), j = await backup(A, 'json', semProva);
  await com(B, async (s) => {
    await importa(s, 'restaurar', 'json', j); const n = refs(B, 'doc')[0]; assert.equal(B.abre(n), null);
    fs.writeFileSync(path.join(B.ANX, n), 'EDITADO.'); for (let i = 0; i < 2; i++) await importa(s, 'restaurar', 'json', j);
    const m = refs(B, 'doc'); assert.equal(m.length, 1); assert.equal(B.abre(m[0]), null); assert.equal(B.abre(n), 'EDITADO.');
  });
});
test('7. o outro PC restaurou só os registros daqui: juntar de volta reconhece que ele espera exatamente o arquivo daqui', async () => {
  const [B] = await um(false, 'EDICAO B'), A = pc('a', false); A.poe(await base());
  const j1 = await backup(B, 'json'); await com(A, (s) => importa(s, 'restaurar', 'json', j1));
  const j2 = await backup(A, 'json'); await com(B, async (s) => { for (let i = 0; i < 2; i++) await importa(s, 'juntar', 'json', j2); });
  assert.deepEqual(refs(B, 'doc'), ['doc.txt']); assert.equal(B.banco().items.length, 1);
  B.arq('doc.txt', 'EDITOU B'); await com(B, (s) => importa(s, 'juntar', 'json', j2)); assert.equal(refs(B, 'doc').length, 2, 'editado depois, deixa de ser o esperado');
});
for (const formato of ['json', 'zip']) test('8. anexo que não existe em lugar nenhum: o próprio backup não duplica a ficha (' + formato + ')', async () => {
  const [B] = await um(false, null), b = await backup(B, formato); await com(B, async (s) => { for (let i = 0; i < 2; i++) await importa(s, 'juntar', formato, b); });
  assert.deepEqual(refs(B, 'doc'), ['doc.txt']); assert.equal(B.banco().items.length, 1);
});
test('9. aqui o arquivo falta e o outro computador tem: a referência de lá fica, para poder ser trazida', async () => {
  const [A, B] = await um(false, 'EDICAO A', null), j = await backup(A, 'json'); await com(B, async (s) => { for (let i = 0; i < 2; i++) await importa(s, 'juntar', 'json', j); });
  assert.equal(refs(B, 'doc').length, 2); assert.ok(refs(B, 'doc').includes('doc.txt'));
});
test('10. duas pendentes com o mesmo nome no mesmo backup não passam a esperar no mesmo nome', async () => {
  const A = pc('a', false), B = pc('b', false), db = await base(), p = (h) => 'tv-falta-' + h.repeat(12) + '-doc.txt'; A.poe({ ...clone(db), items: [item('x', anexo(p('a'), 'um')), item('y', anexo(p('b'), 'dois'))] });
  const j = await backup(A, 'json', true); B.poe(A.banco()); await com(B, (s) => importa(s, 'restaurar', 'json', j));
  assert.notEqual(refs(B, 'um')[0], refs(B, 'dois')[0]);
});

// ---------- duas telas abertas (public/core.js): as duas mudaram a mesma ficha ----------
const NUCLEO = fs.readFileSync(path.join(APP, 'public', 'core.js'), 'utf8').replace(/\r\n/g, '\n');
const juntaTelas = new Function(NUCLEO.slice(NUCLEO.indexOf('  const J = (o) => JSON.stringify(o);'), NUCLEO.indexOf('  async function lerServidor()')) + '\nreturn juntar;')();
const telas = (b, l, s) => { const L = clone({ items: [l] }); juntaTelas({ items: b ? [b] : [] }, L, clone({ items: [s] })); return L.items[0]; };
const F = (o) => [...new Set((typeof o === 'string' ? JSON.parse(o) : o).attachments.map((a) => a.file))].sort();
test('11. cada tela junta um anexo à mesma ficha: os dois ficam', () => {
  const b = item('x', anexo('0.txt', 'a0')); assert.deepEqual(F(telas(b, item('x', anexo('0.txt', 'a0'), anexo('1.txt', 'a1')), item('x', anexo('0.txt', 'a0'), anexo('2.txt', 'a2')))), ['0.txt', '1.txt', '2.txt']);
});
test('11. o mesmo anexo trocado por outro arquivo nas duas telas: os dois ficam, com ids próprios', () => {
  const r = telas(item('x', anexo('0.txt', 'a')), item('x', anexo('1.txt', 'a')), item('x', anexo('2.txt', 'a')));
  assert.deepEqual(F(r), ['1.txt', '2.txt']); assert.equal(new Set(r.attachments.map((a) => a.id)).size, 2);
});
for (const c of ['rascunho', '_salvo']) test('11. um anexo novo em cada tela, uma na ficha e a outra em ' + c + ': nenhum sai da ficha nem da camada', () => {
  const b = item('x', anexo('0.txt', 'a0')), com = (n) => item('x', anexo('0.txt', 'a0'), anexo(n, n));
  for (const [l, s] of [[{ ...b, [c]: JSON.stringify(com('1.txt')) }, com('2.txt')], [com('2.txt'), { ...b, [c]: JSON.stringify(com('1.txt')) }]]) {
    const r = telas(b, l, s); assert.ok(F(r).includes('2.txt')); assert.deepEqual(F(r[c]), ['0.txt', '1.txt', '2.txt']);
  }
});
test('11. anexo tirado numa tela e ficha mexida na outra: continua tirado', () => {
  const b = item('x', anexo('0.txt', 'a0'), anexo('1.txt', 'a1')); assert.deepEqual(F(telas(b, item('x', anexo('0.txt', 'a0')), { ...b, title: 'Outro' })), ['0.txt']);
});
test('11. a mesma ficha nova nas duas telas, sem base: os anexos das duas ficam', () => assert.deepEqual(F(telas(null, item('x', anexo('1.txt', 'a1')), item('x', anexo('2.txt', 'a2')))), ['1.txt', '2.txt']));

test('12. arquivo de um computador da antiga sincronização (sem prova): as duas ficam, e o mesmo computador de novo não duplica', async () => {
  const [A, B] = await um(false, null, 'EDICAO B'), ap = (n) => json({ app: 'myloot', id: 'apA', nome: 'PC A', n, reg: { 'items:x': { v: A.banco().items[0], t: {} } } });
  await com(B, async (s) => { for (const n of [1, 2, 3]) await importa(s, 'juntar', 'json', ap(n)); });
  const L = refs(B, 'doc'); assert.equal(L.length, 2, String(L)); assert.ok(L.includes('doc.txt')); assert.equal(B.abre(L.find((n) => n !== 'doc.txt')), null);
});
test('13. exportação para a pasta do Drive: anexo editado com o mesmo tamanho é exportado, e o que estava lá fica guardado', async () => {
  for (const marca of ['do app', 'sem marca']) {
    const [B] = await um(false, 'EDICAO 1'), D = path.join(B.dir, 'drive'); fs.mkdirSync(D);
    const d = B.banco(); d.settings.drive = { ...d.settings.drive, path: D }; B.poe(d);
    const todos = (p) => fs.readdirSync(p, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? todos(path.join(p, e.name)) : [path.join(p, e.name)])), textos = () => todos(D).map((f) => fs.readFileSync(f, 'utf8')).filter((t) => /^EDICAO/.test(t)).sort();
    await com(B, async (s) => {
      certo(await s.api('POST', '/api/drive/sync', json({}))); assert.deepEqual(textos(), ['EDICAO 1']);
      if (marca === 'sem marca') for (const f of fs.readdirSync(B.DATA)) if (/\.json$/.test(f)) { const t = fs.readFileSync(path.join(B.DATA, f), 'utf8'); if (/"a:\d+:\d+"/.test(t)) fs.writeFileSync(path.join(B.DATA, f), t.replace(/"a:\d+:\d+"/g, '""')); }
      const fut = Date.now() / 1000 + 1; B.arq('doc.txt', 'EDICAO 2'); fs.utimesSync(path.join(B.ANX, 'doc.txt'), fut, fut);
      certo(await s.api('POST', '/api/drive/sync', json({}))); assert.ok(textos().includes('EDICAO 2'), marca + ': ' + textos());
      if (marca === 'sem marca') assert.ok(textos().includes('EDICAO 1'));
    });
  }
});

// ---------- 14. a confirmação do Juntar: "são os mesmos arquivos deste computador" ----------
const arquivos = (p) => [p.ANX, p.PASTA].map((d) => fs.readdirSync(d).sort().map((n) => [n, fs.readFileSync(path.join(d, n), 'utf8')]));
const contem = (p, antes) => { for (const [i, L] of arquivos(p).entries()) for (const [n, t] of antes[i]) assert.deepEqual(L.find((x) => x[0] === n), [n, t], 'arquivo daqui mudou ou saiu: ' + n); };
// tudo o que a pessoa escreveu continua igual (gravar só preenche os campos vazios)
const contido = (a, b) => (Array.isArray(a) ? Array.isArray(b) && a.length === b.length && a.every((x, i) => contido(x, b[i])) : a && typeof a === 'object' ? !!b && Object.keys(a).every((k) => contido(a[k], b[k])) : a === b);
const mesmas = (a, b) => assert.ok(contido(a, b), JSON.stringify([a, b]));
const fichas = (p) => { const d = p.banco(); return { items: d.items, trash: d.trash }; };
const deAparelho = (p) => { const reg = {}; for (const o of p.banco().items) reg['items:' + o.id] = { v: o, t: {} }; for (const t of p.banco().trash) reg['trash:item-' + t.data.id] = { v: t, t: {} }; return json({ app: 'myloot', id: 'apA', nome: 'PC A', reg }); };
for (const onde of ['aqui', 'pasta antiga']) for (const formato of ['zip', 'json', 'myloot', 'aparelho']) for (const marcado of [true, false]) {
  test(`14. confirmação: ${formato} sem prova · ${marcado ? 'marcada' : 'desmarcada'} · arquivo ${onde}`, async (t) => {
    const nuvem = onde !== 'aqui', A = pc('pca', nuvem), B = pc('pcb', nuvem), db = await base(), f = formato === 'aparelho' ? 'json' : formato;
    monta(A, db, (l) => 'A ' + l); monta(B, db, (l) => 'B ' + l); { const a = A.banco(); a.trash = B.banco().trash; A.poe(a); }
    const b = formato === 'aparelho' ? deAparelho(A) : await backup(A, formato, true), antes = B.banco(), arqs = arquivos(B), s = await servidor(B), fotos = [], prev = [];
    for (let i = 0; i < 3; i++) { prev.push((await importa(s, 'juntar', f, b, marcado)).previa); fotos.push(retrato(B)); }
    await s.fim();
    const lugares = LUGARES.filter((l) => formato !== 'aparelho' || l !== 'historico');
    const esperados = lugares.filter((l) => l !== 'guia-outro-nome').map((l) => l + '.txt').sort();
    assert.deepEqual(prev[0].mesmos.nomes, esperados, 'a prévia oferece só a mesma referência na mesma ficha');
    assert.equal(prev[0].mesmos.r.totalDuas, 1, 'confirmando, só o guia com outro nome fica em duas versões');
    for (const l of lugares) await t.test(l, () => {
      const meu = arqDe(B, l), L = refs(B, l); assert.ok(L.includes(meu)); assert.equal(B.abre(meu), 'B ' + l);
      if (marcado && l !== 'guia-outro-nome') assert.deepEqual(L, [meu]); else { assert.equal(L.length, 2, String(L)); assert.equal(B.abre(L.find((n) => n !== meu)), null); }
    });
    assert.equal(B.banco().items.length, antes.items.length + (marcado ? 1 : lugares.filter((l) => l !== 'historico' && l !== 'lixeira').length));
    assert.equal(B.banco().trash.length, antes.trash.length + (marcado ? 0 : 1)); if (formato !== 'aparelho') assert.equal(B.hist('historico').length, marcado ? 1 : 2);
    assert.equal(fotos[1], fotos[0], 'repetir não muda nada'); assert.equal(fotos[2], fotos[0]); contem(B, arqs);
    assert.equal(!!prev[1].mesmos, marcado, 'quem confirmou é perguntado de novo; quem já tem as duas, não');
    for (const i of antes.items) mesmas(i, B.banco().items.find((x) => x.id === i.id)); for (const x of antes.trash) assert.ok(B.banco().trash.some((y) => contido(x, y)));
  });
}
const antigo = async (p, muda) => { const d = JSON.parse(await backup(p, 'json', true)); if (muda) muda(d); return json(d); };
const par = async (a = 'ORIGINAL', b = 'ORIGINAL') => { const [A, B] = await um(false, a, b); return { A, B, j: await antigo(A) }; };
test('14. conteúdo comprovadamente diferente continua com as duas, mesmo marcada', async () => {
  const db = await base(), [A, B] = ['a', 'b'].map((id) => { const p = pc(id, false); p.poe({ ...clone(db), items: [item('x', anexo('sim.txt', 'sim')), item('y', anexo('nao.txt', 'nao')), item('z', anexo('sim.txt', 'sim'), anexo('nao.txt', 'nao'))] }); for (const n of ['sim.txt', 'nao.txt']) p.arq(n, 'EDICAO ' + id); return p; });
  const j = JSON.parse(await backup(A, 'json')), i = j.trash.findIndex((x) => typeof x === 'string'), ex = JSON.parse(j.trash[i].slice(14)); delete ex.conteudo['nao.txt']; j.trash[i] = 'myloot-extras:' + JSON.stringify(ex);
  await com(B, async (s) => { for (let n = 0; n < 2; n++) { const r = await importa(s, 'juntar', 'json', json(j), true); if (!n) assert.deepEqual(r.previa.mesmos.nomes, ['nao.txt']); } });
  assert.deepEqual(refs(B, 'nao'), ['nao.txt']); assert.equal(refs(B, 'sim').length, 2); assert.equal(B.abre(refs(B, 'sim').find((n) => n !== 'sim.txt')), null); assert.equal(B.banco().items.length, 5);
});
test('14. NADA (lá o anexo não existia) e arquivo que falta aqui não são oferecidos', async () => {
  for (const [a, b] of [[null, 'MEU'], ['DELE', null]]) {
    const [A, B] = await um(false, a, b), j = a == null ? await backup(A, 'json') : await antigo(A);
    await com(B, async (s) => { const r = await importa(s, 'juntar', 'json', j, true); assert.equal(r.previa.mesmos, null); }); assert.equal(refs(B, 'doc').length, 2);
  }
});
test('14. texto diferente: as duas versões ficam, com o mesmo anexo, e repetir não cria outra', async () => {
  const { A, B } = await par(), d = A.banco(); d.items[0].title = 'Outro título'; A.poe(d); const j = await antigo(A), antes = B.banco().items[0];
  await com(B, async (s) => { for (let i = 0; i < 3; i++) await importa(s, 'juntar', 'json', j, true); });
  const I = B.banco().items; assert.equal(I.length, 2); mesmas(antes, I.find((x) => x.id === 'x')); assert.match(I.find((x) => x.id !== 'x').title, /^Outro título/); assert.deepEqual(refs(B, 'doc'), ['doc.txt']);
});
test('14. o nome do anexo diferente na ficha (outro campo) continua em duas versões', async () => {
  const { A, B } = await par(), d = A.banco(); d.items[0].attachments[0].name = 'outro nome'; A.poe(d); await com(B, async (s) => importa(s, 'juntar', 'json', await antigo(A), true)); assert.equal(B.banco().items.length, 2);
});
test('14. o mesmo nome em outra ficha não entra na confirmação: só a ficha que cita dos dois lados', async () => {
  const { A, B } = await par('EDICAO A', 'EDICAO B'), d = A.banco(); d.items.push(item('nova', anexo('doc.txt', 'doc'))); A.poe(d); const j = await antigo(A);
  await com(B, async (s) => { for (let i = 0; i < 2; i++) await importa(s, 'juntar', 'json', j, true); });
  const I = B.banco().items, n = I.find((x) => x.id === 'nova').attachments[0].file; assert.equal(I.length, 2); assert.equal(B.abre(n), null); assert.deepEqual(I.find((x) => x.id === 'x').attachments[0].file, 'doc.txt');
});
test('14. só as cópias automáticas citam: a ficha daqui já não usa o anexo, então não é oferecido', async () => {
  const { B, j } = await par(), d = B.banco(); fs.writeFileSync(path.join(B.DATA, 'backups', 'db-2026-01-01.json'), JSON.stringify(d)); d.items = [item('x')]; B.poe(d);
  await com(B, async (s) => { const r = await importa(s, 'juntar', 'json', j, true); assert.equal(r.previa.mesmos, null); }); assert.ok(!refs(B, 'doc').includes('doc.txt'));
});
test('14. apagada aqui e viva lá: confirmada, continua só na Lixeira', async () => {
  const { B, j } = await par(), d = B.banco(); d.trash = [{ kind: 'item', at: Date.now() - 1000, data: JSON.parse(j).items[0] }]; d.items = []; B.poe(d); const foto = fichas(B);
  await com(B, async (s) => { for (let i = 0; i < 2; i++) await importa(s, 'juntar', 'json', j, true); }); mesmas(foto, fichas(B));
});
test('14. viva aqui e na Lixeira lá: confirmada, nada muda', async () => {
  const { A, B, j } = await par(), d = A.banco(); d.trash = [{ kind: 'item', at: Date.now() - 1000, data: JSON.parse(j).items[0] }]; d.items = []; A.poe(d); const foto = fichas(B);
  await com(B, async (s) => importa(s, 'juntar', 'json', await antigo(A), true)); mesmas(foto, fichas(B));
});
test('14. desmarcada e depois marcada, e o contrário: nada sai, e não nasce uma terceira', async () => {
  for (const texto of [false, true]) for (const ordem of [[false, true, false, true], [true, false, true, false]]) {
    const { A, B } = await par('EDICAO A', 'EDICAO B'); if (texto) { const d = A.banco(); d.items[0].title = 'De A'; A.poe(d); } const j = await antigo(A); let ids = new Set(B.banco().items.map((x) => x.id)), n = [];
    await com(B, async (s) => { for (const m of ordem) { await importa(s, 'juntar', 'json', j, m); const L = new Set(B.banco().items.map((x) => x.id)); for (const id of ids) assert.ok(L.has(id), 'saiu ' + id); ids = L; n.push(L.size); } });
    assert.deepEqual(n, !ordem[0] ? [2, 2, 2, 2] : texto ? [2, 3, 3, 3] : [1, 2, 2, 2], JSON.stringify([texto, ordem])); assert.equal(B.abre('doc.txt'), 'EDICAO B');
    assert.ok(refs(B, 'doc').some((f) => f !== 'doc.txt' && B.abre(f) === null), 'desmarcada, a de lá fica esperando');
  }
});
test('14. confirmou, editou o arquivo daqui e trouxe de novo: desmarcada, as duas; o editado não muda', async () => {
  const { B, j } = await par(); await com(B, async (s) => { await importa(s, 'juntar', 'json', j, true); assert.equal(B.banco().items.length, 1); B.arq('doc.txt', 'EDITADO.'); await importa(s, 'juntar', 'json', j); });
  assert.equal(refs(B, 'doc').length, 2); assert.equal(B.abre('doc.txt'), 'EDITADO.');
});
test('14. confirmou um backup sem prova; o Backup completo que vem depois, com o arquivo editado, entra inteiro', async () => {
  const { A, B, j } = await par('EDICAO A', 'EDICAO B'), z = await backup(A, 'zip'), pr = await backup(A, 'json');
  await com(B, async (s) => { await importa(s, 'juntar', 'json', j, true); await importa(s, 'juntar', 'json', pr); assert.equal(refs(B, 'doc').length, 2); await importa(s, 'juntar', 'zip', z); });
  const L = refs(B, 'doc').map((n) => B.abre(n)); assert.ok(L.includes('EDICAO A') && L.includes('EDICAO B'), String(L));
});
test('14. o arquivo daqui mudou entre a prévia e a confirmação: não junta e nada muda', async () => {
  for (const muda of ['arquivo', 'ficha']) {
    const { B, j } = await par(); await com(B, async (s) => {
      const v = certo(await s.api('POST', '/api/trazer/previa', j)).j; assert.deepEqual(v.mesmos.nomes, ['doc.txt']);
      if (muda === 'arquivo') B.arq('doc.txt', 'EDITADO NO MEIO'); else { const g = (await s.api('GET', '/api/db')).j; g.items = [item('x')]; B.poe(g); }
      const foto = retrato(B), r = await s.api('POST', '/api/trazer/juntar', json({ id: v.id, mesmos: true })); assert.equal(r.s, 400); assert.match(r.j.erro, /Nada foi mudado/); assert.equal(retrato(B), foto);
    });
  }
});
test('14. trocado por outro do mesmo tamanho e com a mesma data depois da prévia: não junta', async () => {
  const { B, j } = await par(); await com(B, async (s) => {
    const f = path.join(B.ANX, 'doc.txt'), data = new Date('2026-01-02T03:04:05Z'); fs.utimesSync(f, data, data); // segundo cheio: volta exata
    const v = certo(await s.api('POST', '/api/trazer/previa', j)).j; assert.deepEqual(v.mesmos.nomes, ['doc.txt']);
    await new Promise((ok) => setTimeout(ok, 30)); B.arq('doc.txt', 'ORIGINAX'); fs.utimesSync(f, data, data);
    const foto = retrato(B), r = await s.api('POST', '/api/trazer/juntar', json({ id: v.id, mesmos: true })); assert.equal(r.s, 400, r.b.toString()); assert.equal(retrato(B), foto);
  });
});
test('15. nome com acento decomposto no ZIP, citado só no rascunho ou na versão salva: o conteúdo que veio é o que se compara', async () => {
  const db = await base(), nfc = 'café.txt'.normalize('NFC'), nfd = nfc.normalize('NFD');
  for (const camada of ['rascunho', '_salvo']) {
    const B = pc('b', false), ficha = { ...item('x'), [camada]: JSON.stringify({ ...item('x', anexo(nfc, 'cafe')), id: undefined }) };
    B.poe({ ...clone(db), items: [ficha] }); B.arq(nfc, 'DAQUI');
    const d = path.join(RODADA, 'z' + ++num); fs.mkdirSync(d); fs.writeFileSync(path.join(d, nfd), 'DE LA!!');
    const out = new (require('node:stream').PassThrough)(), L = []; out.on('data', (x) => L.push(x));
    await EXP.zipFluxo(out, EXP.backupPlano({ ...clone(db), items: [ficha] }, d, {}).entradas); out.end();
    await com(B, async (s) => assert.equal((await importa(s, 'juntar', 'zip', Buffer.concat(L), true)).previa.mesmos, null));
    const nomes = refs(B, 'cafe'), deLa = nomes.find((n) => n !== nfc); assert.ok(nomes.includes(nfc) && deLa, JSON.stringify(nomes)); assert.equal(B.abre(deLa), 'DE LA!!'); assert.equal(B.abre(nfc), 'DAQUI');
  }
});
test('14. só `mesmos: true` confirma', async () => {
  for (const m of ['true', 1, {}, null]) { const { B, j } = await par(); await com(B, (s) => importa(s, 'juntar', 'json', j, m)); assert.equal(B.banco().items.length, 2, String(m)); }
});
test('14. a cópia antes-de-juntar volta ao que era, com o anexo daqui', async () => {
  const { A, B } = await par('EDICAO A', 'EDICAO B'), d = A.banco(); d.items[0].title = 'De A'; d.items.push(item('novo')); A.poe(d); const antes = B.banco().items, j = await antigo(A);
  await com(B, async (s) => {
    await importa(s, 'juntar', 'json', j, true); assert.equal(B.banco().items.length, 3);
    const c = fs.readdirSync(path.join(B.DATA, 'backups')).filter((f) => /^antes-de-juntar-/.test(f)); assert.equal(c.length, 1); mesmas(antes, JSON.parse(fs.readFileSync(path.join(B.DATA, 'backups', c[0]), 'utf8')).items);
    certo(await s.api('POST', '/api/backups/restaurar', json({ arquivo: c[0] }))); mesmas(antes, B.banco().items); assert.equal(B.abre('doc.txt'), 'EDICAO B');
  });
});
test('14. com tudo provado a pergunta não aparece', async () => {
  const [A, B] = await um(false, 'IGUAL', 'IGUAL'), j = await backup(A, 'json'); await com(B, async (s) => assert.equal((await importa(s, 'juntar', 'json', j)).previa.mesmos, null)); assert.equal(B.banco().items.length, 1);
});
