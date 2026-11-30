'use strict';
const fs = require('fs');
const path = require('path');
const os = require('os');
const { sha, dentro } = require('./arquivos');
const { normalizar } = require('./materiais');
function pastaReal(pasta) {
  pasta = normalizar(pasta);
  if (!pasta) return null;
  try {
    if (!path.isAbsolute(pasta) || /^[\\/]{2}/.test(pasta) || path.resolve(pasta) === path.parse(path.resolve(pasta)).root) return null;
    const real = fs.realpathSync(pasta);
    if (real !== path.parse(real).root && fs.statSync(real).isDirectory()) return real;
  } catch (_) {}
  return null;
}
function listar(pasta, extras, estudio) {
  const home = os.homedir();
  const padrao = [['Claude Code', '.claude/skills'], ['Codex', '.codex/skills'], ['Agents', '.agents/skills'], ['Gemini', '.gemini/skills'], ['Antigravity', '.gemini/antigravity/skills']];
  const raizes = [];
  if (pasta) for (const [origem, rel] of padrao) raizes.push(['Projeto · ' + origem, path.join(pasta, rel)]);
  if (estudio) {
    for (const [origem, rel] of padrao) raizes.push(['Estúdio · ' + origem, path.join(estudio, rel)]);
    for (const rel of ['skills', 'skills-fonte', '6 - Sistema/skills-fonte']) raizes.push(['Estúdio', path.join(estudio, rel)]);
  }
  for (const [origem, rel] of padrao) raizes.push([origem, path.join(home, rel)]);
  if (Array.isArray(extras)) for (const p of extras.slice(0, 30)) raizes.push(['Pasta extra', p]);
  const resultado = new Map();
  const componentes = (s) => s.trim().replace(/^(['"])(.*)\1$/, '$2');
  for (const [origem, candidato] of raizes) {
    const base = pastaReal(candidato);
    if (!base) continue;
    const incluir = (dir, nivel) => {
      for (const e of fs.readdirSync(dir, { withFileTypes: true }).slice(0, 1000)) {
        const entrada = path.join(dir, e.name);
        try { // atalho quebrado ou pasta sem permissão não interrompe as outras skills
        if (e.name !== 'SKILL.md') {
          if (nivel < 4 && e.isDirectory()) incluir(entrada, nivel + 1);
          continue;
        }
        const caminho = fs.realpathSync(entrada);
        if (!dentro(base, caminho) || resultado.has(caminho) || !fs.statSync(caminho).isFile()) continue;
        const fd = fs.openSync(caminho, 'r'), buf = Buffer.alloc(8192);
        let n;
        try { n = fs.readSync(fd, buf, 0, buf.length, 0); } finally { fs.closeSync(fd); }
        const fm = /^---\r?\n([\s\S]*?)\r?\n---/.exec(buf.toString('utf8', 0, n))?.[1] || '';
        const nome = componentes(/^name:\s*([^\r\n]+)/m.exec(fm)?.[1] || path.basename(dir));
        const descricao = componentes(/^description:[ \t]*(?:[>|]-?\r?\n[ \t]+)?([^\r\n]*)/m.exec(fm)?.[1] || '');
        resultado.set(caminho, { id: sha(caminho).slice(0, 20), nome, descricao, origem, caminho, ehVideo: /v[ií]deo|edi[cç][aã]o|motion|render|roteiro|capa|ffmpeg|carrossel/i.test(nome + ' ' + descricao) });
        } catch (_) {}
      }
    };
    try { incluir(base, 0); } catch (_) {}
  }
  return [...resultado.values()].sort((a, b) => Number(b.ehVideo) - Number(a.ehVideo) || a.nome.localeCompare(b.nome, 'pt-BR'));
}
module.exports = { listar, pastaReal };
