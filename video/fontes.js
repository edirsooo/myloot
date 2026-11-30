'use strict';
const fs = require('fs');
const path = require('path');
const https = require('https');
const http = require('http');
const dns = require('dns');
const net = require('net');
const crypto = require('crypto');
const { Transform } = require('stream');
const { fileURLToPath } = require('url');
const { pastaReal } = require('./skills');
const { dentro } = require('./arquivos');
const { pipeline } = require('stream/promises');

const MAX = 500e6, TOTAL = 2e9, RESERVA = 100e6;
const MIMES = /^(audio\/[\w.+-]+|video\/[\w.+-]+|image\/(jpeg|png|gif|webp|avif|tiff|bmp|heic)|application\/(pdf|json|zip|x-subrip|vnd\.openxmlformats-officedocument\.[\w.-]+)|text\/(plain|markdown|vtt|x-srt))$/i;
const TIPOS = { mp3: 'audio/mpeg', wav: 'audio/wav', m4a: 'audio/mp4', ogg: 'audio/ogg', aac: 'audio/aac', flac: 'audio/flac', mp4: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm', mkv: 'video/x-matroska', png: 'image/png', jpeg: 'image/jpeg', jpg: 'image/jpeg', webp: 'image/webp', pdf: 'application/pdf', txt: 'text/plain', md: 'text/markdown', srt: 'application/x-subrip', vtt: 'text/vtt', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', json: 'application/json' };
const privada = () => Object.assign(new Error('O anexo aponta para um endereço local ou privado.'), { code: 'VIDEO_ENDERECO_PRIVADO' });

function link(url) {
  try {
    const u = new URL(url);
    if (/^https?:$/.test(u.protocol) && !u.username && !u.password) return u;
  } catch (_) {}
  return null;
}
function enderecoPublico(ip, ipPrivado) {
  if (ipPrivado(ip)) return false;
  if (net.isIPv6(ip)) return /^[23][0-9a-f]{3}:/i.test(ip) && !/^(2001:(?:0*[:1-9a-f]|db8:)|2002:)/i.test(ip);
  return net.isIPv4(ip) && !/^(192\.0\.(?:0|2)\.|192\.88\.99\.|198\.(?:18|19)\.|198\.51\.100\.|203\.0\.113\.|(?:24\d|25\d)\.)/.test(ip);
}
function resposta(url, auth, ipPrivado, saltos = 0) {
  const u = link(url);
  if (!u || saltos > 5) throw new Error('Endereço do anexo inválido.');
  const host = u.hostname.replace(/^\[|\]$/g, '');
  if (net.isIP(host) && !enderecoPublico(host, ipPrivado)) throw privada();
  const lookup = (nome, opcoes, cb) => dns.lookup(nome, { all: true, family: opcoes.family || 0 }, (e, ips) => {
    if (e) return cb(e);
    const publicos = ips.filter(({ address }) => enderecoPublico(address, ipPrivado));
    if (!publicos.length) return cb(privada());
    if (opcoes.all) return cb(null, publicos);
    cb(null, publicos[0].address, publicos[0].family);
  });
  const headers = auth && u.protocol === 'https:' && host === 'api.trello.com' ? { Authorization: auth } : {};
  return new Promise((ok, no) => {
    const rq = (u.protocol === 'https:' ? https : http).get(u, { headers, lookup, timeout: 30000 }, (res) => {
      if ([301, 302, 303, 307, 308].includes(res.statusCode) && res.headers.location) {
        res.destroy();
        try {
          const destino = new URL(res.headers.location, u);
          ok(resposta(destino, destino.origin === u.origin ? auth : null, ipPrivado, saltos + 1));
        } catch (e) { no(e); }
        return;
      }
      ok(res);
    });
    rq.on('timeout', () => rq.destroy(new Error('Anexo demorou a responder.')));
    rq.on('error', no);
  });
}
function nomeSeguro(nome) {
  return String(nome || 'anexo').normalize('NFC').replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').replace(/^[. ]+|[. ]+$/g, '').slice(0, 120) || 'anexo';
}
function pastas(texto) {
  const candidatas = new Set();
  const semPontuacao = (s) => s.replace(/[)'\]]+$/, '');
  const comURIsRemovidas = texto.replace(/\bfile:\/\/\/[^\s"<>]+/gi, (uri) => {
    candidatas.add(uri);
    return '';
  });
  for (const m of comURIsRemovidas.matchAll(/(?<![\w:/])(?:[A-Za-z]:[\\/](?![\\/])|\/(?:Users|home|Volumes|mnt|media|tmp|srv|opt|var)\/)[^\r\n"<>`|]+/g)) candidatas.add(m[0].trim());
  const pastasDetectadas = new Set(), pastasNaoEncontradas = [];
  for (const p of [...candidatas].slice(0, 20)) {
    const real = pastaReal(p) || pastaReal(semPontuacao(p));
    if (real) pastasDetectadas.add(real);
    else {
      try { pastasNaoEncontradas.push(fileURLToPath(semPontuacao(p))); }
      catch (_) { pastasNaoEncontradas.push(semPontuacao(p)); }
    }
  }
  return { pastasDetectadas: [...pastasDetectadas], pastasNaoEncontradas };
}
function marcaInternet(arquivo) {
  if (process.platform === 'win32') {
    try { fs.writeFileSync(arquivo + ':Zone.Identifier', '[ZoneTransfer]\r\nZoneId=3\r\n'); } catch (_) {}
  }
}
async function copiarOriginal(origem, destino, nome) {
  if (pastaReal(destino) !== destino) throw new Error('A pasta de materiais mudou.');
  const originais = pastaReal(path.join(destino, '01 - Originais'));
  const dir = originais && dentro(destino, originais) ? originais : destino;
  const parsed = path.parse(nome);
  const base = /^(?:con|prn|aux|nul|(?:com|lpt)[1-9])(?:\.|$)/i.test(nome) ? '_' + parsed.name : parsed.name;
  for (let n = 1; n <= 1000; n++) {
    const alvo = path.join(dir, base + (n === 1 ? '' : '-' + n) + parsed.ext);
    try {
      await fs.promises.copyFile(origem, alvo, fs.constants.COPYFILE_EXCL);
      marcaInternet(alvo);
      return alvo;
    } catch (e) { if (e.code !== 'EEXIST') throw e; }
  }
  throw new Error('Há muitas cópias com esse nome.');
}
module.exports = function fontes({ integracoes, readSecrets, ipPrivado, livre }) {
  async function obter(tipo, id, seg = readSecrets()) {
    let titulo, texto, anexos, fonte, subpaginas = [];
    if (tipo === 'trello') {
      const c = await integracoes.trelloCartao(seg.trello, id);
      titulo = c.nome;
      texto = [c.desc, ...(c.checklists || []).map((l) => [l.nome, ...l.itens.map((i) => (i.ok ? '[x] ' : '[ ] ') + i.nome)].join('\n')),
        ...(c.comentarios || []).map((i) => 'Comentário: ' + i.texto)].filter(Boolean).join('\n\n');
      anexos = c.anexos;
      fonte = { tipo, id, quadroId: c.quadro, listaId: c.lista, url: c.url };
    } else if (tipo === 'notion') {
      const c = await integracoes.notionPaginaVideo((seg.notion || {}).token, id);
      titulo = c.titulo;
      texto = [...Object.entries(c.props).filter(([, v]) => v !== null && v !== '').map(([k, v]) => k + ': ' + (typeof v === 'object' ? JSON.stringify(v) : v)),
        ...c.blocos.filter((b) => b.texto).map((b) => (b.tipo === 'to_do' ? (b.ok ? '[x] ' : '[ ] ') : '') + b.texto)].join('\n');
      ({ anexos, subpaginas } = c);
      fonte = { tipo, id, url: c.url };
    } else throw new Error('Escolha Trello ou Notion.');
    return { titulo, roteiroTexto: texto, fonte, anexos: anexos || [], subpaginas, ...pastas([texto, ...(anexos || []).map((a) => a.url).filter((u) => /^file:\/\/\//i.test(u || ''))].join('\n')) };
  }
  function publico(c) {
    return { ...c, anexos: c.anexos.map(({ id, nome, bytes, mime, upload, url, expiryTime }) => ({ id, nome, bytes, mime, upload, expiryTime, url: upload ? undefined : link(url)?.href })) };
  }
  async function preparar(c, pasta, escolhidos, seg, destino) {
    let usado = 0, indice = 0;
    const manifesto = [];
    const gravar = require('./arquivos').jsonAtomico;
    const arquivo = path.join(pasta, 'manifesto.json');
    gravar(arquivo, manifesto);
    let atualizado;
    for (const a of c.anexos) {
      const item = { anexoId: a.id, nomeOriginal: a.nome };
      if (!a.upload) item.fonteUrl = link(a.url)?.href;
      manifesto.push(item);
      if (!(escolhidos ? escolhidos.has(a.id) : a.upload)) item.status = a.upload ? 'não selecionado' : 'link';
      else {
        let part;
        try {
          if (a.bytes > MAX || usado >= TOTAL || (livre(pasta) ?? Infinity) < RESERVA) throw new Error('Limite de espaço atingido.');
          let url = a.url, auth;
          if (c.fonte.tipo === 'trello' && a.upload) {
            if (!/^[a-f\d]{24}$/i.test(a.id)) throw new Error('Anexo inválido.');
            url = 'https://api.trello.com/1/cards/' + encodeURIComponent(c.fonte.id) + '/attachments/' + a.id + '/download/' + encodeURIComponent(a.nome);
            auth = 'OAuth oauth_consumer_key="' + seg.trello.key + '", oauth_token="' + seg.trello.token + '"';
          }
          const notion = c.fonte.tipo === 'notion' && a.upload;
          const renovar = async () => {
            atualizado ||= await obter('notion', c.fonte.id, seg);
            return atualizado.anexos.find((x) => x.id === a.id && x.nome === a.nome)?.url;
          };
          const expirado = notion && Date.parse(a.expiryTime) <= Date.now();
          let rs = await resposta(expirado ? await renovar() : url, auth, ipPrivado);
          if (rs.statusCode === 403 && notion && !expirado) {
            rs.destroy();
            rs = await resposta(await renovar(), null, ipPrivado);
          }
          const nome = nomeSeguro(a.nome), ext = path.extname(nome).slice(1).toLowerCase();
          const tipo = String(rs.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
          const mime = tipo === 'application/octet-stream' && a.upload ? TIPOS[ext] : tipo;
          if (rs.statusCode !== 200 || !MIMES.test(mime || '') || Number(rs.headers['content-length']) > MAX) {
            rs.destroy();
            throw new Error('O serviço não entregou um arquivo de mídia ou documento compatível.');
          }
          // O prefixo deixa cada arquivo distinto no Windows e evita nomes reservados como CON.
          const local = path.join(pasta, (++indice) + '-' + nome);
          const hash = crypto.createHash('sha256');
          let tamanho = 0;
          const medidor = new Transform({ transform(buf, _, cb) {
            tamanho += buf.length; usado += buf.length;
            if (tamanho > MAX || usado > TOTAL || (livre(pasta) ?? Infinity) < RESERVA) return cb(new Error('Limite de espaço atingido.'));
            hash.update(buf); cb(null, buf);
          } });
          let arquivoPart;
          try { arquivoPart = await fs.promises.open(local + '.part', 'wx'); }
          catch (e) { rs.destroy(); throw e; }
          part = local + '.part';
          await pipeline(rs, medidor, arquivoPart.createWriteStream());
          if (!tamanho) throw new Error('O arquivo veio vazio.');
          fs.renameSync(part, local);
          part = null;
          marcaInternet(local);
          Object.assign(item, { arquivoLocal: local, mime, tamanho, sha256: hash.digest('hex'), status: 'ok' });
          if (destino) {
            try { item.copiaMateriais = await copiarOriginal(local, destino, nome); }
            catch (_) { item.erroCopia = 'Original salvo no MyLoot. Não foi possível copiar para a pasta de materiais.'; }
          }
        } catch (e) {
          if (part) {
            try {
              fs.truncateSync(part, 0);
              fs.renameSync(part, part.replace(/\.part$/, '.incompleto'));
            } catch (_) { /* mantém a indicação de arquivo incompleto se o disco estiver indisponível */ }
          }
          Object.assign(item, { status: 'erro', erro: e.code === 'VIDEO_ENDERECO_PRIVADO' ? e.message : 'Falha ao baixar. Confira o acesso ao arquivo e o espaço livre.' });
        }
      }
      gravar(arquivo, manifesto);
    }
    return manifesto;
  }
  return { obter, preparar, publico };
};
