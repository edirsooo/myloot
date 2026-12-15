'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const net = require('node:net');
const cp = require('node:child_process');
const { criarAmbiente, RAIZ } = require('./apoio');
const leve = require(path.join(RAIZ, '_ferramentas', 'teste_leve.js'));

const livre = () => new Promise((ok) => {
  const s = net.createServer();
  s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => ok(p)); });
});

test('Lote 0: foto dos totais atuais de um banco antigo (referência de preservação)', () => {
  const bancoAntigo = {
    clients: [{ id: 'c1', nome: 'Cliente Alpha', status: 'ativo' }],
    fin: [
      { id: 'f1', tipo: 'entrada', desc: 'Projeto Site', valor: 1500.5, data: '2026-12-05', pago: true, pagoEm: '2026-12-05', client: 'c1', cat: 'Serviço / cliente' },
      { id: 'f2', tipo: 'entrada', desc: 'Parcela 2', valor: 499.5, data: '2026-12-20', pago: false, pagoEm: '', client: 'c1', cat: 'Serviço / cliente', serie: 's1', parc: '2/2' },
      { id: 'f3', tipo: 'saida', desc: 'Adobe', valor: 120.25, data: '2026-12-10', pago: true, pagoEm: '2026-12-10', cat: 'Ferramentas e assinaturas', forma: 'Cartão' },
      { id: 'f4', tipo: 'saida', desc: 'Contador', valor: 300.0, data: '2026-12-28', pago: false, pagoEm: '', cat: 'Impostos e taxas', forma: 'PIX' },
      // Versão alternativa do f2 não deve somar nos totais
      { id: 'tv-f2', versaoDe: 'f2', tipo: 'entrada', desc: 'Parcela 2 (outro)', valor: 9999, data: '2026-12-20', pago: true, pagoEm: '2026-12-20', client: 'c1' },
    ],
  };

  const { M } = criarAmbiente(bancoAntigo, { today: '2026-12-15' });
  const r = M.finResumo(M.db.fin);
  assert.deepEqual(JSON.parse(JSON.stringify(r)), {
    rec: 1500.5,
    pag: 120.25,
    aRec: 499.5,
    aPag: 300,
    saldo: 1380.25,
    prev: 1579.75,
  });

  const hoje = M.finHoje().map((f) => f.id);
  assert.deepEqual(hoje, []);

  const { M: M2 } = criarAmbiente(bancoAntigo, { today: '2026-12-21' });
  assert.deepEqual(M2.finHoje().map((f) => f.id), ['f2']);
});

test('Lote 0: server.js normaliza f.pago booleano e string "false" vira false (sem contar como pago)', async (t) => {
  const rodada = fs.mkdtempSync(path.join(os.tmpdir(), 'myloot-fin-l0-'));
  leve.preparar(__dirname, rodada);
  const app = leve.copiar(path.join(rodada, 'app'), RAIZ);
  const dados = path.join(rodada, 'dados');
  fs.mkdirSync(dados, { recursive: true });
  fs.writeFileSync(path.join(dados, 'db.json'), JSON.stringify({
    version: 3,
    fin: [
      { id: 'p-str-false', tipo: 'saida', desc: 'Conta falsa', valor: 100, data: '2026-12-10', pago: 'false' },
      { id: 'p-str-true', tipo: 'saida', desc: 'Conta paga', valor: 50, data: '2026-12-10', pago: 'true' },
      { id: 'p-bool-false', tipo: 'entrada', desc: 'Receber', valor: 200, data: '2026-12-10', pago: false },
    ],
  }));

  const porta = await livre();
  const proc = cp.spawn(process.execPath, [path.join(app, 'server.js')], {
    cwd: app,
    env: { ...process.env, MYLOOT_PORT: String(porta), MYLOOT_DATA: dados, MYLOOT_SEM_AVISO: '1' },
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
  });
  t.after(() => { if (proc.exitCode === null) proc.kill(); });

  for (let i = 0; i < 60; i++) {
    try {
      const r = await fetch(`http://127.0.0.1:${porta}/api/ping`);
      if (r.ok) break;
    } catch (_) {}
    await new Promise((ok) => setTimeout(ok, 80));
  }
  const resp = await fetch(`http://127.0.0.1:${porta}/api/db`, { headers: { 'X-MyLoot': '1' } });
  assert.equal(resp.status, 200);
  const db = await resp.json();
  const mapa = new Map(db.fin.map((f) => [f.id, f.pago]));
  assert.equal(mapa.get('p-str-false'), false);
  assert.equal(mapa.get('p-str-true'), true);
  assert.equal(mapa.get('p-bool-false'), false);
});
