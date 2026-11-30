// Chat da aba IA: acha as pastas de perfil que o Claude Code e o Codex já usam neste computador, para avisar quando há mais de uma conta.
// Só olha nomes na pasta pessoal (".claude*" e ".codex*") e as pastas herdadas do ambiente. Pasta que não parece perfil nunca é consultada
// (a consulta grava cache nela), atalho não é seguido e nada é criado. A conta fica só como carimbo (HMAC), nunca o e-mail.
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { linha, chaveCaminho, caminhoProibido } = require('./util');

const MAX = 8, JUNTAS = 2, VALE = 5 * 60e3;
const TIPOS = {
  claude: { env: 'CLAUDE_CONFIG_DIR', nome: /^\.claude/, padrao: '.claude', marca: ['.claude.json'] },
  codex: { env: 'CODEX_HOME', nome: /^\.codex/, padrao: '.codex', marca: ['config.toml', 'auth.json'] },
};
const lstat = (p) => { try { return fs.lstatSync(p); } catch (_) { return null; } };
const arquivo = (p) => !!lstat(p)?.isFile();
// pasta comum, sem atalho nela nem no caminho até ela
function pastaComum(p) {
  if (!path.isAbsolute(p) || caminhoProibido(p) || !lstat(p)?.isDirectory()) return null;
  try { const r = fs.realpathSync.native(p); return chaveCaminho(r) === chaveCaminho(p) ? r : null; } catch (_) { return null; }
}

module.exports = function createDescoberta({ contas = module.exports.ambiente, carimbo }) {
  const cache = new Map(); // ferramenta -> { em, chave, lista }
  const rodando = new Map();
  const fila = [];
  let ativas = 0;
  // as duas ferramentas dividem o mesmo limite de consultas ao mesmo tempo
  async function vez(fn) {
    if (ativas >= JUNTAS) await new Promise((ok) => fila.push(ok));
    else ativas++;
    try { return await fn(); } finally { if (fila.length) fila.shift()(); else ativas--; }
  }
  // { dir, padrao, emUso }: só o que já tem cara de perfil
  function candidatos(id) {
    const t = TIPOS[id], a = contas();
    if (!t || !a || !a.home) return [];
    const L = [], vistos = new Set();
    const por = (dir, padrao, emUso) => {
      const k = chaveCaminho(dir);
      if (vistos.has(k) || L.length >= MAX) return;
      vistos.add(k); L.push({ dir, padrao, emUso });
    };
    let home;
    try { home = fs.realpathSync.native(a.home); } catch (_) { return []; }
    const temMarca = (d) => t.marca.some((m) => arquivo(path.join(d, m)));
    const herdada = typeof a.env[t.env] === 'string' ? a.env[t.env].trim() : '';
    const daVez = herdada && pastaComum(herdada);
    if (daVez && temMarca(daVez)) por(daVez, false, true);
    // o ~/.claude padrão guarda o .claude.json fora dele, direto na pasta pessoal
    const padrao = pastaComum(path.join(home, t.padrao));
    if (padrao && (id === 'claude' ? arquivo(path.join(home, '.claude.json')) : temMarca(padrao))) por(padrao, true, !herdada);
    let nomes = [];
    try { nomes = fs.readdirSync(home); } catch (_) {}
    for (const n of nomes.filter((x) => t.nome.test(x) && x !== t.padrao).sort()) {
      const d = pastaComum(path.join(home, n));
      if (d && temMarca(d)) por(d, false, false);
    }
    return L;
  }
  // atual: o que a sondagem normal da ferramenta já respondeu para a pasta em uso (não consulta de novo)
  const examinar = (pr, atual, L) => Promise.all(L.map(async (c) => {
    let r = atual;
    if (!c.emUso) { try { r = await vez(() => pr.sondarPasta(c)); } catch (_) { r = { status: 'broken', conta: '' }; } }
    return { folder: linha(c.dir, 300), inUse: c.emUso, status: r.status, mark: r.conta ? carimbo(r.conta) : null };
  }));
  function detectar(pr, atual, refresh) {
    if (!TIPOS[pr.id] || !pr.sondarPasta || !atual.exe) return Promise.resolve([]);
    const L = candidatos(pr.id), g = cache.get(pr.id);
    const chave = JSON.stringify([L, atual.installationId, atual.status, atual.conta ? carimbo(atual.conta) : '']);
    if (!refresh && g && g.chave === chave && Date.now() - g.em < VALE) return Promise.resolve(g.lista);
    if (!rodando.has(pr.id)) {
      rodando.set(pr.id, examinar(pr, atual, L).then((lista) => { cache.set(pr.id, { em: Date.now(), chave, lista }); return lista; })
        .finally(() => rodando.delete(pr.id)));
    }
    return rodando.get(pr.id);
  }
  const guardada = (id) => cache.get(id)?.lista || null;
  return { candidatos, detectar, guardada };
};
module.exports.ambiente = () => ({ home: os.homedir(), env: process.env });
module.exports.MAX = MAX;
