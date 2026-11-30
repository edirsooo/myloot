'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const MAX_FRAME = 2 * 1024 * 1024;
const revNome = (rev) => 'rev-' + String(rev).padStart(3, '0');
const id = (prefixo) => prefixo + '-' + crypto.randomBytes(12).toString('hex');
const sha = (buf) => crypto.createHash('sha256').update(buf).digest('hex');
const esperaRename = new Int32Array(new SharedArrayBuffer(4));
function atomico(arquivo, dados) {
  const temporario = arquivo + '.' + id('tmp');
  fs.writeFileSync(temporario, dados, { flag: 'wx' });
  for (let n = 0; ; n++) {
    try { fs.renameSync(temporario, arquivo); return; }
    catch (e) {
      if (process.platform !== 'win32' || n >= 10 || !['EPERM', 'EBUSY', 'EACCES'].includes(e.code)) throw e;
      // No Windows, a leitura concorrente pode manter o nome em uso por alguns milissegundos.
      Atomics.wait(esperaRename, 0, 0, 15);
    }
  }
}
const jsonAtomico = (arquivo, dados) => atomico(arquivo, JSON.stringify(dados, null, 2));
function ler(arquivo, max = 8 * 1024 * 1024) {
  try {
    if (fs.statSync(arquivo).size <= max) return JSON.parse(fs.readFileSync(arquivo, 'utf8'));
  } catch (_) {}
  return null;
}
function quadroMime(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 24 || buf.length > MAX_FRAME) return '';
  if (buf[0] === 255 && buf[1] === 216 && buf[2] === 255 && buf.readUInt16BE(buf.length - 2) === 0xffd9) return 'image/jpeg';
  if (buf.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex')) && buf.subarray(-12).equals(Buffer.from('0000000049454e44ae426082', 'hex'))) return 'image/png';
  if (buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP' && buf.readUInt32LE(4) + 8 === buf.length) return 'image/webp';
  return '';
}
function dentro(base, alvo) {
  const rel = path.relative(base, alvo);
  return rel !== '..' && !rel.startsWith('..' + path.sep) && !path.isAbsolute(rel);
}
function arquivoReal(base, caminho) {
  try {
    const raiz = fs.realpathSync(base);
    const real = fs.realpathSync(path.resolve(raiz, caminho));
    if (dentro(raiz, real) && fs.statSync(real).isFile()) return real;
  } catch (_) {}
  return null;
}
function diario(...arquivos) {
  const pedidos = new Map();
  for (const arquivo of arquivos) {
    try {
      for (const linha of fs.readFileSync(arquivo, 'utf8').split('\n')) {
        if (!linha) continue;
        try {
          const x = JSON.parse(linha);
          if (x.criadoEm || pedidos.has(x.id)) pedidos.set(x.id, { ...pedidos.get(x.id), ...x });
        } catch (_) {}
      }
    } catch (e) { if (e.code !== 'ENOENT') throw e; }
  }
  return [...pedidos.values()];
}
const acrescentar = (arquivo, dados) => fs.appendFileSync(arquivo, JSON.stringify(dados) + '\n');
module.exports = { MAX_FRAME, revNome, id, sha, atomico, jsonAtomico, ler, quadroMime, arquivoReal, diario, acrescentar, dentro };
