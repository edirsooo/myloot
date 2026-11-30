'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { lista, atual, paleta, proprios, fonte, nivel } = require('../public/temas');

function luminosidade(hex) {
  assert.match(hex, /^#[0-9a-f]{6}$/);
  const n = parseInt(hex.slice(1), 16);
  return [n >> 16, (n >> 8) & 255, n & 255].reduce((soma, canal, i) => {
    const v = canal / 255;
    return soma + [.2126, .7152, .0722][i] * (v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4);
  }, 0);
}

function medir(p, textos, fundos, limite, caso) {
  for (const texto of textos) {
    for (const fundo of fundos) {
      const x = luminosidade(p[texto]), y = luminosidade(p[fundo]);
      const razao = (Math.max(x, y) + .05) / (Math.min(x, y) + .05);
      assert.ok(razao >= limite, caso + ' ' + texto + ' / ' + fundo + ' ' + p[texto] + ' / ' + p[fundo] + ': ' + razao.toFixed(3));
    }
  }
}

function conferir(temas) {
  let combinacoes = 0;
  for (const t of temas) for (const visual of ['voxel', 'modern']) {
    for (const modo of ['dark', 'light']) for (const nivel of [80, 100, 140]) {
      const p = paleta(t, visual, modo, nivel);
      const caso = [t.id, t.claro, t.escuro, visual, modo, nivel].join(' ');
      if (t.id === 'loot' && visual === 'voxel' && nivel === 100) {
        assert.deepEqual(p, {});
      } else if (visual === 'modern') {
        const surfaces = ['--surface-app', '--surface-side', '--surface-panel', '--surface-pop', '--surface-inset', '--hero-a', '--hero-b'];
        const estados = [...surfaces, '--selected', '--hover', '--pressed', '--second-bg'];
        medir(p, ['--ink', '--ink-muted', '--ink-hint', '--accent-ink', '--second-ink'], estados, 4.5, caso);
        medir(p, ['--action-ink'], ['--action', '--action-hover'], 4.5, caso);
        medir(p, ['--focus', '--control-edge'], estados, 3, caso);
        medir(p, ['--action-edge', '--second'], surfaces, 3, caso);
        assert.equal(new Set(['--surface-app', '--surface-side', '--surface-panel', '--surface-inset'].map((v) => p[v])).size, 4, caso);
        assert.notEqual(p['--accent-ink'], p['--second-ink'], caso);
      } else {
        const fundos = ['--bg', '--bg2', '--panel', '--panel2', '--accent-soft', '--violet-soft'];
        medir(p, ['--text', '--dim', '--faint', '--accent', '--accent2', '--violet', '--violet2'], fundos, 4.5, caso);
        medir(p, ['--on-accent'], ['--accent', '--accent-hi'], 4.5, caso);
        medir(p, ['--tema-foco', '--edge2'], fundos, 3, caso);
        p.branco = '#ffffff';
        medir(p, ['branco'], ['--tema-violeta-topo', '--tema-violeta-base'], 4.5, caso);
      }
      combinacoes++;
    }
  }
  assert.equal(combinacoes, temas.length * 12);
}

test('oito temas prontos nos dois estilos, modos e três níveis (96 combinações)', () => {
  conferir(lista);
  for (const id of ['loot', 'ouro']) {
    const p = paleta(id, 'modern', 'light', 100);
    assert.ok(luminosidade(p['--action-ink']) < .05);
    const canais = p['--action'].slice(1).match(/../g).map((v) => parseInt(v, 16));
    assert.ok(canais[0] >= 180 && canais[0] > canais[1] && canais[1] > canais[2], p['--action']);
  }
});

test('200 temas próprios e 6 extremos (2.472 combinações)', () => {
  let estado = 0x9133e8;
  const sorteio = () => {
    estado = (Math.imul(1664525, estado) + 1013904223) >>> 0;
    return '#' + (estado >>> 8).toString(16).padStart(6, '0');
  };
  const temas = Array.from({ length: 200 }, (_, i) => ({
    id: 'tema-' + i, claro: sorteio(), escuro: sorteio(),
  }));
  for (const c of ['#000000', '#ffffff', '#ffff00', '#00ffff', '#ff0000', '#0000ff']) {
    temas.push({ id: 'extremo', claro: c, escuro: c });
  }
  conferir(temas);
});

test('preferências ausentes, valores inválidos e limite de 12 temas próprios', () => {
  const temasProprios = [
    null, { ...lista[0] }, { id: 'erro', nome: 'Cor inválida', claro: 'white', escuro: '#123456' },
    { id: 'erro2', nome: '   ', claro: '#123456', escuro: '#123456' },
    { id: 'erro3;', nome: 'Identificador inválido', claro: '#123456', escuro: '#123456' },
    ...Array.from({ length: 13 }, (_, i) => ({ id: 'proprio-' + i, nome: ' Tema ' + i + ' ', claro: '#123456', escuro: '#abcdef' })),
  ];
  const s = { corClaro: 'proprio-0', corEscuro: 'erro', temasProprios };
  const antes = JSON.stringify(s);
  assert.equal(atual('light', s).nome, 'Tema 0');
  assert.equal(atual('dark', s).id, 'loot');
  assert.equal(atual('dark', { ...s, corEscuro: 'proprio-12' }).id, 'loot');
  assert.equal(proprios(s).length, 12);
  assert.equal(proprios({ temasProprios: {} }).length, 0);
  assert.deepEqual(paleta('invalido', 'voxel', 'dark', null), {});
  assert.deepEqual(paleta({ claro: '#f00' }, 'modern', 'dark', 999), paleta('loot', 'modern', 'dark', 100));
  for (const v of [null, '100', [], 79, 141, Infinity]) assert.equal(nivel(v), 100);
  assert.equal(fonte('serif'), 'padrao');
  assert.equal(fonte('leitura'), 'leitura');
  assert.equal(JSON.stringify(s), antes);
});

test('temas criados em duas telas ficam os dois; o apagado continua apagado', () => {
  const fonteCore = require('node:fs').readFileSync(require('node:path').join(__dirname, '../public/core.js'), 'utf8');
  const trecho = fonteCore.slice(fonteCore.indexOf('const chave = (k, o)'), fonteCore.indexOf('async function lerServidor'));
  const juntar = new Function('const J = JSON.stringify;' + trecho.replace(/^\s*const J = .*$/m, '') + '; return juntar;')();
  const t = (id, nome = id) => ({ id, nome, claro: '#112233', escuro: '#aabbcc' });
  const cena = (b, l, s) => { const L = { settings: l }; juntar({ settings: b }, L, { settings: s }); return L.settings; };
  const ids = (s) => s.temasProprios.map((x) => x.id).sort();
  assert.deepEqual(ids(cena({}, { temasProprios: [t('a')] }, { temasProprios: [t('b')] })), ['a', 'b']);
  assert.deepEqual(ids(cena({ temasProprios: [t('x')] }, { temasProprios: [t('a')] }, { temasProprios: [t('x'), t('b')] })), ['a', 'b']);
  const m = cena({ temasProprios: [t('x')] }, { temasProprios: [{ ...t('x'), nome: 'daqui' }] }, { temasProprios: [{ ...t('x'), claro: '#000000' }] });
  assert.deepEqual(m.temasProprios, [{ id: 'x', nome: 'daqui', claro: '#000000', escuro: '#aabbcc' }]);
  assert.deepEqual(cena({}, { temasProprios: [null, t('a')] }, { temasProprios: [t('b')] }).temasProprios.filter(Boolean).map((x) => x.id).sort(), ['a', 'b']);
  // apagado aqui e mudado lá (e o contrário): fica o mudado
  const mudado = { ...t('x'), claro: '#000000' };
  assert.deepEqual(cena({ temasProprios: [t('x')] }, { temasProprios: [] }, { temasProprios: [mudado] }).temasProprios, [mudado]);
  assert.deepEqual(cena({ temasProprios: [t('x')] }, { temasProprios: [mudado] }, { temasProprios: [] }).temasProprios, [mudado]);
  // a mesma cor mudada nas duas telas: ficam as duas
  const c = cena({ temasProprios: [t('x')] }, { temasProprios: [mudado] }, { temasProprios: [{ ...t('x'), claro: '#ffffff' }] }).temasProprios;
  assert.deepEqual(c.map((x) => x.claro), ['#000000', '#ffffff']);
  // só apagado lá
  assert.deepEqual(ids(cena({ temasProprios: [t('x'), t('y')] }, { temasProprios: [t('x'), t('y'), t('a')] }, { temasProprios: [t('y')] })), ['a', 'y']);
});

test('trazer do outro computador soma os temas próprios sem trocar os daqui', () => {
  const { juntar } = require('../juntar');
  const t = (id, claro = '#112233') => ({ id, nome: id, claro, escuro: '#aabbcc' });
  const traz = (aqui, la) => { const r = juntar({ settings: aqui, trash: [] }, { settings: la, trash: [] }, { trocas: new Map(), crcV: () => null, prova: () => null, hoje: '2026-01-01' }); return (r.db || r).settings; };
  const s = traz({ temasProprios: [t('a')] }, { temasProprios: [t('a', '#000000'), t('b')], corClaro: 'a', corEscuro: 'sumiu' });
  assert.equal(s.temasProprios.length, 3);
  assert.deepEqual(s.temasProprios[0], t('a'));
  assert.equal(s.corClaro, s.temasProprios[1].id);
  assert.equal('corEscuro' in s, false);
  assert.equal(traz(s, { temasProprios: [t('a', '#000000'), t('b')] }).temasProprios.length, 3);
  const treze = Array.from({ length: 13 }, (_, i) => t('m' + i));
  assert.equal(traz({}, { temasProprios: treze }).temasProprios.length, 13);
  assert.equal(traz({ temasProprios: {} }, { temasProprios: [t('b')] }).temasProprios.length, 1);
  assert.equal(traz({ corClaro: 'mata' }, { corClaro: 'ouro' }).corClaro, 'mata');
});
