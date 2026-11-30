// Acesso pelo celular: o que fica guardado (configuração, aparelhos pareados e o que cada um pode ver).
// Mora em data/mobile, fora do db.json e do backup. Guarda só o resumo (SHA-256) da credencial de cada aparelho, nunca a credencial.
// Vale apenas nesta instalação: a pasta copiada para outro lugar é reconhecida e as credenciais dela são ignoradas.
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { execFile } = require('child_process');

const WIN = process.platform === 'win32';
const SEM_USO = 7 * 86400e3, VALIDADE = 30 * 86400e3; // sete dias sem uso, 30 dias no máximo
const MAX_APARELHOS = 10, MAX_ITENS = 500, AUDITORIA = 512 * 1024;
const NIVEIS = ['ver', 'pedir'];
const PADRAO = () => ({ ligado: false, porta: 4340, conta: '', origem: '', aparelhos: [] });
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
const HEX64 = /^[0-9a-f]{64}$/, ID = /^ap-[0-9a-f]{16}$/;
const ITEM = { chat: /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/, video: /^vj-[0-9a-f]{24}$/ };
const dorme = new Int32Array(new SharedArrayBuffer(4));

// endereço HTTPS exato que o Tailscale Serve mostra; nada além disso é aceito
function origemValida(v) {
  if (typeof v !== 'string' || v.length > 300) return null;
  let u; try { u = new URL(v.trim()); } catch (_) { return null; }
  if (u.protocol !== 'https:' || u.username || u.password || u.pathname !== '/' || u.search || u.hash) return null;
  if (!/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.){2,}ts\.net$/.test(u.hostname)) return null;
  return u.origin;
}
const contaValida = (v) => (typeof v === 'string' && /^[\x21-\x2b\x2d-\x7e]{3,254}$/.test(v.trim()) ? v.trim().toLowerCase() : null);
const portaValida = (v) => Number.isInteger(v) && v >= 1024 && v <= 65535;
const apelidoValido = (v) => {
  if (typeof v !== 'string' || v.length > 200) return null;
  const t = v.replace(/[\p{Cc}\p{Cf}\p{Cs}\p{Co}\p{Zl}\p{Zp}]/gu, ' ').replace(/\s+/g, ' ').trim();
  return t && t.length <= 40 ? t : null;
};
const numero = (v) => Number.isSafeInteger(v) && v > 0;

// confere campo a campo o que veio do disco: um aparelho estranho fica de fora, nunca entra pela metade
function aparelhoValido(a) {
  if (!a || typeof a !== 'object' || !ID.test(a.id) || !HEX64.test(a.hash) || !apelidoValido(a.apelido) || !contaValida(a.login) ||
      ![a.criadoEm, a.usoEm, a.expiraEm].every(numero) || a.expiraEm > a.criadoEm + VALIDADE) return null;
  const itens = { chat: {}, video: {} };
  for (const tipo of ['chat', 'video']) {
    for (const [id, n] of Object.entries((a.itens && a.itens[tipo]) || {}).slice(0, MAX_ITENS)) if (ITEM[tipo].test(id) && NIVEIS.includes(n)) itens[tipo][id] = n;
  }
  return { id: a.id, hash: a.hash, apelido: apelidoValido(a.apelido), login: contaValida(a.login), criadoEm: a.criadoEm, usoEm: a.usoEm, expiraEm: a.expiraEm, itens };
}

// Sessões abertas por este processo (uma por pasta). Ao sair, as íntegras deixam a marca de encerramento.
const sessoes = new Map();
const encerrarTodas = () => { for (const s of sessoes.values()) s.encerrar(); };
process.on('exit', encerrarTodas);

module.exports = function createMobileStore(data, { logger = () => {}, relogio = Date.now } = {}) {
  const dir = path.join(data, 'mobile'), arq = path.join(dir, 'acesso.json'), aud = path.join(dir, 'auditoria.jsonl');
  let est = PADRAO(), falha = '', aviso = '', sujo = false, perigo = '', dono = false, encerrado = false;
  const sessao = path.join(dir, 'sessao.json'), chaveSessao = path.resolve(dir);
  const pendencias = []; // outros arquivos desta pasta que ficaram por gravar: o acesso só volta depois deles

  const casa = () => { try { return os.homedir(); } catch (_) { return data; } };
  // ---------- nota de invalidação ----------
  // O que foi tirado e não pôde ser gravado no arquivo de sempre fica anotado num destes lugares (o primeiro que aceitar). Quem abre respeita a nota.
  // Esvaziar o arquivo é o que tira a nota.
  const lugares = (nome) => [path.join(dir, 'invalidado-' + nome + '.json'), path.join(data, 'mobile-invalidado-' + nome + '.json'),
    path.join(casa(), '.myloot-invalidado-' + sha(WIN ? path.resolve(data).toLowerCase() : path.resolve(data)).slice(0, 16) + '-' + nome + '.json')];
  function anotar(nome, valor) {
    for (const f of lugares(nome)) {
      try {
        const fd = fs.openSync(f, 'w', 0o600);
        try { fs.writeFileSync(fd, JSON.stringify(valor)); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
        return true;
      } catch (e) { logger('celular: nota de invalidação: ' + (e.code || e.message)); }
    }
    return false;
  }
  // [] = não há nota. Nota cortada ou ilegível conta como nota (null)
  function notas(nome) {
    const L = [];
    for (const f of lugares(nome)) {
      let t; try { t = fs.readFileSync(f, 'utf8'); } catch (e) { if (!['ENOENT', 'ENOTDIR'].includes(e.code)) L.push(null); continue; }
      if (t) try { L.push(JSON.parse(t)); } catch (_) { L.push(null); }
    }
    return L;
  }
  function limparNota(nome) {
    for (const f of lugares(nome)) try { if (fs.existsSync(f) && fs.statSync(f).size) fs.truncateSync(f, 0); } catch (e) { logger('celular: a nota de invalidação ficou: ' + (e.code || e.message)); }
  }

  // a pasta copiada para outro computador (ou restaurada ao lado) ganha outro número no disco
  function instalacao() {
    const st = fs.lstatSync(dir, { bigint: true });
    if (!st.isDirectory()) throw new Error('a pasta data/mobile não é uma pasta comum');
    const real = fs.realpathSync.native(dir);
    return sha((WIN ? real.toLowerCase() : real) + '|' + st.ino);
  }
  function preparar() {
    let nova = false;
    if (!fs.lstatSync(dir, { throwIfNoEntry: false })) { fs.mkdirSync(dir, { mode: 0o700 }); nova = true; }
    if (!fs.lstatSync(dir).isDirectory()) throw new Error('a pasta data/mobile não é uma pasta comum');
    if (!WIN) fs.chmodSync(dir, 0o700);
    // Windows: em disco fora do perfil outras contas do computador poderiam escrever; deixa só o usuário, o sistema e os administradores
    else if (nova && process.env.USERNAME) {
      const eu = (process.env.USERDOMAIN ? process.env.USERDOMAIN + '\\' : '') + process.env.USERNAME;
      execFile('icacls', [dir, '/inheritance:r', '/grant:r', eu + ':(OI)(CI)F', '*S-1-5-18:(OI)(CI)F', '*S-1-5-32-544:(OI)(CI)F'],
        { windowsHide: true, timeout: 10000 }, (e) => { if (e) logger('celular: não ajustei as permissões da pasta (' + (e.code || e.message) + ')'); });
    }
  }
  function carregar() {
    let t;
    try { t = fs.readFileSync(arq, 'utf8'); }
    catch (e) { if (e.code !== 'ENOENT') aviso = 'Não consegui ler os aparelhos pareados. O acesso pelo celular ficou desligado.'; return; }
    try {
      const o = JSON.parse(t);
      if (!o || o.v !== 1 || !Array.isArray(o.aparelhos)) throw new Error('formato');
      if (o.instalacao !== instalacao()) { aviso = 'Estes dados vieram de outra instalação. Configure e pareie os aparelhos de novo.'; return; }
      const conta = contaValida(o.conta), origem = origemValida(o.origem);
      const fechado = notas('acesso').length > 0;
      est = { ligado: !fechado && o.ligado === true && !!conta && !!origem && portaValida(o.porta), porta: portaValida(o.porta) ? o.porta : 4340, conta: conta || '', origem: origem || '', aparelhos: [] };
      if (fechado) aviso = 'Um aparelho ou permissão foi retirado e o disco não gravou. Por segurança, o acesso pelo celular ficou desligado: ligue e pareie de novo.';
      if (est.ligado) {
        if (!integra()) { est.ligado = false; aviso = 'O MyLoot não foi fechado por completo da última vez e não dá para garantir que tudo o que foi retirado ficou gravado. Por segurança, o acesso pelo celular ficou desligado: ligue e pareie de novo.'; }
        else try { marcar('aberta'); dono = true; }
        catch (e) { est.ligado = false; aviso = 'O disco não gravou, então o acesso pelo celular ficou desligado. Confira o espaço em disco, feche o MyLoot e abra de novo.'; logger('celular: sessão: ' + e.message); }
      }
      if (est.ligado) est.aparelhos = o.aparelhos.slice(0, MAX_APARELHOS).map(aparelhoValido).filter((a) => a && a.login === conta);
    } catch (e) {
      aviso = 'O arquivo dos aparelhos está danificado. O acesso pelo celular ficou desligado.';
      logger('celular: acesso.json ilegível (' + e.message + ')');
    }
  }
  // ---------- marca da sessão ----------
  // Se TODOS os lugares recusarem a nota de invalidação, o disco fica igual ao de antes e nada nele conta que um acesso foi retirado. Por isso a
  // prova é ao contrário: 'aberta' é gravada antes de o acesso valer, e só um encerramento com tudo gravado escreve 'fechada'. Quem abre e acha
  // 'aberta' de outro processo não devolve acesso nenhum.
  function marcar(estado) { escrever(sessao, { estado, pid: process.pid }); encerrado = estado === 'fechada'; }
  function integra() {
    let t; try { t = fs.readFileSync(sessao, 'utf8'); } catch (e) { return e.code === 'ENOENT'; } // dados de antes desta marca
    try {
      const o = JSON.parse(t);
      if (o.estado === 'fechada') return true;
      return o.estado === 'aberta' && o.pid === process.pid && !!sessoes.get(chaveSessao)?.gravada(); // reaberta no mesmo processo
    } catch (_) { return false; }
  }
  const gravada = () => dono && !perigo && !sujo;
  function encerrar() {
    if (!dono || encerrado) return;
    try { if (!gravada()) regravar(); if (gravada()) marcar('fechada'); } catch (e) { logger('celular: encerrar: ' + e.message); }
  }
  function trocar(de, para) {
    for (let n = 0; ; n++) {
      try { return fs.renameSync(de, para); }
      catch (e) { if (!WIN || n >= 10 || !['EPERM', 'EBUSY', 'EACCES'].includes(e.code)) throw e; Atomics.wait(dorme, 0, 0, 15); }
    }
  }
  function escrever(destino, o) {
    preparar();
    const tmp = destino + '.tmp', fd = fs.openSync(tmp, 'w', 0o600);
    try { fs.writeFileSync(fd, JSON.stringify({ v: 1, instalacao: instalacao(), ...o })); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
    trocar(tmp, destino);
    if (!WIN) try { const d = fs.openSync(dir, 'r'); try { fs.fsyncSync(d); } finally { fs.closeSync(d); } } catch (_) {} // a troca de nome também vai para o disco
  }
  // outros arquivos desta pasta (os pedidos do celular), com a mesma regra: só valem nesta instalação, e falha de disco para o acesso
  function gravarArquivo(nome, o) { try { escrever(path.join(dir, nome), o); } catch (e) { throw falhou(e); } }
  function lerArquivo(nome) {
    const f = path.join(dir, nome);
    let t; try { t = fs.readFileSync(f, 'utf8'); } catch (e) { if (e.code === 'ENOENT') return null; throw falhou(e); }
    try { const o = JSON.parse(t); if (o && o.v === 1 && o.instalacao === instalacao()) return o; } catch (_) {}
    logger('celular: ' + nome + ' ilegível ou de outra instalação; guardei à parte.');
    try { trocar(f, f + '.guardado-' + relogio()); } catch (e) { throw falhou(e); }
    return null;
  }
  function gravar(o) {
    if (o.ligado && !dono) marcar('aberta');
    escrever(arq, o);
    if (o.ligado) dono = true;
    limparNota('acesso'); // a nota só sai depois que o estado certo está no disco
    aviso = ''; sujo = false; perigo = '';
    for (const f of pendencias) if (!f()) return; // ainda falta gravar os pedidos: continua fechado
    falha = '';
  }
  // tira do caminho o que está no disco, por todas as vias, para uma reabertura não devolver o acesso. false = nenhuma funcionou
  function invalidar() {
    let ok = anotar('acesso', { em: relogio() });
    try { trocar(arq, arq + '.fechado'); ok = true; } catch (x) { if (x.code === 'ENOENT') ok = true; else logger('celular: o arquivo antigo ficou no lugar: ' + x.message); }
    if (!ok) try { fs.truncateSync(arq, 0); ok = true; } catch (x) { logger('celular: não invalidei o arquivo antigo: ' + (x.code || x.message)); }
    return ok;
  }
  function falhou(e) {
    falha = perigo || 'Não consegui gravar os dados do acesso pelo celular. Confira o espaço em disco.';
    logger('celular: gravação: ' + e.message);
    return Object.assign(new Error(falha), { status: 503, code: 'disk_error' });
  }
  // Muda o estado: primeiro no disco, depois na memória. Se a mudança só tira acesso (tira = true) e o disco falhar, ela vale na memória
  // e o arquivo antigo sai do lugar, para que uma reabertura não devolva o que foi tirado.
  function mudar(fn, tira) {
    // fechando, com a marca já gravada: uma mudança agora só vale se a marca voltar antes para 'aberta'
    if (encerrado) try { marcar('aberta'); } catch (e) { logger('celular: sessão: ' + e.message); throw Object.assign(new Error('O MyLoot está fechando e o disco não gravou. Nada foi mudado: abra de novo e refaça.'), { status: 503, code: 'closing' }); }
    const novo = structuredClone(est), r = fn(novo);
    try { gravar(novo); est = novo; }
    catch (e) {
      if (tira) {
        est = novo; sujo = true;
        perigo = invalidar() ? '' : 'O acesso foi retirado agora, mas o disco não gravou. Não feche o MyLoot: confira o espaço e a pasta data/mobile. O acesso pelo celular fica parado até gravar e, se o MyLoot fechar antes, volta desligado para você ligar e parear de novo.';
      }
      throw falhou(e);
    }
    return r;
  }
  // a gravação falhou antes: tenta de novo. Enquanto não gravar, nada remoto funciona
  function regravar() { if (!falha) return true; try { if (perigo && invalidar()) perigo = ''; gravar(est); return !falha; } catch (e) { falhou(e); return false; } }
  function auditar(op, decisao, aparelho) {
    try {
      preparar();
      if ((fs.statSync(aud, { throwIfNoEntry: false })?.size || 0) > AUDITORIA) trocar(aud, path.join(dir, 'auditoria.1.jsonl'));
      fs.appendFileSync(aud, JSON.stringify({ em: new Date(relogio()).toISOString(), op, decisao, ...(aparelho ? { aparelho } : {}) }) + '\n', { mode: 0o600 });
      return true;
    } catch (e) { falhou(e); return false; }
  }
  const vale = (a, agora = relogio()) => agora < a.expiraEm && agora < a.usoEm + SEM_USO && agora >= a.criadoEm - 86400e3;
  const aparelho = (id) => est.aparelhos.find((a) => a.id === id) || null;
  // procura pelo resumo da credencial, sempre olhando todos, em tempo constante
  function porToken(token) {
    const h = Buffer.from(sha(token), 'hex');
    let achado = null;
    for (const a of est.aparelhos) if (crypto.timingSafeEqual(Buffer.from(a.hash, 'hex'), h)) achado = a;
    return achado && vale(achado) ? achado : null;
  }
  function usou(a) {
    const agora = relogio();
    if (agora - a.usoEm < 5 * 60e3) return;
    mudar((e) => { const x = e.aparelhos.find((y) => y.id === a.id); if (x) x.usoEm = agora; });
  }
  function novoAparelho({ hash, apelido, login, substitui }) {
    return mudar((e) => {
      const agora = relogio();
      e.aparelhos = e.aparelhos.filter((a) => a.id !== substitui && vale(a, agora));
      if (e.aparelhos.length >= MAX_APARELHOS) throw Object.assign(new Error('Já existem ' + MAX_APARELHOS + ' aparelhos. Revogue um deles no computador.'), { status: 409, code: 'too_many' });
      const a = { id: 'ap-' + crypto.randomBytes(8).toString('hex'), hash, apelido, login, criadoEm: agora, usoEm: agora, expiraEm: agora + VALIDADE, itens: { chat: {}, video: {} } };
      e.aparelhos.push(a);
      return a;
    });
  }
  const tirarAparelhos = (teste) => mudar((e) => { e.aparelhos = e.aparelhos.filter((a) => !teste(a)); }, true);
  function permissao(id, tipo, item, nivel) {
    const tinha = aparelho(id)?.itens[tipo][item];
    mudar((e) => {
      const a = e.aparelhos.find((x) => x.id === id);
      if (!a) return;
      if (nivel && !a.itens[tipo][item] && Object.keys(a.itens[tipo]).length >= MAX_ITENS) throw Object.assign(new Error('Este aparelho já tem itens demais.'), { status: 409, code: 'too_many' });
      if (nivel) a.itens[tipo][item] = nivel; else delete a.itens[tipo][item];
    }, !nivel || (nivel === 'ver' && tinha === 'pedir'));
  }
  carregar();
  sessoes.set(chaveSessao, { encerrar, gravada });
  return { get estado() { return est; }, get falha() { return falha; }, get aviso() { return aviso; }, get sujo() { return sujo; },
    mudar, regravar, parar: falhou, gravarArquivo, lerArquivo, anotar, notas, limparNota, aoRegravar(f) { pendencias.push(f); }, auditar, vale, aparelho, porToken, usou, novoAparelho, tirarAparelhos, permissao, relogio };
};
Object.assign(module.exports, { encerrar: encerrarTodas, origemValida, contaValida, portaValida, apelidoValido, sha, NIVEIS, ITEM, SEM_USO, VALIDADE });
