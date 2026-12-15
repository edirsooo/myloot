'use strict';
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const RAIZ = path.resolve(__dirname, '../..');

function criarAmbiente(dbInicial, opts = {}) {
  const storage = () => {
    const map = new Map();
    return {
      getItem: (k) => (map.has(k) ? map.get(k) : null),
      setItem: (k, v) => map.set(k, String(v)),
      removeItem: (k) => map.delete(k),
      clear: () => map.clear(),
      get length() { return map.size; },
      key: (i) => [...map.keys()][i] ?? null,
    };
  };
  const listeners = {};
  const makeEl = (tag = 'div') => ({
    tagName: tag.toUpperCase(),
    id: '',
    className: '',
    hidden: false,
    innerHTML: '',
    textContent: '',
    value: '',
    checked: false,
    disabled: false,
    style: { setProperty() {}, removeProperty() {} },
    dataset: {},
    classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
    children: [],
    parentElement: null,
    isConnected: true,
    appendChild(c) { c.parentElement = this; this.children.push(c); return c; },
    remove() {},
    focus() {},
    blur() {},
    click() { if (typeof this.onclick === 'function') this.onclick({ target: this }); },
    querySelector: () => null,
    querySelectorAll: () => [],
    closest: () => null,
    addEventListener() {},
    removeEventListener() {},
    setAttribute() {},
    removeAttribute() {},
    getAttribute: () => null,
    dispatchEvent() {},
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 0, height: 0 }),
  });

  const ls = storage();
  const ss = storage();
  const doc = {
    hidden: false,
    activeElement: null,
    documentElement: { dataset: { visual: opts.visual || 'voxel' } },
    body: Object.assign(makeEl('body'), { classList: { add() {}, remove() {}, toggle() {}, contains: () => false } }),
    createElement: (t) => makeEl(t),
    getElementById: () => null,
    querySelector: () => makeEl('div'),
    querySelectorAll: () => [],
    addEventListener(ev, fn) { (listeners[ev] || (listeners[ev] = [])).push(fn); },
    removeEventListener() {},
  };

  let dbAtual = JSON.parse(JSON.stringify(Object.assign({
    version: 3,
    settings: { finFiltros: [], finCartoes: [], theme: 'dark', gamify: false },
    categories: [], items: [], tasks: [], trash: [], clients: [], opps: [], fin: [], cartoes: [],
    habits: [], goals: [], tools: [], cliCols: [], pastas: [],
    itemStatus: [], taskPrios: [], finCats: [], finFormas: [], toolGroups: [],
    homeWidgets: [], itemTypes: [], taskLists: [], cliCampos: [],
    game: { xp: 0, log: {}, streak: { last: '', count: 0 }, achievements: {}, counters: {}, goalDays: 0 },
  }, dbInicial || {})));

  const ctx = {
    console,
    Date: opts.FakeDate || Date,
    Math, JSON, Number, String, Boolean, Array, Object, Map, Set, RegExp, Error, Promise,
    parseInt, parseFloat, isFinite, isNaN, encodeURIComponent, decodeURIComponent,
    setTimeout, clearTimeout, setInterval: () => 1, clearInterval() {},
    URL: { createObjectURL: () => 'blob:mock', revokeObjectURL() {} },
    Blob: class Blob { constructor(p) { this.parts = p; } },
    Event: class Event { constructor(t, o) { this.type = t; this.bubbles = !!(o && o.bubbles); } },
    DOMParser: class DOMParser { parseFromString(s) { return { body: { textContent: s } }; } },
    SFX: { play() {} },
    FX: { burst() {}, float() {}, rain() {} },
    Icone: () => '',
    localStorage: ls,
    sessionStorage: ss,
    document: doc,
    innerWidth: 1280,
    innerHeight: 800,
    addEventListener(ev, fn) { (listeners['win:' + ev] || (listeners['win:' + ev] = [])).push(fn); },
    fetch: async (url, init = {}) => {
      if (url === '/api/db' && (!init.method || init.method === 'GET')) {
        return { ok: true, status: 200, headers: { get: () => 'rev-1' }, json: async () => JSON.parse(JSON.stringify(dbAtual)) };
      }
      if (url === '/api/db' && init.method === 'PUT') {
        dbAtual = JSON.parse(init.body);
        return { ok: true, status: 200, headers: { get: () => 'rev-2' }, json: async () => ({ ok: true, rev: 'rev-2' }) };
      }
      if (url === '/api/rev') {
        return { ok: true, status: 200, headers: { get: () => 'rev-1' }, json: async () => ({ rev: 'rev-1' }) };
      }
      return { ok: true, status: 200, headers: { get: () => '' }, json: async () => ({}) };
    },
  };
  ctx.window = ctx;
  ctx.self = ctx;
  ctx.globalThis = ctx;

  vm.createContext(ctx);
  for (const rel of ['public/versoes.js', 'public/fin_calc.js', 'public/core.js', 'public/opcoes.js', 'public/financeiro.js']) {
    const code = fs.readFileSync(path.join(RAIZ, rel), 'utf8');
    vm.runInContext(code, ctx, { filename: rel });
  }
  const M = ctx.M;
  M.db = dbAtual;
  M.render = () => {};
  M.toast = () => {};
  M.save = () => {};
  M.modalOpen = () => false;
  M.closeModal = () => {};
  M.uiIc = (_, fb = '') => fb;
  M.hint = () => '';
  if (opts.today) M.today = () => opts.today;
  if (opts.comClientes) {
    vm.runInContext(fs.readFileSync(path.join(RAIZ, 'public/clientes.js'), 'utf8'), ctx, { filename: 'public/clientes.js' });
  }
  if (opts.comHistorico) {
    vm.runInContext(fs.readFileSync(path.join(RAIZ, 'public/historico.js'), 'utf8'), ctx, { filename: 'public/historico.js' });
  }
  return { ctx, M, doc, listeners, getServerDb: () => dbAtual };
}

module.exports = { criarAmbiente, RAIZ };
