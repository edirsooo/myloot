// Exportar e proteger: ZIP com tudo em Markdown (abre como cofre do Obsidian), backup com senha
// e backup completo (banco + anexos num ZIP feito e lido em fluxo, sem carregar tudo na memória).
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const zlib = require('zlib');
const stream = require('stream');
const VS = require('./public/versoes');

// ---------- ZIP (deflate, sem biblioteca) ----------
const CRC = (() => { const t = new Int32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c; } return t; })();
// o segundo valor é o CRC do pedaço anterior: assim dá para somar um arquivo grande aos poucos (o Node novo já traz isso pronto e rápido)
const crc32 = zlib.crc32 ? (buf, ant) => zlib.crc32(buf, ant || 0)
  : (buf, ant) => { let c = ~(ant || 0); for (let i = 0; i < buf.length; i++) c = CRC[(c ^ buf[i]) & 0xff] ^ (c >>> 8); return (c ^ -1) >>> 0; };

function zip(arquivos) { // [{nome, dados: Buffer}]
  const partes = [], central = [];
  let pos = 0;
  const agora = new Date();
  const hora = (agora.getHours() << 11) | (agora.getMinutes() << 5) | (agora.getSeconds() >> 1);
  const dia = ((agora.getFullYear() - 1980) << 9) | ((agora.getMonth() + 1) << 5) | agora.getDate();
  for (const a of arquivos) {
    const nome = Buffer.from(a.nome.replace(/\\/g, '/'), 'utf8');
    const crc = crc32(a.dados);
    const comp = zlib.deflateRawSync(a.dados);
    const usa = comp.length < a.dados.length; // arquivo já comprimido (PDF, imagem) vai guardado como está
    const corpo = usa ? comp : a.dados, metodo = usa ? 8 : 0;
    const h = Buffer.alloc(30);
    h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(0x0800, 6); h.writeUInt16LE(metodo, 8);
    h.writeUInt16LE(hora, 10); h.writeUInt16LE(dia, 12); h.writeUInt32LE(crc, 14); h.writeUInt32LE(corpo.length, 18);
    h.writeUInt32LE(a.dados.length, 22); h.writeUInt16LE(nome.length, 26); h.writeUInt16LE(0, 28);
    partes.push(h, nome, corpo);
    const c = Buffer.alloc(46);
    c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(0x0800, 8); c.writeUInt16LE(metodo, 10);
    c.writeUInt16LE(hora, 12); c.writeUInt16LE(dia, 14); c.writeUInt32LE(crc, 16); c.writeUInt32LE(corpo.length, 20);
    c.writeUInt32LE(a.dados.length, 24); c.writeUInt16LE(nome.length, 28); c.writeUInt32LE(pos, 42);
    central.push(c, nome);
    pos += 30 + nome.length + corpo.length;
  }
  const cd = Buffer.concat(central);
  const fim = Buffer.alloc(22);
  fim.writeUInt32LE(0x06054b50, 0); fim.writeUInt16LE(arquivos.length, 8); fim.writeUInt16LE(arquivos.length, 10);
  fim.writeUInt32LE(cd.length, 12); fim.writeUInt32LE(pos, 16);
  return Buffer.concat([...partes, cd, fim]);
}

// ---------- ZIP em fluxo (sem compactar): para o backup completo, que pode ter gigabytes ----------
// Nada é montado na memória: cada arquivo é lido duas vezes (uma para o CRC, outra para enviar) e o tamanho total sai antes, pelo plano.
// Passou de 4 GB ou de 65 mil arquivos, entra o ZIP64. O "limite" só existe para o teste forçar esse caminho com arquivos pequenos.
const u64 = (b, n, p) => b.writeBigUInt64LE(BigInt(n), p);
const dosData = (d) => [(d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1), (Math.max(0, d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate()];

function zipPlano(entradas, limite = 0xffffffff) { // [{ nome, dados: Buffer }] ou [{ nome, arquivo, tamanho, mtime }]
  let pos = 0;
  const L = entradas.map((e) => {
    const nome = Buffer.from(e.nome.replace(/\\/g, '/'), 'utf8'), tam = e.dados ? e.dados.length : e.tamanho; // { nome, tamanho, depois }: o conteúdo sai do que já foi escrito
    const x = { e, nome, tam, pos, grande: tam >= limite, longe: pos >= limite };
    pos += 30 + nome.length + (x.grande ? 20 : 0) + tam;
    return x;
  });
  const cd = L.reduce((s, x) => s + 46 + x.nome.length + (x.grande || x.longe ? 4 + (x.grande ? 16 : 0) + (x.longe ? 8 : 0) : 0), 0);
  const z64 = L.length >= 0xffff || cd >= limite || pos >= limite;
  return { L, cdPos: pos, cd, z64, limite, total: pos + cd + (z64 ? 76 : 0) + 22 };
}

// CRC e tamanho de um arquivo, lendo aos pedaços
async function crcArquivo(arquivo) {
  let crc = 0, n = 0;
  for await (const b of fs.createReadStream(arquivo)) { crc = crc32(b, crc); n += b.length; }
  return { crc, n };
}

// escreve respeitando o ritmo de quem recebe; se a conexão cair no meio, para em vez de ficar esperando para sempre
function escritor(saida) {
  let caiu = false, falha = null;
  const fim = () => { caiu = true; if (falha) falha(new Error('A conexão fechou no meio do envio.')); };
  saida.on('close', fim); saida.on('error', fim);
  return (buf) => new Promise((ok, no) => {
    if (caiu || saida.destroyed) return no(new Error('A conexão fechou no meio do envio.'));
    if (saida.write(buf)) return ok();
    falha = no; saida.once('drain', () => { falha = null; ok(); });
  });
}

async function zipFluxo(saida, entradas, limite) {
  const p = zipPlano(entradas, limite), w = escritor(saida), central = [], feito = new Map();
  const mudou = (x) => new Error('O arquivo "' + x.e.nome + '" mudou durante o backup. Tente de novo.');
  for (const x of p.L) {
    const e = x.e, [hora, dia] = dosData(e.mtime || new Date()), dados = e.dados || (e.depois && e.depois(feito));
    let crc = 0;
    if (dados) { if (dados.length !== x.tam) throw mudou(x); crc = crc32(dados); }
    else if (x.tam) { const r = await crcArquivo(e.arquivo); if (r.n !== x.tam) throw mudou(x); crc = r.crc; }
    const t32 = x.grande ? 0xffffffff : x.tam;
    const h = Buffer.alloc(30);
    h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(x.grande ? 45 : 20, 4); h.writeUInt16LE(0x0800, 6); h.writeUInt16LE(0, 8);
    h.writeUInt16LE(hora, 10); h.writeUInt16LE(dia, 12); h.writeUInt32LE(crc, 14); h.writeUInt32LE(t32, 18); h.writeUInt32LE(t32, 22);
    h.writeUInt16LE(x.nome.length, 26); h.writeUInt16LE(x.grande ? 20 : 0, 28);
    await w(h); await w(x.nome);
    if (x.grande) { const ex = Buffer.alloc(20); ex.writeUInt16LE(1, 0); ex.writeUInt16LE(16, 2); u64(ex, x.tam, 4); u64(ex, x.tam, 12); await w(ex); }
    if (dados) { if (x.tam) await w(dados); }
    else if (x.tam) {
      let n = 0, c2 = 0;
      for await (const b of fs.createReadStream(e.arquivo)) { n += b.length; if (n > x.tam) throw mudou(x); c2 = crc32(b, c2); await w(b); }
      if (n !== x.tam || c2 !== crc) throw mudou(x);
    }
    const ex = Buffer.alloc(x.grande || x.longe ? 4 + (x.grande ? 16 : 0) + (x.longe ? 8 : 0) : 0);
    if (ex.length) { ex.writeUInt16LE(1, 0); ex.writeUInt16LE(ex.length - 4, 2); if (x.grande) { u64(ex, x.tam, 4); u64(ex, x.tam, 12); } if (x.longe) u64(ex, x.pos, ex.length - 8); }
    const c = Buffer.alloc(46);
    c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(45, 4); c.writeUInt16LE(ex.length ? 45 : 20, 6); c.writeUInt16LE(0x0800, 8); c.writeUInt16LE(0, 10);
    c.writeUInt16LE(hora, 12); c.writeUInt16LE(dia, 14); c.writeUInt32LE(crc, 16); c.writeUInt32LE(t32, 20); c.writeUInt32LE(t32, 24);
    c.writeUInt16LE(x.nome.length, 28); c.writeUInt16LE(ex.length, 30); c.writeUInt32LE(x.longe ? 0xffffffff : x.pos, 42);
    central.push(c, x.nome, ex); feito.set(e.nome, crc.toString(16) + ':' + x.tam);
  }
  const cd = Buffer.concat(central), n = p.L.length;
  await w(cd);
  if (p.z64) {
    const f = Buffer.alloc(76);
    f.writeUInt32LE(0x06064b50, 0); u64(f, 44, 4); f.writeUInt16LE(45, 12); f.writeUInt16LE(45, 14);
    u64(f, n, 24); u64(f, n, 32); u64(f, cd.length, 40); u64(f, p.cdPos, 48);
    f.writeUInt32LE(0x07064b50, 56); u64(f, p.cdPos + cd.length, 64); f.writeUInt32LE(1, 72);
    await w(f);
  }
  const fim = Buffer.alloc(22);
  fim.writeUInt32LE(0x06054b50, 0); fim.writeUInt16LE(Math.min(n, 0xffff), 8); fim.writeUInt16LE(Math.min(n, 0xffff), 10);
  fim.writeUInt32LE(cd.length >= p.limite ? 0xffffffff : cd.length, 12); fim.writeUInt32LE(p.cdPos >= p.limite ? 0xffffffff : p.cdPos, 16);
  await w(fim);
  return p.total;
}

// ---------- ler um ZIP que está em disco: só o índice vai para a memória, cada arquivo sai em fluxo ----------
const RUIM = 'Esse arquivo ZIP está danificado ou incompleto.';
function zipAbrir(arq) {
  const fd = fs.openSync(arq, 'r'), tam = fs.fstatSync(fd).size;
  const le = (pos, n) => {
    if (pos < 0 || pos + n > tam) throw new Error(RUIM);
    const b = Buffer.alloc(n); let k = 0;
    while (k < n) { const r = fs.readSync(fd, b, k, n - k, pos + k); if (!r) throw new Error(RUIM); k += r; }
    return b;
  };
  try {
    const n = Math.min(tam, 65557), rabo = le(tam - n, n);
    let i = n - 22;
    while (i >= 0 && rabo.readUInt32LE(i) !== 0x06054b50) i--;
    if (i < 0) throw new Error(RUIM);
    let qtd = rabo.readUInt16LE(i + 10), cdTam = rabo.readUInt32LE(i + 12), cdPos = rabo.readUInt32LE(i + 16);
    const fimPos = tam - n + i;
    if (fimPos >= 20) { // ZIP64: os números de verdade ficam num registro à parte, apontado logo antes do fim
      const loc = le(fimPos - 20, 20);
      if (loc.readUInt32LE(0) === 0x07064b50) {
        const r = le(Number(loc.readBigUInt64LE(8)), 56);
        if (r.readUInt32LE(0) !== 0x06064b50) throw new Error(RUIM);
        qtd = Number(r.readBigUInt64LE(32)); cdTam = Number(r.readBigUInt64LE(40)); cdPos = Number(r.readBigUInt64LE(48));
      }
    }
    if (cdTam > 300e6) throw new Error('Esse ZIP tem arquivos demais para o MyLoot abrir.');
    const cd = le(cdPos, cdTam), entradas = [];
    let o = 0;
    for (let k = 0; k < qtd; k++) {
      if (o + 46 > cd.length || cd.readUInt32LE(o) !== 0x02014b50) throw new Error(RUIM);
      const nl = cd.readUInt16LE(o + 28), el = cd.readUInt16LE(o + 30), cl = cd.readUInt16LE(o + 32);
      const x = { nome: cd.toString('utf8', o + 46, o + 46 + nl), flags: cd.readUInt16LE(o + 8), metodo: cd.readUInt16LE(o + 10), crc: cd.readUInt32LE(o + 16), comp: cd.readUInt32LE(o + 20), tam: cd.readUInt32LE(o + 24), pos: cd.readUInt32LE(o + 42) };
      let y = o + 46 + nl; const fy = y + el;
      if (fy + cl > cd.length) throw new Error(RUIM);
      while (y + 4 <= fy) {
        const id = cd.readUInt16LE(y), sz = cd.readUInt16LE(y + 2);
        if (id === 1) { // campo ZIP64: traz, nesta ordem, só os números que não couberam
          let q = y + 4;
          for (const campo of ['tam', 'comp', 'pos']) if (x[campo] === 0xffffffff && q + 8 <= y + 4 + sz) { x[campo] = Number(cd.readBigUInt64LE(q)); q += 8; }
        }
        y += 4 + sz;
      }
      entradas.push(x);
      o = fy + cl;
    }
    return { arq, tam, le, entradas, fechar: () => { try { fs.closeSync(fd); } catch (_) {} } };
  } catch (e) { try { fs.closeSync(fd); } catch (_) {} throw e; }
}

// ---------- Office (docx, xlsx, pptx, ppsx): o formato de dentro confere com a extensão e não traz macro? ----------
// A extensão sozinha não diz: um .docm ou um .doc antigo renomeado abriria no Office. Na dúvida (não abre como ZIP, índice estranho, senha,
// macro, ActiveX, objeto OLE embutido, modelo ou objeto buscado de fora) devolve false, e o app só mostra o arquivo na pasta.
const OFFICE = { '.docx': 'wordprocessingml.document.main+xml', '.xlsx': 'spreadsheetml.sheet.main+xml', '.pptx': 'presentationml.presentation.main+xml', '.ppsx': 'presentationml.slideshow.main+xml' };
function officeLimpo(arq, ext) {
  let z = null;
  try {
    z = zipAbrir(arq);
    // começa num arquivo do ZIP e termina no índice, sem nada antes nem depois: todo programa enxerga a mesma lista
    if (z.le(0, 4).readUInt32LE(0) !== 0x04034b50 || z.le(z.tam - 22, 4).readUInt32LE(0) !== 0x06054b50) return false;
    if (!z.entradas.length || z.entradas.length > 20000) return false;
    const nomes = new Set();
    for (const e of z.entradas) {
      const n = e.nome.toLowerCase();
      if (nomes.has(n) || (e.flags & 1) || /[\\\x00-\x1f%]|^\/|(^|\/)\.\.?(\/|$)/.test(n) || /vbaproject|vbadata|macrosheets?\/|activex|customui\/|attachedtoolbars|embeddings\/[^/]*\.(?!xlsx$|docx$|pptx$)[^/]*$/.test(n)) return false;
      nomes.add(n);
    }
    const ler = (e) => {
      const h = z.le(e.pos, 30), nl = h.readUInt16LE(26);
      if (h.readUInt32LE(0) !== 0x04034b50 || (h.readUInt16LE(6) & 1) || h.readUInt16LE(8) !== e.metodo || z.le(e.pos + 30, nl).toString('utf8') !== e.nome || e.tam > 4e6 || e.comp > 4e6) throw new Error(RUIM);
      const b = z.le(e.pos + 30 + nl + h.readUInt16LE(28), e.comp), d = e.metodo === 0 ? b : e.metodo === 8 ? zlib.inflateRawSync(b, { maxOutputLength: 4e6 }) : null;
      if (!d || d.length !== e.tam || crc32(d) !== e.crc) throw new Error(RUIM);
      return d.toString('utf8');
    };
    const ct = z.entradas.find((e) => e.nome === '[Content_Types].xml'); if (!ct) return false;
    const tipos = ler(ct);
    const dentro = [...tipos.matchAll(/ContentType\s*=\s*["']([^"']*)["']/g)].map((m) => m[1].toLowerCase());
    if (/&#|<!/.test(tipos) || /macro|vba|activex|oleobject/i.test(dentro.join(' ')) || !dentro.includes('application/vnd.openxmlformats-officedocument.' + OFFICE[ext])) return false;
    // o documento principal de outro tipo no mesmo pacote (ex.: planilha dentro de um .docx) não vale
    if (dentro.some((t) => /\.main\+xml$/.test(t) && t !== 'application/vnd.openxmlformats-officedocument.' + OFFICE[ext])) return false;
    if (!z.entradas.some((e) => e.nome === '_rels/.rels')) return false;
    for (const e of z.entradas) {
      if (!/\.rels$/i.test(e.nome)) continue;
      const x = ler(e);
      if (/<!/.test(x)) return false;
      for (const m of x.matchAll(/<(?:\w+:)?Relationship\s[^>]*>/g)) {
        if (/&#/.test((/\sType\s*=\s*["']([^"']*)/.exec(m[0]) || ['', ''])[1]) || /vbaProject|activeX|xlMacrosheet|xlIntlMacrosheet|oleObject/i.test(m[0])) return false;
        if (/TargetMode\s*=\s*["'](?!Internal["'])/.test(m[0]) && !/\sType\s*=\s*["'][^"']*\/(hyperlink|image|video|audio|media)["']/i.test(m[0])) return false; // de fora, só link, imagem e mídia
      }
    }
    return true;
  } catch (_) { return false; } finally { if (z) z.fechar(); }
}

// tira um arquivo do ZIP conferindo tamanho e CRC. Com destino, grava direto no disco; sem destino, devolve o conteúdo (só para arquivo pequeno)
async function zipExtrair(z, e, destino, max) {
  if (e.flags & 1) throw new Error('ZIP protegido por senha não é aceito aqui.');
  if (e.metodo !== 0 && e.metodo !== 8) throw new Error('Esse ZIP usa um tipo de compactação que o MyLoot não abre.');
  if (max != null && e.tam > max) throw new Error(RUIM);
  const h = z.le(e.pos, 30);
  if (h.readUInt32LE(0) !== 0x04034b50) throw new Error(RUIM);
  const ini = e.pos + 30 + h.readUInt16LE(26) + h.readUInt16LE(28);
  if (ini + e.comp > z.tam) throw new Error(RUIM);
  const estragado = 'O arquivo "' + e.nome + '" está danificado dentro do backup.';
  let crc = 0, n = 0;
  const partes = [];
  const confere = new stream.Transform({ transform(b, _, cb) { n += b.length; if (n > e.tam) return cb(new Error(estragado)); crc = crc32(b, crc); cb(null, b); } });
  const fim = destino ? fs.createWriteStream(destino) : new stream.Writable({ write(b, _, cb) { partes.push(b); cb(); } });
  const cadeia = [e.comp ? fs.createReadStream(z.arq, { start: ini, end: ini + e.comp - 1 }) : stream.Readable.from([])];
  if (e.metodo === 8) cadeia.push(zlib.createInflateRaw());
  try { await stream.promises.pipeline([...cadeia, confere, fim]); }
  catch (er) { // erro de leitura ou de descompactação é arquivo estragado; o resto (disco cheio, sem permissão) é dito como é
    if (er.code === 'ENOSPC') throw new Error('Acabou o espaço no disco no meio da restauração.');
    throw new Error(er.message === estragado || /^Z_/.test(er.code || '') ? estragado : 'Não consegui gravar "' + e.nome + '": ' + er.message);
  }
  if (n !== e.tam || crc !== e.crc) throw new Error(estragado);
  return destino ? n : Buffer.concat(partes);
}

// move sem apagar nada do caminho; entre discos diferentes, copia e só então tira o original
function mover(de, para) {
  try { fs.renameSync(de, para); } catch (e) { if (e.code !== 'EXDEV') throw e; fs.copyFileSync(de, para); fs.unlinkSync(de); }
}

// põe um anexo no lugar só se o nome estiver livre (confere na hora: alguns discos juntam maiúscula, acento e letra parecida no mesmo nome)
function moverNovo(de, para) {
  if (fs.existsSync(para)) throw new Error('Já existe um anexo com o nome "' + path.basename(para) + '", e ele não é trocado. Parei antes de mexer nos seus dados. Tente de novo.');
  mover(de, para);
}

// ---------- backup completo: banco + pasta de anexos num ZIP só ----------
// O primeiro arquivo do ZIP é a "etiqueta": diz que é um backup do MyLoot e o que tem dentro (a tela lê só o começo do arquivo para mostrar a prévia).
const ETIQUETA = 'myloot-backup.json';
// lista do que não entrou, para o arquivo não parecer completo
const FALTARAM = 'ANEXOS-QUE-FALTARAM.txt';
const textoFaltaram = (L, o) => '\ufeff' + [o + ' NÃO TEM TODOS OS ANEXOS.', L.length === 1 ? 'Um arquivo não pôde ser incluído:' : L.length + ' arquivos não puderam ser incluídos:', '', ...L.map((x) => '- ' + x.nome + (x.item ? ' (item: ' + x.item + ')' : '') + '\r\n  arquivo: ' + x.arquivo + '\r\n  motivo: ' + x.txt)].join('\r\n') + '\r\n';
// as duas versões do mesmo anexo, ou a que não deu para comparar com a da pasta antiga
const CONFERIR = 'ANEXOS-A-CONFERIR.txt';
const textoConferir = (L) => '\ufeff' + ['CONFIRA ESTES ANEXOS ANTES DE APAGAR A PASTA ANTIGA.', '', ...L.map((x) => ['- ' + x.nome + (x.item ? ' (item: ' + x.item + ')' : ''), x.arquivo && '  arquivo: ' + x.arquivo, (x.caminhos || []).length && '  na pasta antiga: ' + x.caminhos.join(' · '), '  ' + x.txt].filter(Boolean).join('\r\n'))].join('\r\n') + '\r\n';
const NAO_E = 'Esse ZIP não é um backup completo do MyLoot. Use o arquivo baixado no botão “Backup completo (com anexos)”.';
// a impressão (CRC e tamanho) de cada anexo, para quem traz o backup sem os arquivos poder dizer se o de lá é o mesmo. Fica no fim do ZIP: o CRC
// sai da própria cópia, e o tamanho da lista já é conhecido antes (o CRC tem sempre 8 letras).
const CONTEUDO = 'anexos-conteudo.txt';
function entradaConteudo(anexos) {
  const monta = (crc) => Buffer.from(anexos.map((a) => crc(a).padStart(8, '0') + ' ' + a.tamanho + ' ' + JSON.stringify(a.nome.slice(7)) + '\n').join(''), 'utf8');
  return { nome: CONTEUDO, tamanho: monta(() => '').length, depois: (feito) => monta((a) => (feito.get(a.nome) || '0:').split(':')[0]) };
}
function lerConteudo(txt) {
  const M = new Map();
  for (const l of txt.split('\n')) { const m = /^([0-9a-f]{8}) (\d+) (".*")\r?$/.exec(l); if (m) try { M.set(JSON.parse(m[3]), parseInt(m[1], 16).toString(16) + ':' + m[2]); } catch (_) {} }
  return M;
}
// histórico de versões das fichas (data/versoes): nome do arquivo, e só as entradas que o app sabe abrir
const RE_VERSOES = /^(item|client)-[\w-]{1,80}\.json$/;
const versoesLidas = (txt) => { let L = null; try { L = JSON.parse(String(txt).replace(/^\uFEFF/, '')); } catch (_) {} return Array.isArray(L) ? L.filter((v) => v && v.dados && typeof v.dados === 'object' && !Array.isArray(v.dados)) : null; };
function backupPlano(db, ANX, extra) { // extra = { anexos, faltaram, conferir, versoes }: os que só existem na pasta da antiga sincronização, os que não deu para incluir e o histórico das fichas
  const anexos = [];
  let bytes = 0;
  for (const f of fs.readdirSync(ANX).sort()) {
    try { const st = fs.statSync(path.join(ANX, f)); if (st.isFile()) { anexos.push({ nome: 'anexos/' + f, arquivo: path.join(ANX, f), tamanho: st.size, mtime: st.mtime }); bytes += st.size; } } catch (_) {}
  }
  const tem = new Set(anexos.map((a) => a.nome)), faltaram = (extra && extra.faltaram) || [], conferir = (extra && extra.conferir) || [], versoes = (extra && extra.versoes) || [];
  for (const a of (extra && extra.anexos) || []) if (!tem.has(a.nome)) { anexos.push(a); bytes += a.tamanho; }
  const n = (k) => (Array.isArray(db[k]) ? db[k].length : 0);
  const etiqueta = { formato: 'myloot-completo', v: 1, criado: new Date().toISOString(), itens: n('items'), tarefas: n('tasks'), clientes: n('clients'), anexos: anexos.length, bytesAnexos: bytes, ...(faltaram.length ? { anexosFaltaram: faltaram.length } : {}), ...(conferir.length ? { anexosConferir: conferir.length } : {}), ...(versoes.length ? { historicos: versoes.length } : {}) };
  const entradas = [{ nome: ETIQUETA, dados: Buffer.from(JSON.stringify(etiqueta), 'utf8') }, { nome: 'db.json', dados: Buffer.from(JSON.stringify(db, null, 1), 'utf8') }, ...(faltaram.length ? [{ nome: FALTARAM, dados: Buffer.from(textoFaltaram(faltaram, 'ESTE BACKUP'), 'utf8') }] : []), ...(conferir.length ? [{ nome: CONFERIR, dados: Buffer.from(textoConferir(conferir), 'utf8') }] : []), ...versoes.map((v) => ({ nome: 'versoes/' + v.nome, dados: v.dados })), ...anexos, ...(anexos.length ? [entradaConteudo(anexos)] : [])];
  return { entradas, etiqueta, total: zipPlano(entradas).total };
}

// nome de anexo que pode ser gravado: um nome simples, sem pasta, sem ".." e sem nome reservado do Windows
const nomeSeguro = (n) => !!n && n.length <= 255 && !/[\\/:*?"<>|\x00-\x1f]/.test(n) && !/^\.+$/.test(n) && !/^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(n) && path.basename(n) === n;
const livre = (pasta) => { try { const s = fs.statfsSync(pasta); return Number(s.bavail) * Number(s.bsize); } catch (_) { return null; } };
const MB = (n) => (n >= 1e9 ? (n / 1e9).toFixed(1).replace('.', ',') + ' GB' : Math.max(1, Math.round(n / 1e6)) + ' MB');

// abre e confere um backup completo: o banco (na memória) e a lista de anexos com nome seguro. Quem chama fecha (z.fechar).
async function abrirCompleto(zipArq) {
  let z;
  try { z = zipAbrir(zipArq); } catch (_) { // começa como ZIP mas não abre: veio cortado ou estragado; senão, nem ZIP é
    let pk = false; try { const fd = fs.openSync(zipArq, 'r'), b = Buffer.alloc(4); fs.readSync(fd, b, 0, 4, 0); fs.closeSync(fd); pk = b.readUInt32LE(0) === 0x04034b50; } catch (_) {}
    throw new Error(pk ? RUIM + ' Baixe o backup de novo e tente outra vez.' : NAO_E);
  }
  try {
    // ZIP refeito à mão (o Safari, por exemplo, abre o ZIP sozinho ao baixar): tudo pode ter ido para dentro de uma pasta, então vale o caminho da etiqueta
    const eEt = z.entradas.find((e) => e.nome === ETIQUETA || e.nome.endsWith('/' + ETIQUETA)), pre = eEt ? eEt.nome.slice(0, -ETIQUETA.length) : '';
    const eDb = z.entradas.find((e) => e.nome === pre + 'db.json');
    if (!eEt || !eDb) throw new Error(NAO_E);
    let etiqueta = null, db = null;
    try { etiqueta = JSON.parse((await zipExtrair(z, eEt, null, 1e6)).toString('utf8')); } catch (_) {}
    if (!etiqueta || etiqueta.formato !== 'myloot-completo') throw new Error(NAO_E);
    try { db = JSON.parse((await zipExtrair(z, eDb, null, 400e6)).toString('utf8')); } catch (_) {}
    if (!db || !Array.isArray(db.items)) throw new Error('O backup está danificado: não consegui ler os registros de dentro dele.');
    // o Mac regrava os acentos dos nomes de outro jeito: o anexo entra com o nome exatamente como o banco cita
    const versoes = new Map(); let conteudo = new Map(), versoesRuins = 0;
    for (const e of z.entradas) {
      const n = e.nome.startsWith(pre + 'versoes/') ? e.nome.slice(pre.length + 8) : '';
      if (!n || n.endsWith('/')) continue;
      let L = null; if (RE_VERSOES.test(n)) L = versoesLidas((await zipExtrair(z, e, null, 100e6)).toString('utf8'));
      if (!L) versoesRuins++; else if (L.length) versoes.set(n, L);
    }
    const eCt = z.entradas.find((e) => e.nome === pre + CONTEUDO);
    if (eCt) try { conteudo = lerConteudo((await zipExtrair(z, eCt, null, 100e6)).toString('utf8')); } catch (_) {} // sem ela, nada é dado como igual
    const citados = new Map(), exatos = new Set();
    // o rascunho e a versão salva são texto JSON dentro da ficha: o que só eles citam também conta
    const anota = (k, v) => {
      if (typeof v !== 'string') return v;
      if (k === 'file') { citados.set(v.normalize('NFC'), v); exatos.add(v); }
      else if (k === 'rascunho' || k === '_salvo') { try { JSON.stringify(JSON.parse(v), anota); } catch (_) {} }
      return v;
    };
    JSON.stringify([db, ...versoes.values()], anota);
    conteudo = new Map([...conteudo].map(([n, v]) => [exatos.has(n) ? n : citados.get(n.normalize('NFC')) || n, v]));
    const arquivos = []; let ignorados = 0;
    for (const e of z.entradas) {
      if (!e.nome.startsWith(pre + 'anexos/') || e.nome.endsWith('/')) continue;
      let nome = e.nome.slice(pre.length + 7);
      if (!exatos.has(nome)) nome = citados.get(nome.normalize('NFC')) || nome;
      if (!nomeSeguro(nome) || nome[0] === '.') ignorados++; else arquivos.push({ e, nome });
    }
    return { z, db, etiqueta, arquivos, ignorados, versoes, versoesRuins, conteudo };
  } catch (e) { z.fechar(); throw e; }
}

// impressão de um anexo daqui para comparar com um de tamanho n (tamanho diferente nem precisa ser lido)
async function impressao(ANX, f, n) {
  const full = path.join(ANX, f); let st = null; try { st = fs.statSync(full); } catch (_) { return undefined; }
  if (!st.isFile()) return 'pasta';
  if (st.size !== n) return 'tam:' + st.size;
  const x = await crcArquivo(full); return x.crc.toString(16) + ':' + x.n;
}
// REGRA: anexo que está aqui nunca é trocado, apagado nem sobrescrito. O que vem do backup com o mesmo nome e outro conteúdo entra com outro
// nome ("tv-…", tirado do conteúdo: repetir chega ao mesmo nome), e quem veio com ele passa a apontar para esse nome (`trocas`).
// Devolve, para cada arquivo do backup: { e, orig, nome (o daqui), v (conteúdo), la (o que havia aqui com o nome original), estado }.
// `fora(nome)`: algo daqui cita esse nome e o arquivo não está aqui. O nome fica reservado (regra em juntar.js, "de quem é este nome"): o que veio
// entra com outro, sem comparar com pasta nenhuma. `citados`: os nomes que o banco do backup cita; os que vieram sem os bytes também não são tomados.
async function casarAnexos(arquivos, ANX, fora, citados) {
  const L = [], trocas = new Map(), vai = new Map(), vistos = new Set(), ch = (n) => n.normalize('NFC').toLowerCase();
  const semBytes = new Set(citados || []); for (const a of arquivos) semBytes.delete(a.nome);
  const tem = async (n, tam) => { // o que há (ou vai haver) aqui com esse nome
    if (vai.has(ch(n))) return vai.get(ch(n));
    const v = await impressao(ANX, n, tam);
    return v === undefined && (semBytes.has(n) || (fora && fora(n))) ? 'reservado' : v;
  };
  for (const { e, nome } of arquivos) {
    const v = e.crc.toString(16) + ':' + e.tam, repete = vistos.has(nome), la = await tem(nome, e.tam);
    vistos.add(nome); // o mesmo nome duas vezes no ZIP: quem cita aponta para o primeiro; o segundo entra ao lado
    const x = { e, orig: nome, nome, v, la, repete, estado: 'novo' }; L.push(x);
    if (la === v) x.estado = 'igual';
    else if (la !== undefined) {
      const h = e.crc.toString(16).padStart(8, '0'); let ja;
      for (let i = 1; ; i++) { x.nome = 'tv-' + h + '-' + (i > 1 ? i + '-' : '') + nome.slice(-180); ja = await tem(x.nome, e.tam); if (ja === undefined || ja === v) break; }
      x.estado = ja === v ? 'igual' : 'dois';
      if (!repete) trocas.set(nome, x.nome);
    }
    vai.set(ch(x.nome), v);
  }
  return { L, trocas };
}

// 1ª parte da restauração: confere o ZIP inteiro e deixa prontos, na pasta de trabalho, só os anexos que ainda não existem aqui.
// Não mexe no banco nem na pasta de anexos: se algo estiver errado, nada mudou.
async function restaurarCompleto(zipArq, o) { // o = { ANX, tmp, fora, citados }
  const { z, db, etiqueta, arquivos, ignorados, versoes, versoesRuins, conteudo } = await abrirCompleto(zipArq);
  try {
    const r = { novos: 0, pulados: 0, trocados: 0, ignorados }, falta = [], { L, trocas } = await casarAnexos(arquivos, o.ANX, o.fora, o.citados && o.citados(db, versoes));
    for (const x of L) {
      const dst = path.join(o.ANX, x.nome);
      if (path.dirname(path.resolve(dst)) !== path.resolve(o.ANX)) { r.ignorados++; continue; }
      if (x.estado === 'igual') r.pulados++; else { falta.push({ e: x.e, nome: x.nome, dst }); r[x.estado === 'dois' ? 'trocados' : 'novos']++; }
    }
    const precisa = falta.reduce((s, x) => s + x.e.tam, 0), tem = livre(o.tmp);
    if (tem != null && precisa > tem - 50e6) throw new Error(`Falta espaço no disco: os anexos do backup ocupam ${MB(precisa)} e há ${MB(tem)} livres.`);
    const prontos = [];
    for (const x of falta) {
      const tmp = path.join(o.tmp, 'a' + prontos.length);
      await zipExtrair(z, x.e, tmp);
      prontos.push({ tmp, dst: x.dst, nome: x.nome });
    }
    return { db, etiqueta, versoes, versoesRuins, conteudo, r, prontos, trocas, nomes: new Set(L.map((x) => x.nome)) };
  } finally { z.fechar(); }
}
// 2ª parte: põe os anexos novos no lugar. Só entra em nome livre: se apareceu um arquivo com esse nome no meio, para antes de mexer em qualquer coisa.
function aplicarAnexos(res) {
  if (res.prontos.some((x) => fs.existsSync(x.dst))) throw new Error('A pasta de anexos mudou durante a restauração, então parei antes de mexer em qualquer coisa. Tente de novo.');
  for (const x of res.prontos) moverNovo(x.tmp, x.dst);
  return res.r;
}

// nome de cada anexo na pasta exportada do item: dois anexos com o mesmo nome não caem um em cima do outro. O acento sai sempre composto (NFC):
// composto e decomposto são o mesmo nome no Mac, e iguais aos olhos em qualquer sistema
function nomesAnexos(L, safeName) {
  const ja = new Set();
  return L.map((a) => {
    const n = safeName(a.name).normalize('NFC'), i = n.lastIndexOf('.'), [b, x] = i > 0 ? [n.slice(0, i), n.slice(i)] : [n, ''];
    let s = n; for (let k = 2; ja.has(s.toLowerCase()); k++) s = b + ' (' + k + ')' + x;
    ja.add(s.toLowerCase()); return s;
  });
}

// ---------- Markdown de tudo ----------
function markdown(db, h) { // h = { itemToMd, TYPE_DIR, slug, safeName, idSeg, achar, anexos }
  const out = [], faltaram = [];
  const md = (nome, txt) => out.push({ nome, dados: Buffer.from(txt, 'utf8') });
  for (const it of db.items) {
    const dir = h.TYPE_DIR[it.type] || 'Outros';
    md(`${dir}/${h.slug(it.title)}-${h.idSeg(it.id)}.md`, h.itemToMd(it, db));
    if (!h.anexos) continue;
    const nomes = nomesAnexos(it.attachments, h.safeName);
    it.attachments.forEach((a, i) => {
      const o = h.achar(path.basename(String(a.file || '')));
      try { out.push({ nome: `${dir}/anexos/${h.idSeg(it.id)}/${nomes[i]}`, dados: fs.readFileSync(o.arq || '') }); }
      catch (_) { faltaram.push({ arquivo: String(a.file || ''), nome: String(a.name || ''), item: it.title, txt: o.txt || 'Não consegui ler o arquivo.' }); }
    });
  }
  if (faltaram.length) md(FALTARAM, textoFaltaram(faltaram, 'ESTA EXPORTAÇÃO'));
  const nomeCli = (id) => ((db.clients || []).find((c) => c.id === id) || {}).nome || '';
  const oportunidades = db.opps || [];
  const estagios = new Map([['lead', 'Lead'], ['proposta', 'Proposta'], ['negoc', 'Negociação'], ['ganho', 'Ganho'], ['perdido', 'Perdido']]);
  const moeda = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
  for (const c of db.clients || []) {
    const L = ['---', `nome: ${JSON.stringify(c.nome)}`, `status: ${c.status}`];
    for (const k of ['empresa', 'email', 'whats', 'insta', 'site', 'trello', 'pasta']) if (c[k]) L.push(`${k}: ${JSON.stringify(c[k])}`);
    L.push(`id: ${c.id}`, '---', '', `# ${c.nome || 'Cliente'}`, '');
    if (c.notas) L.push(c.notas, '');
    const its = db.items.filter((i) => i.client === c.id);
    if (its.length) { L.push('## Itens'); its.forEach((i) => L.push(`- [[${h.slug(i.title)}-${h.idSeg(i.id)}|${i.title || 'Sem título'}]]`)); L.push(''); }
    const ts = db.tasks.filter((t) => t.client === c.id);
    if (ts.length) { L.push('## Tarefas'); ts.forEach((t) => L.push(`- [${t.done ? 'x' : ' '}] ${t.text}${t.date ? ' 📅 ' + t.date : ''}`)); L.push(''); }
    const os = oportunidades.filter((o) => o.client === c.id);
    if (os.length) {
      L.push('## Oportunidades');
      for (const o of os) {
        L.push(`- ${o.titulo || 'Oportunidade'} · ${estagios.get(o.estagio) || o.estagio || 'Lead'} · ${moeda.format(Number(o.valor) || 0)}${o.previsao ? ' · Previsão: ' + o.previsao : ''}`);
        if (o.obs) L.push(...String(o.obs).split('\n').map((linha) => '  ' + linha));
      }
      L.push('');
    }
    md(`Clientes/${h.slug(c.nome)}-${h.idSeg(c.id)}.md`, L.join('\n'));
  }
  const T = ['# Tarefas', ''];
  for (const t of [...db.tasks].sort((a, b) => String(a.date || '9').localeCompare(String(b.date || '9')))) {
    T.push(`- [${t.done ? 'x' : ' '}] ${t.text}${t.date ? ' 📅 ' + t.date : ''}${t.hora ? ' ⏰ ' + t.hora : ''}${t.rep ? ' 🔁 ' + t.rep : ''}${t.client ? ' 👤 ' + nomeCli(t.client) : ''}`);
  }
  md('Tarefas.md', T.join('\n') + '\n');
  if ((db.fin || []).length) { // financeiro em CSV (abre no Excel e no Google Planilhas)
    const q = (s) => '"' + String(s == null ? '' : s).replace(/"/g, '""') + '"';
    const L = [['Data', 'Tipo', 'Descrição', 'Categoria', 'Cliente', 'Forma', 'Valor', 'Situação', 'Parcela'].map(q).join(';')];
    // a versão que não vale sai na lista, mas com a coluna Valor vazia: a soma da planilha bate com a do app
    const valem = VS.valem(db.fin), val = (f) => (f.tipo === 'entrada' ? f.valor : -f.valor).toFixed(2).replace('.', ',');
    [...db.fin].sort((a, b) => a.data.localeCompare(b.data)).forEach((f) => { const ok = valem.has(f.id); L.push([f.data, f.tipo === 'entrada' ? 'Entrada' : 'Saída', f.desc, f.cat, nomeCli(f.client), f.forma,
      ok ? val(f) : '', ok ? (f.pago ? 'Pago' : 'Pendente') : 'Outra versão (não conta): ' + val(f), f.parc].map(q).join(';')); });
    out.push({ nome: 'Financeiro.csv', dados: Buffer.from('﻿' + L.join('\r\n'), 'utf8') });
  }
  // Rotina (hábitos e metas) e as ferramentas que a pessoa guardou
  const DOW = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
  const num = (v) => String(Math.round((Number(v) || 0) * 100) / 100).replace('.', ',');
  const habitos = db.habits || [], metas = db.goals || [], ferr = db.tools || [];
  if (habitos.length) {
    const L = ['# Hábitos', ''];
    for (const hb of habitos) {
      const dias = Object.keys(hb.log || {}).filter((d) => Number(hb.log[d]) > 0).sort().reverse();
      const freq = hb.freq === 'semana' ? ((hb.dias || []).length === 7 ? 'Todo dia' : (hb.dias || []).slice().sort().map((i) => DOW[i]).join(', ')) : hb.freq === 'vezes' ? `${hb.vezes || 1}x por semana` : 'Todo dia';
      L.push(`## ${hb.em || '🎯'} ${hb.nome || 'Hábito'}${hb.arq ? ' (arquivado)' : hb.pausa ? ' (pausado)' : ''}`, '', `- Frequência: ${freq}`);
      if ((Number(hb.alvo) || 1) > 1) L.push(`- Meta do dia: ${num(hb.alvo)} ${hb.un || ''}`.trim());
      if (hb.hora) L.push(`- Lembrete: ${hb.hora}`);
      if (hb.criado) L.push(`- Criado em: ${hb.criado}`);
      L.push(`- Dias marcados: ${dias.length}`, '');
      if (dias.length) { L.push('| Data | Feito |', '|---|---|'); dias.forEach((d) => L.push(`| ${d} | ${num(hb.log[d])} |`)); L.push(''); }
    }
    md('Rotina/Habitos.md', L.join('\n'));
  }
  if (metas.length) {
    const L = ['# Metas', ''];
    for (const g of metas) {
      const alvo = Number(g.alvo) || 0, atual = Number(g.atual) || 0;
      L.push(`## ${g.em || '🏁'} ${g.nome || 'Meta'}${g.arq ? ' (arquivada)' : ''}`, '', `- Progresso: ${num(atual)} de ${num(alvo)} ${g.un || ''}`.trim() + (alvo ? ` (${Math.min(100, Math.round((atual / alvo) * 100))}%)` : ''));
      if (g.prazo) L.push(`- Prazo: ${g.prazo}`);
      if (g.criado) L.push(`- Criada em: ${g.criado}`);
      if (g.feitoEm) L.push(`- Concluída em: ${g.feitoEm}`);
      L.push('');
      if ((g.hist || []).length) { L.push('### Avanços', ''); g.hist.forEach((x) => L.push(`- ${x.d || ''}: ${Number(x.v) < 0 ? '' : '+'}${num(x.v)}`)); L.push(''); }
    }
    md('Rotina/Metas.md', L.join('\n'));
  }
  if (ferr.length) {
    const GR = { video: 'IAs de vídeo', imagem: 'IAs de imagem', aberto: 'Código aberto', artcraft: 'Pacote ArtCraft', extras: 'Extras' };
    const L = ['# Minhas ferramentas', ''], grupos = {};
    for (const f of ferr) (grupos[GR[f.g] || 'Outras'] = grupos[GR[f.g] || 'Outras'] || []).push(f);
    for (const g of Object.keys(grupos)) {
      L.push(`## ${g}`, '');
      for (const f of grupos[g]) {
        const tx = [f.s ? 'Substitui ' + f.s + '.' : '', f.p || '', f.gr ? 'Grátis? ' + f.gr + '.' : '', f.onde ? 'Onde: ' + f.onde + '.' : ''].filter(Boolean).join(' ');
        L.push(`- ${f.u ? h.mdLink(f.n || f.u, f.u) : f.n || 'Ferramenta'}${f.arq ? ' (arquivada)' : ''}${tx ? ': ' + tx : ''}`);
      }
      L.push('');
    }
    md('Ferramentas.md', L.join('\n'));
  }
  const dentro = [`- ${db.items.length} itens da Biblioteca, um arquivo .md por item, numa pasta por tipo${h.anexos ? ', com os anexos ao lado' : ' (sem os anexos)'}`,
    `- ${(db.clients || []).length} clientes, na pasta Clientes`,
    ...(oportunidades.length ? [`- ${oportunidades.length} oportunidades no banco. As de clientes ativos no cadastro aparecem nas respectivas fichas`] : []),
    `- ${db.tasks.length} tarefas, em Tarefas.md`,
    `- ${(db.fin || []).length} lançamentos do Financeiro, em Financeiro.csv (abre no Excel e no Google Planilhas)`,
    `- ${habitos.length} hábitos e ${metas.length} metas, na pasta Rotina`, `- ${ferr.length} ferramentas guardadas, em Ferramentas.md`];
  md('LEIA-ME.md', `# Exportado do MyLoot\n\nO que vem neste ZIP:\n${dentro.join('\n')}\n\nO que não vem: a Lixeira, os pontos e conquistas e as configurações. Esta exportação serve para ler e usar fora do MyLoot; ela não volta para dentro do app. Para guardar tudo e poder restaurar, use Configurações → Dados e backup → Backup completo.\n\nPara usar no Obsidian: extraia este ZIP e abra a pasta como cofre (Abrir pasta como cofre).\n\nExportado em ${new Date().toLocaleString('pt-BR')}.\n`);
  return zip(out);
}

// ---------- backup com senha (AES-256-GCM, chave pelo scrypt) ----------
function cifrar(texto, senha) {
  const salt = crypto.randomBytes(16), iv = crypto.randomBytes(12);
  const chave = crypto.scryptSync(String(senha), salt, 32);
  const c = crypto.createCipheriv('aes-256-gcm', chave, iv);
  const dados = Buffer.concat([c.update(Buffer.from(texto, 'utf8')), c.final()]);
  return { formato: 'myloot-cripto', v: 1, salt: salt.toString('base64'), iv: iv.toString('base64'), tag: c.getAuthTag().toString('base64'), dados: dados.toString('base64') };
}
function decifrar(o, senha) {
  try {
    const chave = crypto.scryptSync(String(senha), Buffer.from(o.salt, 'base64'), 32);
    const d = crypto.createDecipheriv('aes-256-gcm', chave, Buffer.from(o.iv, 'base64'));
    d.setAuthTag(Buffer.from(o.tag, 'base64'));
    return Buffer.concat([d.update(Buffer.from(o.dados, 'base64')), d.final()]).toString('utf8');
  } catch (_) { throw new Error('Senha errada ou arquivo danificado.'); }
}

module.exports = { zip, markdown, cifrar, decifrar, crc32, zipPlano, zipFluxo, zipAbrir, zipExtrair, crcArquivo, RE_VERSOES, versoesLidas, mover, moverNovo, backupPlano, OFFICE, officeLimpo, abrirCompleto, nomeSeguro, impressao, casarAnexos, nomesAnexos, restaurarCompleto, aplicarAnexos, livre, MB };
