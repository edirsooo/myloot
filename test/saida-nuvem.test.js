// Saída da sincronização antiga: nenhum anexo pode se perder nem abrir trocado. Dados inventados, pasta temporária, portas 7000-7019.
// MYLOOT_TESTE_APP=<pasta> roda os mesmos testes contra outra cópia do app (para ver a falha antes da correção).
'use strict';
const { test, before, after, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), http = require('node:http'), crypto = require('node:crypto');
const { spawn } = require('node:child_process');

const ORIGEM = path.resolve(process.env.MYLOOT_TESTE_APP || path.join(__dirname, '..'));
const leve = require(process.env.MYLOOT_TESTE_LEVE || path.join(__dirname, '..', '_ferramentas', 'teste_leve.js'));
const RODADA = fs.mkdtempSync(path.join(os.tmpdir(), 'myloot-saida-'));
leve.preparar(__dirname, RODADA);
// a pasta do usuário de verdade não é consultada
process.env.USERPROFILE = process.env.HOME = path.join(RODADA, 'casa'); fs.mkdirSync(process.env.HOME);
const APP = leve.copiar(path.join(RODADA, 'app'), ORIGEM);
const JN = require(path.join(APP, 'juntar.js')), EXP = require(path.join(APP, 'exportar.js')), saida = require(path.join(APP, 'saida-nuvem.js'));
const LISTAS = ['items', 'tasks', 'clients', 'fin', 'trash'];
const PRIMEIRA = Number(process.env.MYLOOT_TESTE_PORTA) || 7000;
let num = 0, porta = 0; const abertos = [];
const fechaTudo = async () => { for (const s of abertos.splice(0)) await s.fim(); };
after(fechaTudo); afterEach(fechaTudo); // teste que falhou no meio não deixa servidor na porta do próximo

const anexo = (file, name = file) => ({ id: 'a-' + file, name, file });
const item = (id, ...arqs) => ({ id, type: 'nota', title: 'Item ' + id, attachments: arqs.map((f) => anexo(f)) });
function pc({ items = [], trash = [], nuvem = true, on = true } = {}) {
  const dir = path.join(RODADA, 'c' + ++num), DATA = path.join(dir, 'data'), ANX = path.join(DATA, 'anexos'), NUV = path.join(dir, 'nuvem'), SYNC = path.join(NUV, 'MyLoot-sync');
  for (const d of [ANX, path.join(DATA, 'backups'), path.join(SYNC, 'anexos'), path.join(SYNC, 'aparelhos')]) fs.mkdirSync(d, { recursive: true });
  if (nuvem) fs.writeFileSync(path.join(DATA, 'nuvem.json'), JSON.stringify({ id: 'pc1', on, pasta: NUV, ultima: 1000 }));
  const db = { items, tasks: [], clients: [], fin: [], trash };
  const o = { dir, DATA, ANX, NUV, SYNC, db, naNuvem: (n, t, s = SYNC) => fs.writeFileSync(path.join(s, 'anexos', n), t), aqui: (n, t) => fs.writeFileSync(path.join(ANX, n), t) };
  o.s = saida(DATA, { readDB: () => ({ db }), ANX, citados: JN.citados, nomeReal: JN.nomeReal, nomeSeguro: EXP.nomeSeguro, gravar: (f, t) => fs.writeFileSync(f, t), drives: () => [], livre: () => null, marcaInternet() {}, listas: LISTAS });
  o.outro = (reg) => fs.writeFileSync(path.join(SYNC, 'aparelhos', 'pc2.json'), JSON.stringify({ app: 'myloot', id: 'pc2', nome: 'Outro', quando: 5, reg }));
  o.estado = (reg) => fs.writeFileSync(path.join(DATA, 'nuvem-estado.json'), JSON.stringify({ pasta: SYNC, reg }));
  o.zip = async () => { const x = await o.s.paraBackup(true), b = EXP.backupPlano(db, ANX, x); return { ...x, etiqueta: b.etiqueta, txt: Object.fromEntries(b.entradas.filter((e) => !e.depois).map((e) => [e.nome, e.dados ? e.dados.toString('utf8') : fs.readFileSync(e.arquivo, 'utf8')])) }; };
  o.espera = async () => { while (o.s.andamento().rodando) await new Promise((ok) => setTimeout(ok, 10)); return o.s.andamento().resultado; };
  return o;
}
const sha12 = (t) => crypto.createHash('sha256').update(t).digest('hex').slice(0, 12);

test('1. mesmo nome e mesmo tamanho com bytes diferentes: o aviso mostra e o ZIP leva as duas versões', async () => {
  const p = pc({ items: [item('i1', 'doc.txt', 'igual.txt')] });
  p.aqui('doc.txt', 'OUTRO'); p.naNuvem('doc.txt', 'CERTO'); p.aqui('igual.txt', 'mesmo'); p.naNuvem('igual.txt', 'mesmo');
  const s = await p.s.status();
  assert.deepEqual(s.conferir.map((x) => x.arquivo), ['doc.txt']);
  const z = await p.zip();
  assert.equal(z.txt['anexos/doc.txt'], 'OUTRO');
  const ao = 'anexos/nuvem-' + sha12('CERTO') + '-doc.txt';
  assert.equal(z.txt[ao], 'CERTO');
  assert.equal(Object.values(z.txt).filter((t) => t === 'mesmo').length, 1);
  assert.match(z.txt['ANEXOS-A-CONFERIR.txt'], /doc\.txt/);
  assert.equal(z.etiqueta.anexosConferir, 1);
  // restaurado aqui, o extra não se repete no backup seguinte
  p.aqui(path.basename(ao), 'CERTO');
  assert.equal(Object.values((await p.zip()).txt).filter((t) => t === 'CERTO').length, 1);
});
test('1. também compara com a sincronização desligada e depois de o arquivo mudar; o que não dá para ler é dito', async () => {
  const p = pc({ items: [item('i1', 'doc.txt')], on: false });
  p.aqui('doc.txt', 'OUTRO'); p.naNuvem('doc.txt', 'OUTRO');
  assert.equal((await p.s.status()).conferir.length, 0);
  p.naNuvem('doc.txt', 'CERTO');
  assert.equal((await p.s.status()).conferir.length, 1);
  assert.equal((await p.zip()).conferir.length, 1);
  const q = pc({ items: [item('i1', 'doc.txt')] }); q.aqui('doc.txt', 'X'); fs.renameSync(q.NUV, q.NUV + '-fora');
  const z = await q.zip();
  assert.equal(z.txt['anexos/doc.txt'], 'X'); assert.match(z.txt['ANEXOS-A-CONFERIR.txt'], /pasta antiga/); assert.equal(z.faltaram.length, 0);
});

test('3. Lixeira do outro computador entra na comparação', async () => {
  const p = pc({ items: [item('vivo')], trash: [{ kind: 'items', at: 50, data: item('daqui') }] });
  const t = (id, at) => ['trash:items:' + id + ':' + at, { v: { kind: 'items', at, data: item(id) }, t: { data: 100 }, del: 0 }];
  p.outro(Object.fromEntries([t('so-la', 60), t('esvaziei', 61), t('ja-tive', 62), t('daqui', 50)]));
  p.estado({ 'trash:items:esvaziei:61': { v: null, t: { data: 100 }, del: 200 }, 'trash:items:ja-tive:62': { v: null, t: { data: 100 }, del: 0 }, 'trash:items:daqui:50': { v: null, t: { data: 100 }, del: 0 } });
  const o = (await p.s.status()).outro;
  assert.equal(o.lixeira, 1); assert.equal(o.total, 0); assert.equal(o.pcs[0].lixeira, 1); assert.ok(o.assinatura);
});
test('3. registro que foi para a Lixeira daqui e depois mudou lá é avisado', async () => {
  const p = pc({ trash: [{ kind: 'items', at: 50, data: item('x') }, { kind: 'items', at: 500, data: item('y') }] });
  p.outro({ 'items:x': { v: item('x'), t: { title: 90 }, del: 0 }, 'items:y': { v: item('y'), t: { title: 90 }, del: 0 } });
  assert.equal((await p.s.status()).outro.total, 1);
});

test('4. pasta achada no Juntar: só depois de confirmada o arquivo entra no resgate, com os bytes conferidos e sem trocar nada', async () => {
  for (const nuvem of [true, false]) {
    const p = pc({ items: [item('i1', 'foto.txt', 'tem.txt')], nuvem }), B = path.join(p.dir, 'outra', 'MyLoot-sync');
    fs.mkdirSync(path.join(B, 'anexos'), { recursive: true });
    p.naNuvem('foto.txt', 'DO OUTRO', B); p.naNuvem('tem.txt', 'OUTRA VERSAO', B); p.aqui('tem.txt', 'DAQUI');
    p.s.marcarDeOutro(['foto.txt']); p.s.lembrarPasta(B);
    const s = await p.s.status();
    assert.equal(s.origens.length, 1); assert.equal(s.origens[0].pasta, B); assert.equal(s.origens[0].confirmada, false); assert.deepEqual(s.origens[0].arquivos.map((x) => x.arquivo), ['foto.txt']);
    const z = await p.zip();
    assert.equal(z.faltaram.length, 1); assert.ok(z.faltaram[0].txt.includes(B)); assert.ok(!z.txt['anexos/foto.txt']);
    p.s.trazerTodos(); await p.espera(); assert.ok(!fs.existsSync(path.join(p.ANX, 'foto.txt')), 'sem confirmar não copia');
    assert.throws(() => p.s.confirmarOrigem(path.join(p.dir, 'qualquer')), /Não conheço/);
    p.s.confirmarOrigem(B); await p.espera();
    assert.equal(fs.readFileSync(path.join(p.ANX, 'foto.txt'), 'utf8'), 'DO OUTRO');
    assert.equal(fs.readFileSync(path.join(p.ANX, 'tem.txt'), 'utf8'), 'DAQUI');
    assert.equal(fs.readFileSync(path.join(B, 'anexos', 'foto.txt'), 'utf8'), 'DO OUTRO');
    const z2 = await p.zip();
    assert.equal(z2.txt['anexos/foto.txt'], 'DO OUTRO'); assert.equal(z2.faltaram.length, 0);
    assert.ok(Object.values(z2.txt).includes('DAQUI') && Object.values(z2.txt).includes('OUTRA VERSAO'));
  }
});
test('4. confirmada, a origem entra no ZIP mesmo que a cópia não caiba no computador', async () => {
  const p = pc({ items: [item('i1', 'foto.txt')] }), B = path.join(p.dir, 'outra', 'MyLoot-sync');
  fs.mkdirSync(path.join(B, 'anexos'), { recursive: true }); p.naNuvem('foto.txt', 'DO OUTRO', B);
  p.s.marcarDeOutro(['foto.txt']); p.s.lembrarPasta(B);
  fs.writeFileSync(path.join(p.DATA, 'nuvem-saiu.json'), JSON.stringify({ ...JSON.parse(fs.readFileSync(path.join(p.DATA, 'nuvem-saiu.json'), 'utf8')), vinculos: { 'foto.txt': B } }));
  assert.equal((await p.zip()).txt['anexos/foto.txt'], 'DO OUTRO');
});

const outra = (p, letra) => { const B = path.join(p.dir, letra, 'MyLoot-sync'); fs.mkdirSync(path.join(B, 'anexos'), { recursive: true }); return B; };
for (const on of [true, false]) test('4. a confirmação vale para o anexo e a pasta escolhida: homônimo que surge em pasta já confirmada não entra (sincronização ' + (on ? 'ligada)' : 'desligada)'), async () => {
  const p = pc({ items: [item('i1', 'a.txt', 'doc.txt')], on }), A = outra(p, 'A'), B = outra(p, 'B');
  p.s.marcarDeOutro(['a.txt', 'doc.txt']); p.s.lembrarPasta(A); p.s.lembrarPasta(B);
  p.naNuvem('a.txt', 'A', A); p.s.confirmarOrigem(A, ['a.txt']); await p.espera();
  p.naNuvem('doc.txt', 'HOMONIMO DE A', A); p.naNuvem('doc.txt', 'CERTO DE B', B);
  p.s.confirmarOrigem(B, ['doc.txt']); await p.espera();
  assert.equal(fs.readFileSync(path.join(p.ANX, 'doc.txt'), 'utf8'), 'CERTO DE B'); assert.equal(fs.readFileSync(path.join(A, 'anexos', 'doc.txt'), 'utf8'), 'HOMONIMO DE A');
});
test('4. o que surge depois da confirmação fica para uma nova; sem a origem, não cai em outra pasta', async () => {
  const p = pc({ items: [item('i1', 'a.txt', 'b.txt')] }), A = outra(p, 'A');
  p.s.marcarDeOutro(['a.txt', 'b.txt']); p.s.lembrarPasta(A); p.naNuvem('a.txt', 'A', A); p.naNuvem('b.txt', 'B', A);
  p.s.confirmarOrigem(A, ['a.txt']); await p.espera(); assert.ok(fs.existsSync(path.join(p.ANX, 'a.txt')) && !fs.existsSync(path.join(p.ANX, 'b.txt')));
  assert.deepEqual((await p.s.status()).origens.map((o) => o.confirmada), [false]);
  const q = pc({ items: [item('i1', 'a.txt')] }), C = outra(q, 'C'); q.s.lembrarPasta(C); q.naNuvem('a.txt', 'DE C', C);
  q.s.confirmarOrigem(C, ['a.txt']); await q.espera(); fs.renameSync(path.join(q.ANX, 'a.txt'), path.join(q.dir, 'saiu')); fs.renameSync(C, C + '-fora'); q.naNuvem('a.txt', 'HOMONIMO DAQUI');
  q.s.trazerTodos(); await q.espera(); assert.ok(!fs.existsSync(path.join(q.ANX, 'a.txt')));
});
test('4. sincronização desligada: o ZIP feito antes da cópia leva o arquivo da origem confirmada', async () => {
  for (const depois of ['deOutro', 'ausente']) {
    const p = pc({ items: [item('i1', 'foto.txt')], on: false }), B = outra(p, 'B'); p.naNuvem('foto.txt', 'DO OUTRO', B); if (depois === 'deOutro') p.s.marcarDeOutro(['foto.txt']); p.s.lembrarPasta(B);
    p.s.confirmarOrigem(B, ['foto.txt']); await p.espera();
    fs.renameSync(path.join(p.ANX, 'foto.txt'), path.join(p.dir, 'saiu')); // como se a cópia não coubesse no disco
    const z = await p.zip(); assert.equal(z.txt['anexos/foto.txt'], 'DO OUTRO'); assert.deepEqual(z.faltaram, []);
  }
});

// ---------- pelo servidor ----------
async function servidor(dados) {
  for (;;) {
    const P = PRIMEIRA + (porta++ % 20); if (porta > 400) throw new Error('portas');
    const f = spawn(process.execPath, [path.join(APP, 'server.js')], { env: { ...process.env, MYLOOT_DATA: dados, MYLOOT_PORT: String(P), MYLOOT_SEM_AVISO: '1', MYLOOT_CODEX_PROFILES_DIR: path.join(RODADA, 'codex') }, stdio: 'ignore', windowsHide: true });
    let saiu = false; f.on('exit', () => { saiu = true; });
    const api = (m, rota, corpo, tipo = 'application/json') => new Promise((ok, no) => {
      const q = http.request({ host: '127.0.0.1', port: P, method: m, path: rota, agent: false, headers: { 'X-MyLoot': '1', Host: 'localhost:' + P, ...(corpo ? { 'Content-Type': tipo, 'Content-Length': corpo.length } : {}) } }, (r) => { const L = []; r.on('data', (c) => L.push(c)); r.on('end', () => { const b = Buffer.concat(L); let j = null; try { j = JSON.parse(b.toString('utf8')); } catch (_) {} ok({ s: r.statusCode, j, b }); }); });
      q.on('error', no); q.end(corpo);
    });
    for (let i = 0; i < 200 && !saiu; i++) { try { if ((await api('GET', '/api/db')).s === 200) break; } catch (_) {} await new Promise((ok) => setTimeout(ok, 50)); }
    if (saiu) continue;
    const s = { api, fim: async () => { if (saiu) return; await api('POST', '/api/shutdown', Buffer.from('{}')).catch(() => {}); for (let i = 0; i < 100 && !saiu; i++) await new Promise((ok) => setTimeout(ok, 50)); if (!saiu) f.kill(); } };
    abertos.push(s); return s;
  }
}
async function zipCom(db, anexos) {
  const { PassThrough } = require('node:stream'), d = path.join(RODADA, 'z' + ++num); fs.mkdirSync(d);
  for (const [n, t] of Object.entries(anexos)) fs.writeFileSync(path.join(d, n), t);
  const out = new PassThrough(), L = []; out.on('data', (b) => L.push(b));
  await EXP.zipFluxo(out, EXP.backupPlano(db, d, {}).entradas); out.end();
  return Buffer.concat(L);
}
const semNuvem = (p, f) => { fs.renameSync(p.NUV, p.NUV + '-fora'); return Promise.resolve(f()).finally(() => fs.renameSync(p.NUV + '-fora', p.NUV)); };
const citaVelho = (d) => d.items.flatMap((i) => i.attachments).filter((a) => a.file === 'doc.txt').length;

test('2. restaurar com a nuvem fora do ar: o NOVO não toma o nome do VELHO que só existe na nuvem', async () => {
  const p = pc({ nuvem: true }); p.naNuvem('doc.txt', 'VELHO');
  const s = await servidor(p.DATA), base = (await s.api('GET', '/api/db')).j, db = base.db || base;
  const com = { ...db, items: [...db.items, { ...item('velho', 'doc.txt') }] };
  await s.fim(); fs.writeFileSync(path.join(p.DATA, 'db.json'), JSON.stringify(com));
  const zip = await zipCom({ ...db, items: [item('novo', 'doc.txt')], trash: [] }, { 'doc.txt': 'NOVO' });
  await semNuvem(p, async () => { const s2 = await servidor(p.DATA); const r = await s2.api('POST', '/api/restore/completo', zip, 'application/zip'); assert.equal(r.s, 200, r.b.toString()); assert.equal(r.j.anexos.trocados, 1); await s2.fim(); });
  const novo = JSON.parse(fs.readFileSync(path.join(p.DATA, 'db.json'), 'utf8')), a = novo.items.find((i) => i.id === 'novo').attachments[0];
  assert.equal(fs.readFileSync(path.join(p.ANX, a.file), 'utf8'), 'NOVO');
  assert.notEqual(a.file, 'doc.txt'); assert.ok(!fs.existsSync(path.join(p.ANX, 'doc.txt')));
  // 2ª restauração: agora só a cópia automática cita o nome; ele continua reservado
  await semNuvem(p, async () => { const s3 = await servidor(p.DATA); assert.equal((await s3.api('POST', '/api/restore/completo', zip, 'application/zip')).s, 200); await s3.fim(); });
  assert.ok(!fs.existsSync(path.join(p.ANX, 'doc.txt')));
  // de volta à cópia antiga, a ficha velha abre o arquivo certo
  const s4 = await servidor(p.DATA), c = (await s4.api('GET', '/api/backups')).j.copias.find((x) => { try { return citaVelho(JSON.parse(fs.readFileSync(path.join(p.DATA, 'backups', x.arquivo), 'utf8'))) && x.arquivo.startsWith('antes'); } catch (_) { return false; } });
  assert.equal((await s4.api('POST', '/api/backups/restaurar', Buffer.from(JSON.stringify({ arquivo: c.arquivo })))).s, 200);
  assert.equal((await s4.api('GET', '/anexos/doc.txt')).b.toString(), 'VELHO');
  await s4.fim();
});
test('2. com a nuvem no ar e o nome em outra caixa, o NOVO também entra com outro nome', async () => {
  const p = pc({ items: [], nuvem: true }); p.naNuvem('Doc.txt', 'VELHO');
  const s = await servidor(p.DATA), base = (await s.api('GET', '/api/db')).j, db = base.db || base; await s.fim();
  fs.writeFileSync(path.join(p.DATA, 'db.json'), JSON.stringify({ ...db, items: [...db.items, item('velho', 'Doc.txt')] }));
  const zip = await zipCom({ ...db, items: [item('novo', 'doc.TXT')], trash: [] }, { 'doc.TXT': 'NOVO' }), s2 = await servidor(p.DATA);
  assert.equal((await s2.api('POST', '/api/restore/completo', zip, 'application/zip')).s, 200); await s2.fim();
  assert.ok(!fs.readdirSync(p.ANX).some((f) => f.toLowerCase() === 'doc.txt'));
});
test('2. o guia em PDF que só existe na nuvem não é refeito com o mesmo nome enquanto ela está fora do ar ou desligada', async () => {
  const p = pc({ nuvem: true }), s = await servidor(p.DATA), base = (await s.api('GET', '/api/db')).j, db = base.db || base; await s.fim();
  const pdf = db.items.flatMap((i) => i.attachments || []).find((a) => a.pack && /\.pdf$/i.test(a.file)); assert.ok(pdf, 'há um guia em PDF');
  p.naNuvem(pdf.file, 'EDITADO'); fs.renameSync(path.join(p.ANX, pdf.file), path.join(p.dir, 'guardado.pdf'));
  const existe = () => fs.existsSync(path.join(p.ANX, pdf.file));
  await semNuvem(p, async () => { const x = await servidor(p.DATA); await x.fim(); assert.ok(!existe(), 'pasta fora do ar'); });
  fs.writeFileSync(path.join(p.DATA, 'nuvem.json'), JSON.stringify({ id: 'pc1', on: false, pasta: p.NUV, ultima: 1000 }));
  const y = await servidor(p.DATA); await y.fim(); assert.ok(!existe(), 'sincronização desligada');
  // sem vestígio nenhum na pasta acessível, ele ainda pode aparecer: o nome continua guardado e o original entra ao lado (teste 6)
  fs.renameSync(path.join(p.SYNC, 'anexos', pdf.file), path.join(p.dir, 'guardado2.pdf'));
  const z = await servidor(p.DATA); await z.fim(); assert.ok(!existe(), 'o nome continua guardado');
});
async function importa(s, modo, zip) {
  if (modo === 'restaurar') { const r = await s.api('POST', '/api/restore/completo', zip, 'application/zip'); assert.equal(r.s, 200, r.b.toString()); return; }
  const v = await s.api('POST', '/api/trazer/previa', zip, 'application/zip'); assert.equal(v.s, 200, v.b.toString());
  const r = await s.api('POST', '/api/trazer/juntar', Buffer.from(JSON.stringify({ id: v.j.id }))); assert.equal(r.s, 200, r.b.toString());
}
test('2. pasta da nuvem no ar, mas o VELHO ainda não baixou nela: o NOVO não toma o nome (restaurar, repetir e Juntar)', async () => {
  for (const modo of ['restaurar', 'juntar']) {
    const p = pc({ nuvem: true }), s = await servidor(p.DATA), base = (await s.api('GET', '/api/db')).j, db = base.db || base; await s.fim();
    fs.writeFileSync(path.join(p.DATA, 'db.json'), JSON.stringify({ ...db, items: [...db.items, item('velho', 'doc.txt')] }));
    const zip = await zipCom({ ...db, items: [item('novo', 'doc.txt')], trash: [] }, { 'doc.txt': 'NOVO' }), s2 = await servidor(p.DATA);
    for (let i = 0; i < 2; i++) await importa(s2, modo, zip);
    p.naNuvem('doc.txt', 'VELHO');
    assert.ok(!fs.existsSync(path.join(p.ANX, 'doc.txt')), modo + ': o NOVO tomou o nome do VELHO');
    const L = JSON.parse(fs.readFileSync(path.join(p.DATA, 'db.json'), 'utf8')).items, f = L.find((i) => i.id === 'novo').attachments[0].file;
    assert.equal(fs.readFileSync(path.join(p.ANX, f), 'utf8'), 'NOVO'); assert.equal(fs.readdirSync(p.ANX).filter((x) => /^tv-.*doc\.txt$/.test(x)).length, 1, 'repetir não duplica');
    if (modo === 'juntar') { assert.equal(L.find((i) => i.id === 'velho').attachments[0].file, 'doc.txt'); assert.equal((await s2.api('GET', '/anexos/doc.txt')).b.toString(), 'VELHO'); }
    await s2.fim();
  }
});
test('2. resgate: o registro daqui cita um anexo que falta e o backup completo do mesmo registro traz os bytes; eles entram e ficam ligados', async () => {
  for (const modo of ['restaurar', 'juntar']) for (const nuvem of [true, false]) {
    const p = pc({ nuvem }), s = await servidor(p.DATA), base = (await s.api('GET', '/api/db')).j, db = base.db || base; await s.fim();
    const com = { ...db, items: [...db.items, item('meu', 'doc.txt')] }; fs.writeFileSync(path.join(p.DATA, 'db.json'), JSON.stringify(com));
    const zip = await zipCom({ ...com, trash: [] }, { 'doc.txt': 'MEU' }), s2 = await servidor(p.DATA);
    for (let i = 0; i < 2; i++) await importa(s2, modo, zip);
    const L = JSON.parse(fs.readFileSync(path.join(p.DATA, 'db.json'), 'utf8')).items.flatMap((i) => (i.attachments || []).map((a) => a.file)).filter((f) => /doc\.txt$/.test(f));
    assert.ok(L.some((f) => fs.existsSync(path.join(p.ANX, f)) && fs.readFileSync(path.join(p.ANX, f), 'utf8') === 'MEU'), modo + ' ' + nuvem + ' ' + L);
    await s2.fim();
  }
});

// ---------- regra única: de quem é este nome de anexo (juntar.js) ----------
const banco = (p) => JSON.parse(fs.readFileSync(path.join(p.DATA, 'db.json'), 'utf8'));
const poe = (p, db) => fs.writeFileSync(path.join(p.DATA, 'db.json'), JSON.stringify(db));
const ficha = (p) => { try { return JSON.parse(fs.readFileSync(path.join(p.DATA, 'nuvem-saiu.json'), 'utf8')); } catch (_) { return {}; } };
const temAqui = (p, n) => fs.existsSync(path.join(p.ANX, n));
const le = (p, n) => fs.readFileSync(path.join(p.ANX, n), 'utf8');
const anexosDe = (db, id) => db.items.filter((i) => i.id === id).flatMap((i) => i.attachments.map((a) => a.file));
const abre = async (s, n) => { const r = await s.api('GET', '/anexos/' + encodeURIComponent(n)); return r.s === 200 ? r.b.toString() : r.s; };
async function comBanco(p, ...itens) { // abre uma vez (banco e guias de verdade), fecha e acrescenta os itens
  const s = await servidor(p.DATA), x = (await s.api('GET', '/api/db')).j, db = x.db || x; await s.fim();
  poe(p, { ...db, items: [...db.items, ...itens] }); return { ...db };
}
const json = (o) => Buffer.from(JSON.stringify(o));
async function restauraJson(s, db) { const r = await s.api('POST', '/api/restore', json(db)); assert.equal(r.s, 200, r.b.toString()); }
async function espera(s) { for (let i = 0; i < 200; i++) { const r = await s.api('GET', '/api/saida-nuvem?andamento=1'); if (!r.j.rodando) return r.j; await new Promise((ok) => setTimeout(ok, 20)); } }

for (const modo of ['juntar', 'restaurar']) test('5. pasta lembrada sem confirmação com homônimo e ZIP com esses mesmos bytes: a ficha antiga não passa a abrir o anexo novo (' + modo + ')', async () => {
  const p = pc({ nuvem: false }), B = outra(p, 'B'), db = await comBanco(p, item('velho', 'doc.txt'));
  fs.writeFileSync(path.join(p.DATA, 'nuvem-saiu.json'), JSON.stringify({ pastas: [B] })); p.naNuvem('doc.txt', 'NOVO', B);
  const s = await servidor(p.DATA), zip = await zipCom({ ...db, items: [item('novo', 'doc.txt')], trash: [] }, { 'doc.txt': 'NOVO' });
  for (let i = 0; i < 2; i++) await importa(s, modo, zip);
  assert.ok(!temAqui(p, 'doc.txt')); const f = anexosDe(banco(p), 'novo'); assert.equal(le(p, f[0]), 'NOVO'); assert.equal(fs.readdirSync(p.ANX).filter((x) => /doc\.txt$/.test(x)).length, 1, 'repetir não duplica');
  if (modo === 'juntar') { assert.deepEqual(anexosDe(banco(p), 'velho'), ['doc.txt']); assert.equal(await abre(s, 'doc.txt'), 404); }
  await s.fim();
});
for (const modo of ['juntar', 'restaurar']) test('5. nem a origem ligada à ficha, com os mesmos bytes, deixa o ZIP gravar no nome: a edição que ainda vai baixar continua sendo a que abre (' + modo + ')', async () => {
  const p = pc({ nuvem: true }), db = await comBanco(p, item('meu', 'doc.txt')); p.naNuvem('doc.txt', 'ORIGINAL');
  const s = await servidor(p.DATA), zip = await zipCom({ ...db, items: [item('meu', 'doc.txt')], trash: [] }, { 'doc.txt': 'ORIGINAL' });
  for (let i = 0; i < 2; i++) await importa(s, modo, zip);
  assert.ok(!temAqui(p, 'doc.txt')); p.naNuvem('doc.txt', 'EDITADO'); assert.equal(await abre(s, 'doc.txt') , modo === 'juntar' ? 'EDITADO' : 404);
  const L = fs.readdirSync(p.ANX).filter((x) => /^tv-.*doc\.txt$/.test(x)); assert.equal(L.length, 1); assert.equal(le(p, L[0]), 'ORIGINAL');
  await s.fim();
});
for (const on of [true, false]) test('6. abrir o app com a pasta no ar antes de o PDF editado baixar: o nome fica guardado e a edição abre quando chega (sincronização ' + (on ? 'ligada)' : 'desligada)'), async () => {
  const p = pc({ nuvem: true, on }); await comBanco(p);
  const it = banco(p).items.find((i) => i.attachments.some((a) => a.pack && /\.pdf$/i.test(a.file))), pdf = it.attachments.find((a) => a.pack && /\.pdf$/i.test(a.file));
  fs.renameSync(path.join(p.ANX, pdf.file), path.join(p.dir, 'guardado.pdf'));
  for (let i = 0; i < 2; i++) { const s = await servidor(p.DATA); await s.fim(); assert.ok(!temAqui(p, pdf.file), 'o original tomou o nome'); }
  const L = banco(p).items.find((i) => i.id === it.id).attachments, lado = L.filter((a) => a.packLado && a.pack === pdf.pack);
  assert.equal(L.find((a) => a.id === pdf.id).file, pdf.file); assert.equal(lado.length, 1, 'o original entra ao lado, uma vez'); assert.match(lado[0].name, /\(original\)\.pdf$/); assert.ok(temAqui(p, lado[0].file));
  p.naNuvem(pdf.file, 'EDITADO'); const s = await servidor(p.DATA);
  if (on) assert.equal(await abre(s, pdf.file), 'EDITADO');
  else { await s.api('POST', '/api/saida-nuvem', json({ trazerTodos: true })); await espera(s); assert.equal(le(p, pdf.file), 'EDITADO'); }
  await s.fim();
});
test('6. o original tirado pela pessoa não volta; sem pasta antiga, a cura de sempre continua', async () => {
  const p = pc({ nuvem: true }); await comBanco(p); const pdf = banco(p).items.flatMap((i) => i.attachments).find((a) => a.pack && /\.pdf$/i.test(a.file));
  fs.renameSync(path.join(p.ANX, pdf.file), path.join(p.dir, 'guardado.pdf')); await (await servidor(p.DATA)).fim();
  const db = banco(p); for (const i of db.items) i.attachments = i.attachments.filter((a) => !a.packLado); poe(p, db); await (await servidor(p.DATA)).fim();
  assert.ok(!banco(p).items.some((i) => i.attachments.some((a) => a.packLado)));
  const q = pc({ nuvem: false }); await comBanco(q); const g = banco(q).items.flatMap((i) => i.attachments).find((a) => a.pack && /\.pdf$/i.test(a.file));
  fs.renameSync(path.join(q.ANX, g.file), path.join(q.dir, 'guardado.pdf')); await (await servidor(q.DATA)).fim(); assert.ok(temAqui(q, g.file)); assert.ok(!banco(q).items.some((i) => i.attachments.some((a) => a.packLado)));
});
test('6. pacote: cópia cortada e versão nova também não mexem no anexo enquanto há outra origem possível', async () => {
  for (const caso of ['cortado', 'versao']) for (const nuvem of [true, false]) {
    const p = pc({ nuvem }); await comBanco(p); const db = banco(p), a = db.items.flatMap((i) => i.attachments).find((x) => x.pack && /\.pdf$/i.test(x.file)), f = path.join(p.ANX, a.file), inteiro = fs.readFileSync(f);
    if (caso === 'cortado') fs.writeFileSync(f, inteiro.subarray(0, 1));
    else { fs.writeFileSync(f, 'GUIA DE ANTES'); Object.assign(a, { packH: 'antes', packSHA: crypto.createHash('sha256').update('GUIA DE ANTES').digest('hex'), packV: '0.0.1' }); }
    poe(p, db); const antes = fs.readFileSync(f); await (await servidor(p.DATA)).fim();
    const L = banco(p).items.flatMap((i) => i.attachments).filter((x) => x.pack === a.pack), eu = L.find((x) => x.id === a.id);
    if (nuvem) { assert.equal(eu.file, a.file); assert.deepEqual(fs.readFileSync(f), antes); assert.equal(L.filter((x) => x.packLado).length, 1); await (await servidor(p.DATA)).fim(); assert.equal(banco(p).items.flatMap((i) => i.attachments).filter((x) => x.pack === a.pack).length, 2); }
    else { assert.equal(L.length, 1); assert.deepEqual(fs.readFileSync(path.join(p.ANX, eu.file)), inteiro); }
  }
});

for (const modo of ['json', 'zip', 'juntar-json', 'juntar-zip']) test('7. quem chega sem os bytes citando o nome de OUTRA ficha daqui não abre o arquivo dela (' + modo + ')', async () => {
  for (const onde of ['nuvem', 'aqui']) {
    const p = pc({ nuvem: true }), db = await comBanco(p, item('velho', 'doc.txt')); if (onde === 'nuvem') p.naNuvem('doc.txt', 'VELHO'); else p.aqui('doc.txt', 'VELHO');
    const s = await servidor(p.DATA), vem = { ...db, items: [item('novo', 'doc.txt')], trash: [] };
    for (let i = 0; i < 2; i++) {
      if (modo === 'json') await restauraJson(s, vem);
      else await importa(s, /juntar/.test(modo) ? 'juntar' : 'restaurar', /json/.test(modo) ? json(vem) : await zipCom(vem, {}));
    }
    const f = anexosDe(banco(p), 'novo'); assert.equal(f.length, 1); assert.match(f[0], /^tv-falta-[0-9a-f]{12}-doc\.txt$/); assert.notEqual(await abre(s, f[0]), 'VELHO');
    if (/juntar/.test(modo)) { assert.equal(banco(p).items.filter((i) => i.attachments.some((a) => /doc\.txt$/.test(a.file))).length, 2, 'repetir não duplica'); assert.equal(await abre(s, 'doc.txt'), 'VELHO'); }
    await s.fim();
  }
});
const imp = (t) => { const b = Buffer.from(t); return EXP.crc32(b).toString(16) + ':' + b.length; };
// os registros como a versão atual os baixa: com a impressão (CRC e tamanho) dos anexos. Na versão anterior não havia, e vai sem
const comProva = (db, o) => (JN.comExtras ? JN.comExtras(db, { conteudo: new Map(Object.entries(o).map(([n, t]) => [n, imp(t)])), versoes: new Map() }) : db);
test('7. sem prova (backup da 2.30), o mesmo nome na mesma ficha não é dado como o mesmo arquivo', async () => {
  for (const modo of ['json', 'juntar']) {
    const p = pc({ nuvem: true }), db = await comBanco(p, item('meu', 'doc.txt')); p.naNuvem('doc.txt', 'MEU');
    const s = await servidor(p.DATA), vem = { ...db, items: [item('meu', 'doc.txt'), item('copia', 'doc.txt')], trash: [] };
    if (modo === 'json') await restauraJson(s, vem); else await importa(s, 'juntar', json(vem));
    assert.match(anexosDe(banco(p), 'copia')[0], /^tv-falta-/); assert.equal(await abre(s, anexosDe(banco(p), 'copia')[0]), 404);
    if (modo === 'juntar') { assert.deepEqual(anexosDe(banco(p), 'meu'), ['doc.txt']); assert.equal(await abre(s, 'doc.txt'), 'MEU'); } else assert.match(anexosDe(banco(p), 'meu')[0], /^tv-falta-/);
    await s.fim();
  }
});
test('7. a mesma ficha, e a duplicada dela, continuam com o arquivo de sempre', async () => {
  for (const modo of ['json', 'juntar']) {
    const p = pc({ nuvem: true }), db = await comBanco(p, item('meu', 'doc.txt')); p.naNuvem('doc.txt', 'MEU');
    const s = await servidor(p.DATA), vem = { ...db, items: [item('meu', 'doc.txt'), item('copia', 'doc.txt')], trash: [] }, prova = comProva(vem, { 'doc.txt': 'MEU' });
    if (modo === 'json') await restauraJson(s, prova); else await importa(s, 'juntar', json(prova));
    for (const id of ['meu', 'copia']) assert.deepEqual(anexosDe(banco(p), id), ['doc.txt']); assert.equal(await abre(s, 'doc.txt'), 'MEU'); await s.fim();
  }
});
test('7. ficha que só está numa cópia já guardada em _antigos continua sendo a mesma ficha', async () => {
  const p = pc({ nuvem: true }), db = await comBanco(p, item('copia', 'doc.txt')); p.aqui('doc.txt', 'MEU');
  fs.mkdirSync(path.join(p.DATA, 'backups', '_antigos')); fs.writeFileSync(path.join(p.DATA, 'backups', '_antigos', 'db-2020-01-01.json'), JSON.stringify({ items: [item('meu', 'doc.txt')], trash: [] }));
  const s = await servidor(p.DATA); await restauraJson(s, comProva({ ...db, items: [item('meu', 'doc.txt')], trash: [] }, { 'doc.txt': 'MEU' })); assert.deepEqual(anexosDe(banco(p), 'meu'), ['doc.txt']); await s.fim();
});
test('7. quem espera num nome próprio recebe o arquivo certo quando a pessoa confirma a pasta', async () => {
  const p = pc({ nuvem: true }), B = outra(p, 'B'), db = await comBanco(p, item('velho', 'doc.txt')); p.naNuvem('doc.txt', 'VELHO'); p.naNuvem('doc.txt', 'DO OUTRO', B);
  fs.writeFileSync(path.join(p.DATA, 'nuvem-saiu.json'), JSON.stringify({ pastas: [B] }));
  const s = await servidor(p.DATA); await importa(s, 'juntar', json({ ...db, items: [item('novo', 'doc.txt')], trash: [] }));
  const f = anexosDe(banco(p), 'novo')[0], o = (await s.api('GET', '/api/saida-nuvem')).j.origens.find((x) => x.pasta === B); assert.deepEqual(o.arquivos.map((x) => x.arquivo), [f]);
  await s.api('POST', '/api/saida-nuvem', json({ confirmarOrigem: B, arquivos: [f] })); await espera(s);
  assert.equal(le(p, f), 'DO OUTRO'); assert.equal(le(p, 'doc.txt'), 'VELHO'); await s.fim();
});
for (const modo of ['json', 'zip', 'juntar']) test('7. nome desconhecido aqui e sem os bytes não é ligado a um homônimo da pasta antiga até a pessoa confirmar (' + modo + ')', async () => {
  const p = pc({ nuvem: true }), db = await comBanco(p); p.naNuvem('doc.txt', 'HOMONIMO'); const vem = { ...db, items: [...db.items, item('novo', 'doc.txt')] }, s = await servidor(p.DATA);
  if (modo === 'json') await restauraJson(s, vem); else if (modo === 'zip') await importa(s, 'restaurar', await zipCom(vem, {})); else await importa(s, 'juntar', json(vem));
  const n = anexosDe(banco(p), 'novo')[0]; assert.match(n, /^tv-falta-[0-9a-f]{12}-doc\.txt$/); // sem prova, espera num nome só dele
  for (const x of [n, 'doc.txt']) assert.equal(await abre(s, x), 404); await s.api('POST', '/api/saida-nuvem', json({ trazerTodos: true })); await espera(s); assert.ok(!temAqui(p, n)); assert.ok(!temAqui(p, 'doc.txt'));
  await s.api('POST', '/api/saida-nuvem', json({ confirmarOrigem: p.SYNC, arquivos: [n] })); await espera(s); assert.equal(le(p, n), 'HOMONIMO'); await s.fim();
});
test('7. PC que nunca sincronizou: o guia que veio por registro sem os bytes não é refeito no nome do outro PC', async () => {
  const p = pc({ nuvem: false }), db = await comBanco(p), it = JSON.parse(JSON.stringify(db.items.find((i) => i.attachments.some((a) => a.pack && /\.pdf$/i.test(a.file))))), a = it.attachments.find((x) => x.pack && /\.pdf$/i.test(x.file)); a.file = 'dooutro-' + a.file;
  let s = await servidor(p.DATA); await restauraJson(s, { ...db, items: [it], trash: [] }); await s.fim(); s = await servidor(p.DATA); assert.ok(!temAqui(p, a.file));
  assert.equal(banco(p).items[0].attachments.filter((x) => x.packLado).length >= 1, true); await s.fim();
});

for (const quem of ['versão da ficha', 'cópia estragada', 'banco estragado', 'rascunho', 'Lixeira']) test('8. nome citado só por ' + quem + ' também fica reservado', async () => {
  const p = pc({ nuvem: false }), db = await comBanco(p), velho = item('velho', 'doc.txt'), g = (n, t) => { fs.mkdirSync(path.dirname(path.join(p.DATA, n)), { recursive: true }); fs.writeFileSync(path.join(p.DATA, n), t); };
  if (quem === 'versão da ficha') g('versoes/item-velho.json', JSON.stringify([{ em: 1, dados: velho }]));
  if (quem === 'cópia estragada') g('backups/antes-de-restaurar-5.json', JSON.stringify({ items: [velho] }, null, 1).slice(0, -3));
  if (quem === 'banco estragado') g('db.corrompido-5.json', JSON.stringify({ items: [{ id: 'q', rascunho: JSON.stringify(velho) }] }).slice(0, -3));
  if (quem === 'rascunho') poe(p, { ...db, items: [...db.items, { ...item('velho'), rascunho: JSON.stringify(velho) }] });
  if (quem === 'Lixeira') poe(p, { ...db, trash: [{ kind: 'item', at: Date.now(), data: velho }] });
  const s = await servidor(p.DATA); await importa(s, 'juntar', await zipCom({ ...db, items: [item('novo', 'doc.txt')], trash: [] }, { 'doc.txt': 'NOVO' }));
  assert.ok(!temAqui(p, 'doc.txt')); assert.equal(le(p, anexosDe(banco(p), 'novo')[0]), 'NOVO'); await s.fim();
});
test('8. o ZIP não grava num nome que outra ficha do próprio ZIP cita sem trazer o arquivo', async () => {
  const p = pc({ nuvem: false }), db = await comBanco(p, item('velho', 'doc.txt')), crc = EXP.crc32(Buffer.from('NOVO')).toString(16).padStart(8, '0'), tv = 'tv-' + crc + '-doc.txt';
  const s = await servidor(p.DATA); await importa(s, 'restaurar', await zipCom({ ...db, items: [item('novo', 'doc.txt'), item('terceira', tv)], trash: [] }, { 'doc.txt': 'NOVO' }));
  assert.equal(le(p, anexosDe(banco(p), 'novo')[0]), 'NOVO'); assert.equal(await abre(s, anexosDe(banco(p), 'terceira')[0]), 404); await s.fim();
});
test('8. arquivo novo enviado e arquivos de pacote nunca usam nome existente ou citado', async () => {
  const p = pc({ nuvem: false }); await comBanco(p); const s = await servidor(p.DATA), antes = new Map(fs.readdirSync(p.ANX).map((f) => [f, fs.statSync(path.join(p.ANX, f)).size])), nomes = new Set();
  for (let i = 0; i < 5; i++) { const r = await s.api('POST', '/api/attach?name=doc.txt', Buffer.from('E' + i), 'text/plain'); assert.equal(r.s, 200); nomes.add(r.j.file); assert.equal(le(p, r.j.file), 'E' + i); }
  assert.equal(nomes.size, 5); for (const [f, t] of antes) assert.equal(fs.statSync(path.join(p.ANX, f)).size, t); assert.ok(!fs.readdirSync(p.ANX).some((f) => /\.part$/.test(f))); await s.fim();
});
test('8. resgate: só a origem ligada à ficha grava no nome, mesmo com a configuração antiga perdida', async () => {
  const p = pc({ items: [item('i', 'doc.txt')] }), B = outra(p, 'B'); p.s.marcarDeOutro(['doc.txt']); p.s.lembrarPasta(B); p.naNuvem('doc.txt', 'CERTO', B); p.s.confirmarOrigem(B, ['doc.txt']); await p.espera();
  fs.renameSync(path.join(p.ANX, 'doc.txt'), path.join(p.dir, 'saiu')); fs.writeFileSync(path.join(p.DATA, 'nuvem-saiu.json'), JSON.stringify({ ...ficha(p), pastas: [] })); p.naNuvem('doc.txt', 'HOMONIMO');
  assert.deepEqual(await p.s.trazerUm('doc.txt'), { ok: true }); assert.equal(le(p, 'doc.txt'), 'CERTO');
});
test('8. ficha nuvem-saiu.json estragada não vira ficha vazia: nada é ligado pelo nome e o que havia fica guardado', async () => {
  const p = pc({ items: [item('i', 'doc.txt')] }); p.naNuvem('doc.txt', 'HOMONIMO'); fs.writeFileSync(path.join(p.DATA, 'nuvem-saiu.json'), '{"deOutro":["doc.txt"');
  assert.ok(!p.s.achar('doc.txt').arq); p.s.visto(); assert.ok(!p.s.achar('doc.txt').arq); assert.equal(p.s.origem('doc.txt'), 'esperar');
  assert.ok(fs.readdirSync(p.DATA).some((f) => /^nuvem-saiu\.estragado-/.test(f)));
  p.s.confirmarOrigem(p.SYNC, ['doc.txt']); await p.espera(); assert.equal(le(p, 'doc.txt'), 'HOMONIMO');
});
test('8. Juntar num PC sem pasta e pasta achada depois: o nome trazido continua esperando a confirmação', async () => {
  const p = pc({ nuvem: false, items: [item('i', 'doc.txt')] }); p.s.marcarDeOutro(['doc.txt']); fs.writeFileSync(path.join(p.DATA, 'nuvem.json'), JSON.stringify({ id: 'x', on: true, pasta: p.NUV })); p.naNuvem('doc.txt', 'HOMONIMO');
  const s = saida(p.DATA, { readDB: () => ({ db: p.db }), ANX: p.ANX, citados: JN.citados, nomeReal: JN.nomeReal, nomeSeguro: EXP.nomeSeguro, gravar: (f, t) => fs.writeFileSync(f, t), drives: () => [], livre: () => null, marcaInternet() {}, listas: LISTAS });
  assert.equal(s.achar('doc.txt').motivo, 'origem');
});

// ---------- mesmo nome na mesma ficha não prova o mesmo conteúdo ----------
const baixa = async (s, rota) => { const r = await s.api('GET', rota); assert.equal(r.s, 200, r.b.toString().slice(0, 200)); return r.b; };
const grava = async (s, rota, corpo) => { const r = await s.api('POST', rota, json(corpo)); assert.equal(r.s, 200, r.b.toString().slice(0, 200)); return r.j; };
const daFicha = (p, id) => banco(p).items.filter((i) => i.id === id || (i.trazido && i.title.startsWith('Item ' + id)));
async function doisPCs(A, B) { // a mesma ficha nos dois, cada um com o seu conteúdo em doc.txt
  const a = pc({ nuvem: false }), db = await comBanco(a, item('x', 'doc.txt')); a.aqui('doc.txt', A);
  const b = pc({ nuvem: false }); await comBanco(b); poe(b, { ...db, items: [...db.items, item('x', 'doc.txt')] }); b.aqui('doc.txt', B);
  return { a, b, dbA: banco(a) };
}
for (const veio of ['zip sem os bytes', 'json', 'myloot']) for (const modo of ['juntar', 'restaurar']) for (const texto of ['igual', 'editado']) {
  test(`9. duas edições do mesmo anexo na mesma ficha: a que chega sem os bytes fica pendente e não abre a daqui (${veio}, ${modo}, texto ${texto})`, async () => {
    const { a, b, dbA } = await doisPCs('EDICAO A', 'EDICAO B');
    if (texto === 'editado') { for (const i of dbA.items) if (i.id === 'x') { i.title = 'Item x de A'; i.updated = Date.now() + 1000; } poe(a, dbA); }
    const sa = await servidor(a.DATA); let arq;
    if (veio === 'json') arq = await baixa(sa, '/api/backup');
    else if (veio === 'myloot') { const r = await sa.api('POST', '/api/backup/senha', json({ senha: 'segredo1' })); assert.equal(r.s, 200); arq = r.b; }
    else arq = await zipCom(dbA, Object.fromEntries(fs.readdirSync(a.ANX).filter((f) => f !== 'doc.txt').map((f) => [f, fs.readFileSync(path.join(a.ANX, f))])));
    await sa.fim(); const s = await servidor(b.DATA);
    for (let i = 0; i < 2; i++) {
      if (veio === 'zip sem os bytes') await importa(s, modo, arq);
      else if (modo === 'restaurar') await grava(s, '/api/restore', veio === 'json' ? JSON.parse(arq) : { cripto: JSON.parse(arq), senha: 'segredo1' });
      else await importa(s, 'juntar', veio === 'json' ? arq : json({ cripto: JSON.parse(arq), senha: 'segredo1' }));
    }
    const L = daFicha(b, 'x'), nomes = L.flatMap((i) => i.attachments.map((x) => x.file));
    assert.equal(le(b, 'doc.txt'), 'EDICAO B', 'o arquivo daqui continua'); assert.equal(new Set(nomes).size, modo === 'juntar' ? 2 : 1, 'repetir não duplica: ' + nomes);
    for (const i of L) if (modo === 'restaurar' || i.trazido) for (const x of i.attachments) assert.notEqual(await abre(s, x.file), 'EDICAO B', 'a ficha de A abriu a edição de B');
    if (modo === 'juntar') assert.deepEqual(anexosDe(banco(b), 'x'), ['doc.txt']);
    // quem sabe que é o mesmo resolve com um clique: entra uma cópia, e o daqui não muda
    const pend = nomes.find((n) => n !== 'doc.txt'), o = (await s.api('GET', '/api/saida-nuvem')).j.origens.find((x) => x.aqui);
    assert.deepEqual(o.arquivos.map((x) => x.arquivo), [pend]); await grava(s, '/api/saida-nuvem', { confirmarOrigem: o.pasta, arquivos: [pend] }); await espera(s);
    assert.equal(await abre(s, pend), 'EDICAO B'); assert.equal(le(b, 'doc.txt'), 'EDICAO B'); await s.fim();
  });
}
for (const modo of ['juntar', 'restaurar']) test('9. caso comum: nada editado, o backup só dos registros não deixa nenhum anexo pendente (' + modo + ')', async () => {
  const { a, b } = await doisPCs('IGUAL', 'IGUAL'), extra = banco(b); // guias com o nome de A também em B, como em quem já restaurou um backup completo
  for (const f of fs.readdirSync(a.ANX)) fs.copyFileSync(path.join(a.ANX, f), path.join(b.ANX, f)); poe(b, extra);
  const sa = await servidor(a.DATA), arq = await baixa(sa, '/api/backup'); await sa.fim(); const s = await servidor(b.DATA);
  if (modo === 'juntar') { await importa(s, 'juntar', arq); } else assert.equal((await grava(s, '/api/restore', JSON.parse(arq))).pendentes, 0);
  assert.deepEqual(daFicha(b, 'x').flatMap((i) => i.attachments.map((x) => x.file)), ['doc.txt']); assert.equal(await abre(s, 'doc.txt'), 'IGUAL');
  assert.ok(!banco(b).items.some((i) => (i.attachments || []).some((x) => /^tv-/.test(x.file)))); assert.ok(!JSON.stringify(banco(b)).includes('myloot-extras')); await s.fim();
});
test('9. backup antigo sem prova no Juntar: as duas referências ficam, a de lá espera e o anexo é dito na prévia', async () => {
  const { b, dbA } = await doisPCs('EDICAO A', 'EDICAO B'), s = await servidor(b.DATA), v = await s.api('POST', '/api/trazer/previa', json(dbA));
  assert.equal(v.s, 200); const n = v.j.r.semConferir.find((x) => /-doc\.txt$/.test(x)); assert.match(n, /^tv-falta-[0-9a-f]{12}-doc\.txt$/); await grava(s, '/api/trazer/juntar', { id: v.j.id });
  const L = daFicha(b, 'x').flatMap((i) => i.attachments.map((x) => x.file)); assert.deepEqual(L.slice().sort(), ['doc.txt', n].sort());
  assert.equal(await abre(s, 'doc.txt'), 'EDICAO B'); assert.equal(await abre(s, n), 404);
  await importa(s, 'juntar', json(dbA)); assert.equal(daFicha(b, 'x').length, 2, 'repetir não duplica'); await s.fim();
});
test('9. duas edições que chegam de dois backups nunca esperam no mesmo nome', async () => {
  const { a, b } = await doisPCs('EDICAO 1', 'EDICAO B'), L = [];
  for (const t of ['EDICAO 1', 'EDICAO 2']) { a.aqui('doc.txt', t); const sa = await servidor(a.DATA); L.push(await baixa(sa, '/api/backup')); await sa.fim(); }
  const s = await servidor(b.DATA); for (const arq of [...L, ...L]) await importa(s, 'juntar', arq);
  const nomes = daFicha(b, 'x').flatMap((i) => i.attachments.map((x) => x.file)); assert.equal(nomes.length, 3, String(nomes)); assert.equal(new Set(nomes).size, 3); await s.fim();
});

test('9. guia de pacote (cada PC com o seu nome) editado no outro computador: o backup só dos registros não engole a edição', async () => {
  const a = pc({ nuvem: false }), b = pc({ nuvem: false }); await comBanco(a); await comBanco(b); const g = (p) => banco(p).items.flatMap((i) => i.attachments).find((x) => x.pack && /\.pdf$/i.test(x.file));
  const mesmoId = banco(b), alvo = banco(a).items.find((i) => i.attachments.some((x) => x.id === g(a).id)), dela = mesmoId.items.find((i) => i.attachments.some((x) => x.pack === g(a).pack)); dela.id = alvo.id; poe(b, mesmoId);
  a.aqui(g(a).file, 'GUIA EDITADO EM A, COM OUTRO TAMANHO'); const sa = await servidor(a.DATA), arq = await baixa(sa, '/api/backup'); await sa.fim();
  const s = await servidor(b.DATA); await importa(s, 'juntar', arq); const L = banco(b).items.filter((i) => i.attachments.some((x) => x.pack === g(a).pack));
  assert.ok(L.some((i) => i.id === alvo.id)); assert.ok(L.some((i) => i.id !== alvo.id && i.attachments.some((x) => x.file.endsWith(g(a).file))), 'a edição de A fica à vista, pendente'); await s.fim();
});

// ---------- histórico de versões das fichas ----------
const hist = (p, nome) => { try { return JSON.parse(fs.readFileSync(path.join(p.DATA, 'versoes', nome), 'utf8')); } catch (_) { return []; } };
const poeHist = (p, nome, L) => { fs.mkdirSync(path.join(p.DATA, 'versoes'), { recursive: true }); fs.writeFileSync(path.join(p.DATA, 'versoes', nome), typeof L === 'string' ? L : JSON.stringify(L)); };
for (const veio of ['zip', 'json', 'myloot']) for (const modo of ['juntar', 'restaurar']) test(`10. o histórico das fichas vai no backup e se junta ao daqui, com os anexos (${veio}, ${modo})`, async () => {
  const { a, b, dbA } = await doisPCs('MESMO', 'MESMO'); poe(a, { ...dbA, clients: [...dbA.clients, { id: 'c1', nome: 'Cliente' }] });
  a.aqui('so-versao.txt', 'DA VERSAO DE A'); a.aqui('v.txt', 'V DE A'); b.aqui('v.txt', 'V DE B');
  poeHist(a, 'item-x.json', [{ em: 200, dados: { ...item('x', 'so-versao.txt', 'v.txt'), title: 'A antigo' } }, { em: 100, dados: { ...item('x'), title: 'comum' } }]);
  poeHist(a, 'client-c1.json', [{ em: 50, dados: { id: 'c1', nome: 'Cliente velho' } }]);
  const meu = [{ em: 300, dados: { ...item('x', 'v.txt'), title: 'B antigo' } }, { em: 100, dados: { ...item('x'), title: 'comum' } }]; poeHist(b, 'item-x.json', meu);
  for (const f of ['segredos.json', 'conexoes.json', 'nuvem.json']) fs.writeFileSync(path.join(a.DATA, f), JSON.stringify({ segredo: 'NAO-PODE-SAIR' }));
  const sa = await servidor(a.DATA); let arq;
  if (veio === 'zip') arq = await baixa(sa, '/api/backup/completo'); else if (veio === 'json') arq = await baixa(sa, '/api/backup');
  else arq = (await sa.api('POST', '/api/backup/senha', json({ senha: 'segredo1' }))).b;
  for (const f of ['segredos.json', 'conexoes.json', 'nuvem.json', 'NAO-PODE-SAIR']) assert.ok(!arq.includes(f), f + ' saiu no backup');
  await sa.fim(); const s = await servidor(b.DATA);
  for (let i = 0; i < 2; i++) {
    if (veio === 'zip') await importa(s, modo, arq);
    else if (modo === 'restaurar') await grava(s, '/api/restore', veio === 'json' ? JSON.parse(arq) : { cripto: JSON.parse(arq), senha: 'segredo1' });
    else await importa(s, 'juntar', veio === 'json' ? arq : json({ cripto: JSON.parse(arq), senha: 'segredo1' }));
  }
  const L = (await s.api('GET', '/api/versoes?tipo=item&id=x')).j.versoes;
  assert.deepEqual(L.map((v) => v.dados.title), ['B antigo', 'A antigo', 'comum'], 'os dois históricos, sem repetir');
  for (const v of meu) assert.ok(L.some((x) => JSON.stringify(x.dados) === JSON.stringify(v.dados)), 'versão daqui preservada'); assert.equal(await abre(s, 'v.txt'), 'V DE B');
  assert.deepEqual(hist(b, 'client-c1.json').map((v) => v.dados.nome), ['Cliente velho']);
  const [so, v] = L[1].dados.attachments.map((x) => x.file);
  if (veio === 'zip') { assert.equal(await abre(s, so), 'DA VERSAO DE A'); assert.equal(await abre(s, v), 'V DE A'); }
  else assert.notEqual(await abre(s, v), 'V DE B', 'a versão de A não abre o arquivo de B');
  await s.fim();
});
test('10. anexo que só uma versão antiga cita e só está na pasta antiga entra no ZIP; histórico trazido não sai pelo limite', async () => {
  const p = pc({ nuvem: true, on: false }); await comBanco(p, item('x')); p.naNuvem('antigo.txt', 'ANTIGO');
  poeHist(p, 'item-x.json', [...Array(12)].map((_, i) => ({ em: 100 - i, trazido: true, dados: { ...item('x', ...(i ? [] : ['antigo.txt'])), title: 'trazida ' + i } })));
  const s = await servidor(p.DATA), z = await baixa(s, '/api/backup/completo'); assert.ok(z.includes('anexos/antigo.txt')); assert.ok(z.includes('versoes/item-x.json'));
  for (let i = 0; i < 12; i++) await grava(s, '/api/versoes', { tipo: 'item', id: 'x', dados: { id: 'x', title: 'daqui ' + i } });
  const L = hist(p, 'item-x.json'); assert.equal(L.filter((v) => v.trazido).length, 12); assert.equal(L.filter((v) => !v.trazido).length, 10); await s.fim();
});
test('10. histórico daqui que não abre não é trocado: fica guardado ao lado', async () => {
  const { a, b } = await doisPCs('M', 'M'); poeHist(a, 'item-x.json', [{ em: 1, dados: item('x') }]); poeHist(b, 'item-x.json', '[{"em":1,"dados":{"title":"EST');
  const sa = await servidor(a.DATA), arq = await baixa(sa, '/api/backup'); await sa.fim(); const s = await servidor(b.DATA); await grava(s, '/api/restore', JSON.parse(arq));
  const g = fs.readdirSync(path.join(b.DATA, 'versoes')).find((f) => /\.estragado-/.test(f)); assert.ok(g); assert.match(fs.readFileSync(path.join(b.DATA, 'versoes', g), 'utf8'), /EST$/); assert.equal(hist(b, 'item-x.json').length, 1); await s.fim();
});
test('10. Juntar: a ficha que entra ao lado leva o histórico dela, e a daqui fica com os dois', async () => {
  const { a, b, dbA } = await doisPCs('M', 'M'); for (const i of dbA.items) if (i.id === 'x') i.title = 'Item x de A'; poe(a, dbA);
  poeHist(a, 'item-x.json', [{ em: 5, dados: { ...item('x'), title: 'velha de A' } }]); const sa = await servidor(a.DATA), z = await baixa(sa, '/api/backup/completo'); await sa.fim();
  const s = await servidor(b.DATA); await importa(s, 'juntar', z); const ao = daFicha(b, 'x').find((i) => i.trazido); assert.ok(ao);
  assert.deepEqual(hist(b, 'item-' + ao.id + '.json').map((v) => v.dados.title), ['velha de A']); assert.equal(hist(b, 'item-' + ao.id + '.json')[0].dados.id, ao.id); assert.deepEqual(hist(b, 'item-x.json').map((v) => v.dados.title), ['velha de A']); await s.fim();
});

// ---------- sincronização desligada ----------
test('11. com a sincronização desligada, o ZIP leva o anexo da pasta antiga que o resgate copiaria', async () => {
  const p = pc({ items: [item('i1', 'doc.txt')], on: false }); p.naNuvem('doc.txt', 'DA NUVEM');
  const z = await p.zip(); assert.equal(z.txt['anexos/doc.txt'], 'DA NUVEM'); assert.deepEqual(z.faltaram, []); assert.ok(!temAqui(p, 'doc.txt'));
  p.s.trazerTodos(); await p.espera(); assert.equal(le(p, 'doc.txt'), 'DA NUVEM');
});
test('11. o que não é conhecido continua fora do ZIP com a sincronização desligada (nome que veio de outro computador)', async () => {
  const p = pc({ items: [item('i1', 'doc.txt')], on: false }); p.naNuvem('doc.txt', 'HOMONIMO'); p.s.marcarDeOutro(['doc.txt']);
  const z = await p.zip(); assert.ok(!z.txt['anexos/doc.txt']); assert.equal(z.faltaram.length, 1);
});
