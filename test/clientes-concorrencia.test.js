'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const fonte = fs.readFileSync(path.join(__dirname, '../public/core.js'), 'utf8');
const trecho = fonte.slice(fonte.indexOf('const J ='), fonte.indexOf('async function lerServidor'));

function combinar(inicio, daqui, remoto) {
  const avisos = [];
  const juntar = vm.runInNewContext(trecho + ';juntar', { M: { toast: mensagem => avisos.push(mensagem) } });
  const banco = extra => ({ clients: [{ id: 'cliente', extra }] });
  const local = banco(daqui);
  const ficha = local.clients[0];
  juntar(banco(inicio), local, banco(remoto));
  assert.equal(ficha, local.clients[0]);
  return { campos: { ...ficha.extra }, avisos };
}

test('mantém campos independentes nas duas ordens', () => {
  const primeiro = { nome: 'novo', nota: '' };
  const segundo = { nome: '', nota: 'outra' };
  for (const [local, remoto] of [[primeiro, segundo], [segundo, primeiro]]) {
    assert.deepEqual(combinar({ nome: '', nota: '' }, local, remoto), {
      campos: { nome: 'novo', nota: 'outra' }, avisos: []
    });
  }
});

test('mantém exclusão, campo vazio e inclusão simultânea', () => {
  assert.deepEqual(combinar({ antigo: 'valor', nota: 'valor' },
    { antigo: 'valor', nota: '', novo: 'sim' }, { nota: 'valor' }),
    { campos: { nota: '', novo: 'sim' }, avisos: [] });
  assert.deepEqual(combinar(undefined, { novo: 'um' }, { outro: 'dois' }),
    { campos: { novo: 'um', outro: 'dois' }, avisos: [] });
});

test('avisa somente se o mesmo campo tiver edições divergentes', () => {
  const resultado = combinar({ nome: 'A' }, { nome: 'B' }, { nome: 'C' });
  assert.equal(resultado.campos.nome, 'B');
  assert.equal(resultado.avisos.length, 1);
  assert.equal(combinar({}, { nome: 'B' }, { nome: 'B' }).avisos.length, 0);
});
