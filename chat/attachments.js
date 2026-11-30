'use strict';
const fs = require('fs');
const path = require('path');
const { pipeline } = require('stream/promises');
const { WIN, ehUuid, novoId, caminhoReal, chaveCaminho, falha } = require('./util');

const MAX = 100 * 1024 * 1024;
const TEMP = '.upload';
const BIN = 'application/octet-stream';
const imagens = {
  '.png': ['image/png', (b) => b.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'))],
  '.jpg': ['image/jpeg', (b) => b[0] === 255 && b[1] === 216 && b[2] === 255],
  '.gif': ['image/gif', (b) => /^GIF8[79]a$/.test(b.toString('ascii', 0, 6))],
  '.webp': ['image/webp', (b) => b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP'],
};
imagens['.jpeg'] = imagens['.jpg'];
function limparNome(v) {
  let nome = v.normalize('NFKC').split(/[\\/]/).pop().replace(/[<>:"|?*%\p{C}\p{Zl}\p{Zp}]/gu, '_').trim().replace(/^[. ]+|[. ]+$/g, '');
  const sufixo = path.extname(nome);
  const ext = Array.from(sufixo).slice(0, 16).join('');
  const chars = Array.from(sufixo ? nome.slice(0, -sufixo.length) : nome).slice(0, 80);
  while (Buffer.byteLength(chars.join('') + ext) > 180) chars.pop();
  nome = (chars.join('').trimEnd() + ext).replace(/[. ]+$/g, '');
  if (!nome) nome = 'arquivo';
  if (/^(?:con|prn|aux|nul|com\d|lpt\d|conin\$|conout\$) *(?:\.|$)|^(?:claude(?:\.local)?|agents)\.md$/i.test(nome)) nome = 'arquivo-' + nome;
  return nome;
}
// o prefixo dos nomes reservados entra depois do corte: repete até o nome não mudar mais, senão um nome comprido não abriria de novo
function nomeSeguro(v) {
  if (typeof v !== 'string' || !v.trim()) falha(400, 'invalid_attachment', 'Dê um nome ao arquivo.');
  let nome = limparNome(v);
  for (let x; (x = limparNome(nome)) !== nome;) nome = x;
  return nome;
}
const DO_SISTEMA = /^(?:\.ds_store|\._.*|desktop\.ini|thumbs\.db)$/i;
// o que o sistema ou o programa de sincronização deixa na pasta não torna o anexo ilegível
function nomeGuardado(dir) {
  const nomes = fs.readdirSync(dir), seus = nomes.length > 1 ? nomes.filter((x) => !DO_SISTEMA.test(x)) : nomes;
  if (seus.length !== 1 || seus[0] !== nomeSeguro(seus[0])) throw new Error('Nome inseguro.');
  return seus[0];
}
function pasta(dir, criar) {
  if (criar) {
    try { fs.mkdirSync(dir, { mode: 0o700 }); } catch (e) { if (e.code !== 'EEXIST') throw e; }
  }
  if (!fs.lstatSync(dir).isDirectory() || chaveCaminho(caminhoReal(dir)) !== chaveCaminho(dir)) throw new Error('Pasta de anexos insegura.');
}
const mesma = (a, b) => a.dev === b.dev && a.ino === b.ino;
const info = (id, name, size, type) => ({ id, name, size, type });

module.exports = function createAttachments(storeDir, exigeDono, max = MAX) {
  const raiz = path.join(storeDir, 'anexos');
  function reserva(id) {
    pasta(storeDir);
    pasta(raiz, true);
    const dir = path.join(raiz, id);
    fs.mkdirSync(dir, { mode: 0o700 });
    pasta(dir);
    return dir;
  }
  async function salvar(req, v) {
    const name = nomeSeguro(v);
    if (Number(req.headers['content-length']) > max) falha(413, 'too_large', 'O anexo passa de 100 MB.');
    const id = novoId();
    let dir, arq, size = 0;
    try {
      exigeDono();
      dir = reserva(id);
      const temp = path.join(dir, TEMP);
      arq = await fs.promises.open(temp, 'wx', 0o600);
      pasta(dir);
      for await (const chunk of req.iterator({ destroyOnReturn: false })) {
        size += chunk.length;
        if (size > max) falha(413, 'too_large', 'O anexo passa de 100 MB.');
        await arq.writeFile(chunk);
      }
      if (!req.complete) falha(400, 'invalid_attachment', 'O envio foi interrompido.');
      await arq.chmod(0o400);
      await arq.sync();
      const stat = await arq.stat({ bigint: true });
      await arq.close(); arq = null;
      exigeDono();
      pasta(dir);
      const antes = fs.lstatSync(temp, { bigint: true });
      if (!antes.isFile() || antes.nlink !== 1n || !mesma(antes, stat)) throw new Error('Envio mudou no disco.');
      fs.renameSync(temp, path.join(dir, name));
      return detalhar(id).meta;
    } catch (e) {
      // envio que não terminou: devolve o espaço em disco; o arquivo temporário fica vazio
      if (arq) { await arq.truncate(0).catch(() => {}); await arq.close().catch(() => {}); }
      if (e.status) throw e;
      if (req.aborted) falha(400, 'invalid_attachment', 'O envio foi interrompido.', true);
      falha(503, 'disk_error', 'Não consegui gravar o anexo. Confira o espaço e tente de novo.', true);
    }
  }
  // Abre primeiro e só usa o descritor se for o mesmo arquivo regular conferido no caminho.
  function abrir(id) {
    const indisponivel = () => falha(404, 'attachment_missing', 'Não achei esse anexo neste computador.');
    if (!ehUuid(id)) indisponivel();
    let fd;
    try {
      const dir = path.join(raiz, id);
      pasta(storeDir); pasta(raiz); pasta(dir);
      const name = nomeGuardado(dir), arquivo = path.join(dir, name), antes = fs.lstatSync(arquivo, { bigint: true });
      if (!antes.isFile() || antes.nlink !== 1n || antes.size > BigInt(max)) throw new Error('Arquivo inseguro.');
      fd = fs.openSync(arquivo, fs.constants.O_RDONLY | (WIN ? 0 : fs.constants.O_NOFOLLOW));
      const st = fs.fstatSync(fd, { bigint: true });
      pasta(dir);
      if (!st.isFile() || st.nlink !== 1n || !mesma(st, antes) || st.size !== antes.size ||
          chaveCaminho(caminhoReal(arquivo)) !== chaveCaminho(arquivo)) throw new Error('Arquivo mudou no disco.');
      const tamanho = Number(st.size), prefixo = Buffer.alloc(12);
      const lido = fs.readSync(fd, prefixo, 0, prefixo.length, 0);
      const img = imagens[path.extname(name).toLowerCase()];
      const type = img?.[1](prefixo.subarray(0, lido)) ? img[0] : BIN;
      const marca = [st.dev, st.ino, st.mtimeNs, st.ctimeNs].join(':');
      return { fd, path: arquivo, dir, marca, meta: info(id, name, tamanho, type) };
    } catch (_) {
      if (fd !== undefined) fs.closeSync(fd);
      return indisponivel();
    }
  }
  function detalhar(id) {
    const { fd, ...anexo } = abrir(id);
    fs.closeSync(fd);
    return anexo;
  }
  async function servir(res, id) {
    const { fd, meta } = abrir(id);
    const inline = meta.type.startsWith('image/');
    const src = fs.createReadStream(null, { fd, start: 0, end: Math.max(0, meta.size - 1) });
    res.writeHead(200, { 'Content-Type': meta.type, 'Content-Length': meta.size,
      'Content-Disposition': (inline ? 'inline' : 'attachment') + "; filename*=UTF-8''" + encodeURIComponent(meta.name).replace(/['()*]/g, (c) => '%' + c.charCodeAt(0).toString(16)),
      'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Cross-Origin-Resource-Policy': 'same-origin',
      'Content-Security-Policy': "default-src 'none'; sandbox" });
    try { await pipeline(src, res); } catch (_) { res.destroy(); }
  }
  return { salvar, detalhar, servir, raiz };
};
