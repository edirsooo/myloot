'use strict';
const fs = require('fs');
const path = require('path');
const { fileURLToPath } = require('url');
const { dentro } = require('./arquivos');

const limites = { arquivos: 1000, profundidade: 5, entradas: 20000 };
const tipos = {
  video: /\.(mp4|mov|mkv|webm|m4v|avi|mxf|mts|m2ts|mpg|mpeg|3gp)$/i,
  audio: /\.(mp3|wav|m4a|flac|ogg|opus|aac|aif|aiff|wma)$/i,
  imagem: /\.(png|jpe?g|webp|gif|bmp|tiff?|heic|heif|avif|svg|psd|dng|raw)$/i,
  texto: /\.(txt|md|docx?|pdf|rtf|srt|vtt|ass|csv|json|odt|fountain)$/i,
};
const ordem = ['video', 'audio', 'imagem', 'texto', 'outro'];
// roteiro e legenda entram na seleção inicial; o MP4 que o MyLoot já entregou nesta pasta não volta como material
const padrao = (nome, tipo) => !/^MyLoot-[a-f\d]{24}-v\d+\.mp4$/i.test(nome) &&
  (['video', 'audio', 'imagem'].includes(tipo) || (tipo === 'texto' && !/\.(json|csv)$/i.test(nome)));
// pastas de sistema e de programação, e arquivos que o sistema cria sozinho, não são material de vídeo
const ignorada = (nome) => /^(\.|\$RECYCLE\.BIN$|System Volume Information$|node_modules$|__pycache__$)/i.test(nome);
const ignorado = (nome) => /^(\.|~\$|thumbs\.db$|desktop\.ini$)/i.test(nome);
const igual = (a, b) => path.relative(a, b) === '';
function normalizar(valor) {
  let s = typeof valor === 'string' && valor.length <= 2048 ? valor.trim() : '';
  if (s.length > 1 && (/^(["']).*\1$/.test(s) || /^[“”].*[“”]$/.test(s))) s = s.slice(1, -1).trim();
  if (/^file:\/\//i.test(s)) {
    try { return fileURLToPath(s); } catch (_) { return ''; }
  }
  return s;
}
function erro(codigo, mensagem) { return { ok: false, codigo, mensagem }; }
function acesso(e) {
  if (e.code === 'ENOENT' || e.code === 'ENOTDIR') return erro('inexistente', 'Esse caminho não existe.');
  if (e.code === 'ELOOP') return erro('atalho', 'Escolha o caminho original, sem atalhos.');
  return erro('acesso', 'O MyLoot não conseguiu acessar esse caminho.');
}
function verificar(valor, arquivo = false, literal = false) {
  const entrada = literal ? valor : normalizar(valor);
  if (typeof entrada === 'string' && process.platform === 'win32') {
    if (/^[\\/]{2}[^\\/?.]/.test(entrada)) return erro('rede', 'Pastas de rede não são aceitas aqui. Copie a pasta para este computador.');
    if (/^[a-z]:$/i.test(entrada)) return erro('disco', 'Escolha uma pasta dentro do disco. Você indicou o disco inteiro.');
  }
  if (typeof entrada !== 'string' || entrada.length > 2048 || entrada.includes('\0') || !path.isAbsolute(entrada) ||
      /^[\\/]{2}/.test(entrada) || (process.platform === 'win32' &&
        (!/^[a-z]:[\\/]/i.test(entrada) || /[<>:"|?*\x00-\x1f]/.test(entrada.slice(2))))) {
    return erro('caminho', 'Esse caminho está incompleto. Use “Escolher pasta” ou cole o caminho inteiro.');
  }
  const caminho = path.resolve(entrada), raiz = path.parse(caminho).root;
  if (caminho === raiz) return erro('disco', 'Escolha uma pasta dentro do disco. Você indicou o disco inteiro.');
  try {
    let atual = raiz, info;
    for (const parte of path.relative(raiz, caminho).split(path.sep)) {
      atual = path.join(atual, parte);
      info = fs.lstatSync(atual);
      if (info.isSymbolicLink()) return erro('atalho', 'Escolha o caminho original, sem atalhos.');
    }
    if (arquivo && !info.isFile()) return erro('pasta', 'Esse caminho não é de um arquivo.');
    if (!arquivo && !info.isDirectory()) return erro('arquivo', 'Esse caminho é de um arquivo. Escolha uma pasta.');
    const real = fs.realpathSync(caminho);
    fs.accessSync(real, arquivo ? fs.constants.R_OK : fs.constants.R_OK | fs.constants.X_OK);
    return { ok: true, caminho: real, info };
  } catch (e) {
    if (process.platform === 'win32' && !fs.existsSync(raiz)) return erro('desconectado', 'O disco ' + raiz[0].toUpperCase() + ': não está conectado.');
    return acesso(e);
  }
}
function item(caminho, base, st) {
  const nome = path.basename(caminho), interno = !!base && dentro(base, caminho);
  const tipo = Object.keys(tipos).find((k) => tipos[k].test(nome)) || 'outro';
  return { nome, caminho, relativo: interno ? path.relative(base, caminho) : nome, externo: !interno, tipo,
    tamanho: st.size, data: st.mtime.toISOString(), marcado: padrao(nome, tipo) };
}
// pasta grande não trava a pessoa: mídia entra primeiro na lista e o que passar do limite fica de fora (cortes: quantidade)
function listar(base, recursivo = true, fora = null) {
  const achados = [], arquivos = [], cortes = new Set();
  let entradas = 0, diretos = 0;
  function visitar(pasta, nivel) {
    const dir = fs.opendirSync(pasta);
    try {
      let d;
      while ((d = dir.readSync())) {
        if (++entradas > limites.entradas) { cortes.add('quantidade'); break; }
        const caminho = path.join(pasta, d.name);
        let st = d;
        // arquivo guardado na nuvem pode chegar sem tipo
        if (!d.isFile() && !d.isDirectory() && !d.isSymbolicLink()) {
          try { st = fs.lstatSync(caminho); }
          catch (_) { cortes.add('acesso'); continue; }
        }
        if (st.isFile()) {
          if (ignorado(d.name)) continue;
          if (nivel === 0) diretos++;
          achados.push([caminho, ordem.indexOf(Object.keys(tipos).find((k) => tipos[k].test(d.name)) || 'outro')]);
        } else if (st.isDirectory() && recursivo && !ignorada(d.name) && !(fora && igual(fora, caminho))) {
          if (nivel >= limites.profundidade) cortes.add('profundidade');
          else {
            try { visitar(caminho, nivel + 1); }
            catch (_) { cortes.add('acesso'); }
            if (entradas > limites.entradas) break;
          }
        }
      }
    } finally { dir.closeSync(); }
  }
  visitar(base, 0);
  if (achados.length > limites.arquivos) { cortes.add('quantidade'); achados.sort((a, b) => a[1] - b[1]); }
  for (const [caminho] of achados.slice(0, limites.arquivos)) {
    try { arquivos.push(item(caminho, base, fs.lstatSync(caminho))); }
    catch (_) { cortes.add('acesso'); }
  }
  arquivos.sort((a, b) => a.relativo.localeCompare(b.relativo, 'pt-BR'));
  return { arquivos, cortes: [...cortes], limites, diretos, total: achados.length };
}
function soltos(caminhos, base) {
  if (!Array.isArray(caminhos) || caminhos.length > limites.arquivos) {
    return erro('quantidade', 'Escolha até ' + limites.arquivos + ' arquivos.');
  }
  const resultado = new Map();
  for (const c of caminhos) {
    // O seletor e a listagem já devolvem caminhos completos. Preserve caracteres no nome.
    const v = verificar(c, true, typeof c === 'string' && path.isAbsolute(c));
    if (!v.ok) return v;
    resultado.set(v.caminho, item(v.caminho, base, v.info));
  }
  return { ok: true, arquivos: [...resultado.values()] };
}

module.exports = { normalizar, verificar, listar, soltos, acesso, igual, limites };
