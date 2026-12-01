'use strict';
const fs = require('fs');
const { arquivoReal } = require('./arquivos');

// Percorre os cabeçalhos das caixas ISO BMFF sem carregar o conteúdo do vídeo.
function inspecionar(dir) {
  const arquivo = arquivoReal(dir, 'saida.mp4');
  if (!arquivo) return null;
  let fd;
  try {
    fd = fs.openSync(arquivo, 'r');
    const stat = fs.fstatSync(fd), h = Buffer.alloc(32);
    let caixas = 0, moov = false, midia = false, duracao = null;
    function caixa(pos, fim) {
      if (++caixas > 100000 || fim - pos < 8 || fs.readSync(fd, h, 0, 8, pos) !== 8) return null;
      let tamanho = h.readUInt32BE(), cab = 8;
      const tipo = h.toString('latin1', 4, 8);
      if (tamanho === 1) {
        if (fim - pos < 16 || fs.readSync(fd, h, 0, 8, pos + 8) !== 8) return null;
        tamanho = Number(h.readBigUInt64BE()); cab = 16;
      } else if (!tamanho) tamanho = fim - pos;
      if (tamanho < cab || tamanho > fim - pos) return null;
      return { tipo, dados: pos + cab, fim: pos + tamanho };
    }
    for (let pos = 0; pos < stat.size;) {
      const c = caixa(pos, stat.size);
      if (!c || (!pos && c.tipo !== 'ftyp')) return null;
      if (c.tipo === 'mdat' && c.fim > c.dados) midia = true;
      if (c.tipo === 'moov') {
        for (let sub = c.dados; sub < c.fim;) {
          const m = caixa(sub, c.fim);
          if (!m) return null;
          if (m.tipo === 'mvhd') {
            const n = Math.min(h.length, m.fim - m.dados);
            if (fs.readSync(fd, h, 0, n, m.dados) !== n) return null;
            const longa = h[0] === 1;
            if (n < (longa ? 32 : 20) || h[0] > 1) return null;
            const escala = h.readUInt32BE(longa ? 20 : 12);
            const ticks = longa ? h.readBigUInt64BE(24) : BigInt(h.readUInt32BE(16));
            if (escala && ticks > 0n && ticks !== (longa ? 0xffffffffffffffffn : 0xffffffffn)) duracao = Number(ticks) / escala;
            moov = true;
          }
          sub = m.fim;
        }
      }
      pos = c.fim;
    }
    const fim = fs.statSync(arquivo);
    if (!moov || !midia || fim.size !== stat.size || fim.mtimeMs !== stat.mtimeMs) return null;
    return { arquivo, tamanho: stat.size, mtime: stat.mtimeMs, duracao };
  } catch (_) { return null; }
  finally { if (fd !== undefined) fs.closeSync(fd); }
}
module.exports = { inspecionar, ESTABILIDADE: 350 };
