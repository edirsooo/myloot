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

// O Loot do Voxel mistura o realce por transparência: mede o texto já sobre a mistura.
function conferirLootVoxel(p, modo, nivel, caso) {
  const misto = (cor, fundo) => {
    const k = parseInt(cor.slice(7), 16) / 255;
    return '#' + [1, 3, 5].map((i) => Math.round(parseInt(cor.slice(i, i + 2), 16) * k + parseInt(fundo.slice(i, i + 2), 16) * (1 - k)).toString(16).padStart(2, '0')).join('');
  };
  const q = { ...p, tinta: '#1a0d00', sombra: p['--shadow'].slice(-7) };
  const lisos = ['--bg', '--bg2', '--panel', '--panel2'];
  const fundos = lisos.slice();
  for (const f of lisos) for (const s of ['--accent-soft', '--violet-soft']) { q[f + s] = misto(p[s], p[f]); fundos.push(f + s); }
  medir(q, ['--text', '--dim', '--faint', '--accent2', '--violet2', '--violet'], fundos, 4.5, caso);
  medir(q, ['--green', '--red', '--amber', '--cyan'], lisos, 4.5, caso);
  medir(q, ['tinta'], p['--accent-hi'] ? ['--accent', '--accent-hi'] : ['--accent'], 4.5, caso);
  if (modo === 'dark') medir(q, ['--accent'], fundos, 4.5, caso);
  if (nivel > 100) {
    medir(q, ['--edge2'], fundos, 3, caso);
    medir(q, ['--accent'], lisos, 3, caso);
  }
}

function conferir(temas) {
  let combinacoes = 0;
  for (const t of temas) for (const visual of ['voxel', 'modern']) {
    for (const modo of ['dark', 'light']) for (const nivel of [80, 100, 120, 140]) {
      const p = paleta(t, visual, modo, nivel);
      const caso = [t.id, t.claro, t.escuro, visual, modo, nivel].join(' ');
      if (t.id === 'loot' && visual === 'voxel' && nivel === 100) {
        assert.deepEqual(p, {});
      } else if (t.id === 'loot' && visual === 'voxel') {
        conferirLootVoxel(p, modo, nivel, caso);
      } else if (visual === 'modern') {
        const surfaces = ['--surface-app', '--surface-side', '--surface-panel', '--surface-pop', '--surface-inset', '--hero-a', '--hero-b'];
        const estados = [...surfaces, '--selected', '--hover', '--pressed', '--second-bg'];
        medir(p, ['--ink', '--ink-muted', '--ink-hint', '--accent-ink', '--second-ink'], estados, 4.5, caso);
        medir(p, ['--action-ink'], ['--action', '--action-hover'], 4.5, caso);
        medir(p, ['--focus', ...(nivel >= 100 ? ['--control-edge'] : [])], estados, 3, caso);
        if (nivel !== 100) medir(p, ['--ok', '--warn', '--danger'], estados, 4.5, caso);
        medir(p, ['--action-edge', '--second'], surfaces, 3, caso);
        assert.equal(new Set(['--surface-app', '--surface-side', '--surface-panel', '--surface-inset'].map((v) => p[v])).size, 4, caso);
        assert.notEqual(p['--accent-ink'], p['--second-ink'], caso);
      } else {
        const fundos = ['--bg', '--bg2', '--panel', '--panel2', '--accent-soft', '--violet-soft'];
        medir(p, ['--text', '--dim', '--faint', '--accent', '--accent2', '--violet', '--violet2'], fundos, 4.5, caso);
        medir(p, ['--on-accent'], ['--accent', '--accent-hi'], 4.5, caso);
        medir(p, ['--tema-foco', ...(nivel >= 100 ? ['--edge2'] : [])], fundos, 3, caso);
        if (nivel !== 100) medir(p, ['--green', '--red', '--amber', '--cyan'], fundos.slice(0, 4), 4.5, caso);
        p.branco = '#ffffff';
        medir(p, ['branco'], ['--tema-violeta-topo', '--tema-violeta-base'], 4.5, caso);
      }
      combinacoes++;
    }
  }
  assert.equal(combinacoes, temas.length * 16);
}

test('oito temas prontos nos dois estilos, modos e quatro níveis (128 combinações)', () => {
  conferir(lista);
  for (const id of ['loot', 'ouro']) {
    const p = paleta(id, 'modern', 'light', 100);
    assert.ok(luminosidade(p['--action-ink']) < .05);
    const canais = p['--action'].slice(1).match(/../g).map((v) => parseInt(v, 16));
    assert.ok(canais[0] >= 180 && canais[0] > canais[1] && canais[1] > canais[2], p['--action']);
  }
});

test('200 temas próprios e 6 extremos (3.296 combinações)', () => {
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

test('100% é o visual de sempre em todos os temas', () => {
  const tudo = lista.map((t) => ['voxel', 'modern'].map((v) => ['dark', 'light'].map((m) => paleta(t, v, m, 100))));
  const marca = require('node:crypto').createHash('sha256').update(JSON.stringify(tudo)).digest('hex');
  assert.equal(marca, '5b6dbe8d54656bbf7a6d5bb71e24a10734035955bf342376041efc948fffd49e');
});

test('o contraste do Voxel Loot parte das cores que estão no CSS', () => {
  const pasta = require('node:path').join(__dirname, '../public/');
  const { readFileSync } = require('node:fs');
  const modos = { dark: {}, light: {} };
  for (const nome of ['style', 'skin', 'celular', 'pet', 'voxel-ajustes']) {
    const css = readFileSync(pasta + nome + '.css', 'utf8').replace(/\/\*[^]*?\*\//g, '');
    for (const [, seletor, corpo] of css.matchAll(/(?:^|[}\s])(:root|(?:html:not\(\[data-visual="modern"\]\) )?body\.light)\s*\{([^}]*)\}/g)) {
      const alvo = modos[seletor === ':root' ? 'dark' : 'light'];
      for (const [, c, v] of corpo.matchAll(/(--[\w-]+)\s*:\s*([^;]+)/g)) alvo[c] = v.trim();
    }
  }
  const { LOOT_VOXEL } = require('../public/temas');
  for (const modo of ['dark', 'light']) {
    const css = modo === 'dark' ? modos.dark : { ...modos.dark, ...modos.light };
    const hex = (c) => (c.length === 4 ? '#' + [...c.slice(1)].map((x) => x + x).join('') : c);
    for (const [c, v] of Object.entries(LOOT_VOXEL[modo])) assert.equal(v, hex(css[c]), modo + ' ' + c);
  }
});

const ok = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => { const v = parseInt(hex.slice(i, i + 2), 16) / 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; });
  const l = Math.cbrt(.4122214708 * r + .5363325363 * g + .0514459929 * b), m = Math.cbrt(.2119034982 * r + .6806995451 * g + .1073969566 * b);
  const s = Math.cbrt(.0883024619 * r + .2817188376 * g + .6299787005 * b);
  return [.2104542553 * l + .793617785 * m - .0040720468 * s, 1.9779984951 * l - 2.428592205 * m + .4505937099 * s, .0259040371 * l + .7827717662 * m - .808675766 * s];
};
const dist = (a, b) => Math.hypot(...ok(a).map((x, i) => x - ok(b)[i]));
const razao = (a, b) => { const x = luminosidade(a), y = luminosidade(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); };

test('de 80 a 140 o contraste anda sem degrau, sem trocar o matiz e com diferença visível', () => {
  const { LOOT_VOXEL } = require('../public/temas');
  const temas = [...lista, { id: 'proprio-1', claro: '#0f7b6c', escuro: '#7fe0cf' }, { id: 'proprio-2', claro: '#888888', escuro: '#eeee22' }];
  let passos = 0;
  for (const t of temas) for (const visual of ['voxel', 'modern']) for (const modo of ['dark', 'light']) {
    const loot = t.id === 'loot' && visual === 'voxel';
    const em = (n) => (loot && n === 100 ? LOOT_VOXEL[modo] : paleta(t, visual, modo, n));
    const [bg, painel, texto, linha] = visual === 'modern' ? ['--surface-app', '--surface-panel', '--ink', '--line'] : ['--bg', '--panel', '--text', '--edge'];
    const caso = [t.id, visual, modo].join(' ');
    let antes = em(80);
    for (let n = 81; n <= 140; n++) {
      const p = em(n);
      for (const c of Object.keys(p)) {
        if (!/^#[0-9a-f]{6}$/.test(p[c]) || !/^#[0-9a-f]{6}$/.test(antes[c] || '')) continue;
        // perto do preto, um passo do arredondamento de 8 bits já é maior que isto sem ser visível
        if (Math.max(...[1, 3, 5].map((i) => parseInt(p[c].slice(i, i + 2), 16))) < 12) continue;
        const d = dist(p[c], antes[c]);
        assert.ok(d < .02, caso + ' ' + n + ' ' + c + ' ' + antes[c] + ' → ' + p[c] + ': ' + d.toFixed(4));
      }
      // texto sobre o bloco e contorno do bloco: nunca andam para trás (folga do arredondamento)
      assert.ok(razao(p[texto], p[painel]) >= razao(antes[texto], antes[painel]) - .12, caso + ' texto ' + n);
      assert.ok(razao(p[linha], p[painel]) >= razao(antes[linha], antes[painel]) - .06, caso + ' linha ' + n);
      antes = p;
      passos++;
    }
    const [a, b, c] = [80, 100, 140].map(em);
    assert.ok(razao(a[texto], a[painel]) < razao(b[texto], b[painel]) * .9, caso + ' 80 mais suave');
    assert.ok(razao(c[texto], c[painel]) > razao(b[texto], b[painel]) * 1.02, caso + ' 140 mais forte');
    assert.ok(razao(a[linha], a[painel]) < razao(b[linha], b[painel]) * .97, caso + ' linha 80');
    assert.ok(razao(c[linha], c[painel]) > razao(b[linha], b[painel]) * 1.8, caso + ' linha 140');
    assert.ok(razao(a[bg], a[painel]) < razao(b[bg], b[painel]), caso + ' superfícies mais próximas em 80');
    assert.ok(razao(c[bg], c[painel]) > razao(b[bg], b[painel]), caso + ' superfícies mais marcadas em 140');
    assert.ok(dist(a[linha], c[linha]) > .2 && dist(a[bg], c[bg]) > .04, caso + ' diferença visível');
    for (const [k, v] of Object.entries(b)) {
      if (!/^#[0-9a-f]{6}$/.test(v)) continue;
      const [, x, y] = ok(v);
      if (Math.hypot(x, y) < .03) continue;
      for (const p of [a, c]) {
        const [, x2, y2] = ok(p[k]);
        if (Math.hypot(x2, y2) < .025) continue;
        const giro = Math.abs(Math.atan2(Math.sin(Math.atan2(y2, x2) - Math.atan2(y, x)), Math.cos(Math.atan2(y2, x2) - Math.atan2(y, x)))) * 180 / Math.PI;
        assert.ok(giro < 12, caso + ' matiz ' + k + ' ' + v + ' → ' + p[k] + ': ' + giro.toFixed(1));
      }
    }
  }
  assert.equal(passos, temas.length * 240);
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
