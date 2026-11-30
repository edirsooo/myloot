// Chat da aba IA: erros com código, validações e ajudantes comuns.
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const WIN = process.platform === 'win32';

class ChatError extends Error {
  constructor(status, code, message, retryable) { super(message); this.status = status; this.code = code; this.retryable = !!retryable; }
}
const falha = (status, code, message, retryable) => { throw new ChatError(status, code, message, retryable); };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const ehUuid = (v) => typeof v === 'string' && UUID.test(v);
const novoId = () => crypto.randomUUID();
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
const semControle = (s) => String(s == null ? '' : s).replace(/[\x00-\x1f\x7f\u2028\u2029\u202a-\u202e\u2066-\u2069]/g, ' ');
const linha = (s, n) => semControle(s).replace(/\s+/g, ' ').trim().slice(0, n);
const bytes = (s) => Buffer.byteLength(s, 'utf8');
const esforcoPadrao = (niveis, padrao) => niveis.includes('medium') ? 'medium' : niveis.includes(padrao) ? padrao : niveis[0] ?? null;

// mensagens que vêm do programa de fora: sem o nome da pasta pessoal e sem nada que pareça chave
function limpar(s, n = 300) {
  let t = String(s == null ? '' : s).replace(/\x1b\[[0-9;?]*[A-Za-z]/g, '');
  const home = os.homedir();
  if (home) t = t.split(home).join('~').split(home.replace(/\\/g, '/')).join('~');
  t = t.replace(/\b(sk-[\w-]{6,}|Bearer\s+\S+|eyJ[\w-]{10,}\.[\w.-]+)/gi, '(chave oculta)').replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, '(e-mail oculto)');
  return linha(t, n);
}

// grava em .tmp, força o disco e só então troca: queda de energia não deixa arquivo pela metade
function gravarAtomico(f, txt) {
  const tmp = f + '.tmp', fd = fs.openSync(tmp, 'w', 0o600);
  try { fs.writeFileSync(fd, txt); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
  fs.renameSync(tmp, f);
}

// caminho de dispositivo (\\.\, \\?\, CON, /dev…) e de rede direto (\\servidor) não viram pasta de projeto
function caminhoProibido(p) {
  if (WIN) return /^[\\/]{2}/.test(p) || /(^|[\\/])(con|prn|aux|nul|com\d|lpt\d)(\.[^\\/]*)?([\\/]|$)/i.test(p) || p.slice(2).includes(':');
  return /^\/(dev|proc|sys)(\/|$)/.test(p);
}
// caminho sem links; unidade de rede mapeada mantém a letra
function caminhoReal(p) {
  const r = fs.realpathSync.native(p);
  return WIN && /^\\\\/.test(r) ? fs.realpathSync(p) : r;
}
// devolve o caminho real de uma pasta que existe; não lê conteúdo nenhum
function pastaReal(v) {
  if (typeof v !== 'string' || !v.trim() || v.length > 2000 || v.includes('\0')) falha(400, 'invalid_path', 'Escolha uma pasta.');
  const p = v.trim().replace(/^"(.*)"$/, '$1');
  if (!path.isAbsolute(p) || (WIN && !/^[a-z]:[\\/]/i.test(p)) || caminhoProibido(p)) falha(400, 'invalid_path', WIN ? 'Use o caminho completo de uma pasta deste computador, como C:\\Projetos. Pasta de rede precisa virar uma unidade (letra) antes.' : 'Use o caminho completo de uma pasta deste computador.');
  let r;
  try { r = caminhoReal(p); }
  catch (_) { falha(422, 'folder_missing', 'Não achei essa pasta neste computador.'); }
  if (caminhoProibido(r)) falha(400, 'invalid_path', 'Essa pasta não pode ser usada.');
  let st; try { st = fs.statSync(r); } catch (_) { falha(422, 'folder_missing', 'Não consegui abrir essa pasta.'); }
  if (!st.isDirectory()) falha(400, 'invalid_path', 'Esse caminho é um arquivo, não uma pasta.');
  return r;
}
const chaveCaminho = (p) => { const r = path.resolve(p); return WIN ? r.toLowerCase() : r; };
// pasta "física" do trabalho: o topo do repositório Git, quando existe (só olha se .git existe, sem ler)
function topo(cwd) {
  for (let d = cwd; ; d = path.dirname(d)) {
    try { fs.statSync(path.join(d, '.git')); return chaveCaminho(d); } catch (_) {}
    if (path.dirname(d) === d) return chaveCaminho(cwd);
  }
}
const contem = (a, b) => a === b || b.startsWith(a.endsWith(path.sep) ? a : a + path.sep);

const ESCONDIDO = /[\p{Cc}\p{Cf}\p{Cs}\p{Co}\p{Cn}\p{Zl}\p{Zp}\u034f\u115f\u1160\u17b4\u17b5\u3164\uffa0\u{e0100}-\u{e01ef}]/gu;
const visivel = (t) => String(t).replace(/\r\n/g, '\n').replace(ESCONDIDO, (c) => (c === '\n' || c === '\t' ? c : '⟦U+' + c.codePointAt(0).toString(16).toUpperCase().padStart(4, '0') + '⟧'));

module.exports = { visivel, WIN, ChatError, falha, ehUuid, novoId, sha, linha, bytes, esforcoPadrao, limpar, gravarAtomico, caminhoProibido, caminhoReal, pastaReal, chaveCaminho, topo, contem };
