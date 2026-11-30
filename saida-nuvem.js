// A sincronização entre computadores (até a 2.30) saiu. A pasta configurada só pode fornecer anexos para leitura.
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');

module.exports = function (DATA, ctx) {
  const FICHA = path.join(DATA, 'nuvem-saiu.json'), AQUI = path.dirname(ctx.ANX);
  const ler = (f) => { try { const o = JSON.parse(fs.readFileSync(f, 'utf8').replace(/^﻿/, '')); return o && typeof o === 'object' && !Array.isArray(o) ? o : null; } catch (_) { return null; } };

  // a ficha estragada não vira ficha vazia: sem saber quais nomes vieram de outro computador, nenhum é procurado só pelo nome (`incerto`) e a
  // pessoa confirma a pasta. O que havia fica guardado ao lado.
  const fichaRuim = () => fs.existsSync(FICHA) && !ler(FICHA);
  function anotar(muda) {
    const ruim = fichaRuim();
    if (ruim) fs.copyFileSync(FICHA, path.join(DATA, 'nuvem-saiu.estragado-' + Date.now() + '.json'));
    ctx.gravar(FICHA, JSON.stringify({ ...(ler(FICHA) || {}), ...(ruim ? { incerto: true } : {}), ...muda })); memo = null;
  }

  // só conta como "usava" quem chegou a ligar numa pasta (o app criava nuvem.json para todo mundo, desligado e sem pasta)
  function antiga() {
    const est = path.join(DATA, 'nuvem-estado.json'), temEst = fs.existsSync(est);
    const c = ler(path.join(DATA, 'nuvem.json')) || {};
    let base = typeof c.pasta === 'string' && c.pasta.trim() ? path.join(c.pasta.trim(), 'MyLoot-sync') : '';
    if (!base && temEst) { const e = ler(est); base = e && typeof e.pasta === 'string' ? e.pasta : ''; } // nuvem.json estragado: o estado também diz a pasta
    if (!base || !(c.on || c.ultima || c.pausa || temEst)) return null;
    return { pasta: base, ligada: !!c.on, ultima: Number(c.ultima) || 0 };
  }
  // pastas antigas onde procurar anexos: a deste computador e a que veio com um arquivo de aparelho (MyLoot-sync/aparelhos) trazido no Juntar
  function pastas() { const n = antiga(), f = ler(FICHA) || {}; return [...new Set([n && n.pasta, f.pasta, ...(Array.isArray(f.pastas) ? f.pastas : [])].filter((p) => p && typeof p === 'string'))]; }
  // em que pasta MyLoot-sync está o arquivo deste aparelho (só procura; nada é gravado)
  function candidatas() { const casa = os.homedir(); return [...new Set([...pastas(), ...[...ctx.drives(), ...['OneDrive', 'Dropbox'].map((x) => path.join(casa, x))].map((x) => path.join(x, 'MyLoot-sync'))])]; }
  function pastasDoAparelho(id, pastas) {
    if (!/^[a-z0-9]{1,40}$/i.test(String(id || ''))) return [];
    return pastas.filter((p) => {
      const doc = ler(path.join(p, 'aparelhos', id + '.json'));
      return doc && doc.app === 'myloot' && doc.id === id;
    });
  }
  function arquivoExiste(f) {
    try { return fs.statSync(f).isFile(); }
    catch (_) { return false; }
  }
  function pendencias(nomes, aparelho) {
    const arquivos = [...nomes].filter(ctx.nomeSeguro);
    const locais = arquivos.length || aparelho ? candidatas() : [];
    const origens = aparelho ? pastasDoAparelho(aparelho.id, locais) : [];
    const pendentes = [], conferir = [];
    for (const arquivo of arquivos) {
      const local = path.join(ctx.ANX, arquivo);
      const caminhos = locais.map((p) => path.join(p, 'anexos', real(arquivo))).filter(arquivoExiste);
      if (!arquivoExiste(local)) pendentes.push({ arquivo, caminhos });
      // O registro legado não contém a impressão digital dos bytes esperados.
      else if (caminhos.length) conferir.push({ arquivo, caminhos });
    }
    // todas as pastas onde apareceu algo deste backup: a pessoa confirma depois qual delas é a origem (nada é ligado sozinho pelo nome)
    const pastas = [...new Set([...origens, ...pendentes.flatMap((x) => x.caminhos.map((c) => path.dirname(path.dirname(c))))])];
    return { faltam: pendentes.length, pendentes, conferir, pasta: origens.length === 1 ? origens[0] : '', pastas };
  }
  function lembrarPasta(p) { if (!p || pastas().includes(p)) return; const f = ler(FICHA) || {}; anotar({ pastas: [...(Array.isArray(f.pastas) ? f.pastas : []), p] }); } // dois PCs antigos podem ter duas pastas
  // ---------- anexos da pasta antiga: SOMENTE LEITURA ----------
  // A 2.30 procurava em <pasta>/MyLoot-sync/anexos/<nome do arquivo no registro>, só quando o arquivo não existia em data/anexos.
  // Aqui vale o mesmo caminho, sem procurar em outro lugar e sem comparar nome nem tamanho. Nada é gravado, trocado ou apagado na pasta.
  const VALE = 3000; let memo = null;
  const dentro = (base, f) => { const r = path.relative(base, f); return !!r && r !== '..' && !r.startsWith('..' + path.sep) && !path.isAbsolute(r); };
  function raiz() {
    if (memo && Date.now() - memo.quando < VALE) return memo;
    let c = {}; try { c = JSON.parse(fs.readFileSync(path.join(DATA, 'nuvem.json'), 'utf8')) || {}; } catch (_) {} // ilegível: a 2.30 também ficava sem pasta
    const pasta = typeof c.pasta === 'string' ? c.pasta : '', f = ler(FICHA) || {};
    const m = { quando: 0, pasta, id: c.id, ligada: !!c.on, dir: pasta ? path.join(pasta, 'MyLoot-sync', 'anexos') : '', real: '', motivo: '', incerto: !!f.incerto || fichaRuim(), deOutro: new Set(Array.isArray(f.deOutro) ? f.deOutro : []) };
    if (!pasta) m.motivo = 'sem';
    else {
      try {
        const base = fs.realpathSync(pasta);
        try {
          m.real = fs.realpathSync(m.dir);
          if (!dentro(base, m.real)) { m.real = ''; m.motivo = 'atalho'; }
        } catch (e) { m.motivo = e.code === 'ENOENT' && fs.existsSync(path.join(pasta, 'MyLoot-sync')) ? 'ausente' : 'fora'; }
      } catch (_) { m.motivo = 'fora'; }
    }
    m.quando = Date.now();
    return (memo = m);
  }
  const WIN = process.platform === 'win32';
  // um nome simples, que não sai da pasta (o mesmo path.basename da 2.30 já tirou os "../")
  const nomeSimples = (n) => !!n && n !== '.' && n !== '..' && path.basename(n) === n && !/[/\x00]/.test(n) && !(WIN && /[\\:]/.test(n));
  function motivoTxt(k) {
    const p = raiz().pasta;
    return {
      sem: 'O arquivo não está neste computador.',
      desligada: 'O arquivo não está neste computador e a sincronização antiga já estava desligada. Em Configurações → Dados e backup, use “Trazer todos os anexos para este computador”.',
      nome: 'O nome do arquivo não pode ser usado para procurar na pasta antiga.',
      origem: 'O registro veio de outro computador ou de um backup sem este anexo, e ele não é procurado só pelo nome na pasta antiga daqui. Traga o Backup completo (com anexos) do computador de origem ou confirme a pasta em Configurações → Dados e backup.',
      fora: 'Não consegui abrir a pasta antiga da sincronização (' + p + '). Confira se o Google Drive, OneDrive ou Dropbox está aberto neste computador e tente de novo. O resto do MyLoot continua funcionando.',
      ausente: 'O arquivo não está neste computador nem na pasta antiga da sincronização (' + p + '). Procure no outro computador.',
      atalho: 'Na pasta antiga há um atalho para fora dela no lugar do arquivo. Por segurança, o MyLoot não abre.',
      tipo: 'Na pasta antiga há uma pasta no lugar do arquivo.',
      pasta: 'Em data/anexos há uma pasta no lugar do arquivo.',
      leitura: 'O arquivo está na pasta antiga, mas não consegui ler. Confira a internet e se o programa da nuvem está aberto, e tente de novo.',
      mudou: 'O arquivo mudou na pasta antiga durante a cópia, então não copiei. Espere a nuvem terminar e tente de novo.',
      espaco: 'Falta espaço neste computador para copiar o arquivo.',
      gravar: 'Não consegui gravar o arquivo neste computador.',
    }[k] || 'Não consegui abrir o arquivo.';
  }
  const nao = (motivo) => ({ motivo, txt: motivoTxt(motivo) });
  const local = (n) => path.join(ctx.ANX, n);
  const temLocal = (n) => fs.existsSync(local(n)); // o que está no computador vale, como na 2.30
  function localizar(n, desligada) {
    const r = raiz();
    if (r.motivo === 'sem') return nao('sem');
    if (!r.ligada && !desligada) return nao('desligada');
    if (!nomeSimples(n)) return nao('nome');
    if (r.incerto || r.deOutro.has(n)) return nao('origem');
    if (!r.real) return nao(r.motivo);
    try {
      const real = fs.realpathSync(path.join(r.dir, n));
      if (!dentro(r.real, real)) return nao('atalho');
      const st = fs.statSync(real);
      return st.isFile() ? { arq: real, st } : nao('tipo');
    } catch (e) {
      if (e.code === 'ENOENT') { memo = null; return nao(raiz().motivo || 'ausente'); }
      return nao('leitura');
    }
  }
  // ---------- pastas antigas lembradas (a daqui e as achadas no Juntar) ----------
  // o arquivo na pasta p (MyLoot-sync), com o mesmo cuidado do localizar
  // o nome original de um anexo que espera num nome próprio (o comprido demais não cabe no nome próprio e fica anotado)
  function real(n) { for (let i = 0; i < 20; i++) { const m = reais.get(n) || ctx.nomeReal(n); if (m === n) return n; n = m; } return n; }
  const reais = new Map(Object.entries((ler(FICHA) || {}).reais || {}));
  function lembrarReais(trocas) {
    const novos = [...trocas].filter(([velho, novo]) => ctx.nomeReal(novo) === novo && reais.get(novo) !== velho);
    if (!novos.length) return;
    for (const [velho, novo] of novos) reais.set(novo, velho);
    anotar({ reais: Object.fromEntries(reais) });
  }
  function em(p, nome) {
    const n = real(nome);
    if (!nomeSimples(n)) return nao('nome');
    let base;
    try { base = fs.realpathSync(p); } catch (_) { return nao('fora'); }
    try {
      const real = fs.realpathSync(path.join(p, 'anexos', n));
      if (!dentro(base, real)) return nao('atalho');
      const st = fs.statSync(real);
      return st.isFile() ? { arq: real, st } : nao('tipo');
    } catch (e) { return nao(e.code === 'ENOENT' || e.code === 'ENOTDIR' ? 'ausente' : 'leitura'); }
  }
  // a pessoa confirma ANEXOS, cada um com a sua pasta: { nome do arquivo: pasta }. Um arquivo que aparecer depois na mesma pasta não foi confirmado
  function vinculos() { const f = ler(FICHA) || {}; return new Map(f.vinculos && typeof f.vinculos === 'object' && !Array.isArray(f.vinculos) ? Object.entries(f.vinculos) : []); }
  // o da pasta que a pessoa confirmou para este anexo (e só dela) ou, sem confirmação, o da pasta antiga daqui
  function onde(n, desligada) {
    const p = vinculos().get(n);
    if (!p) return localizar(n, desligada);
    const x = em(p, n);
    return x.arq ? x : { motivo: 'confirmada', txt: 'Você confirmou que este arquivo vem de ' + p + ', mas ele não abre lá agora. Confira se essa pasta está acessível e tente de novo.' };
  }
  // tudo o que há com esse nome nas pastas antigas, sem decidir qual vale (para comparar e avisar)
  function versoes(n) {
    const L = [], vistos = new Set();
    for (const x of [localizar(n, true), ...pastas().map((p) => em(p, n))]) {
      if (!x.arq) { if (['leitura', 'atalho'].includes(x.motivo)) L.push(x); }
      else if (!vistos.has(x.arq)) { vistos.add(x.arq); L.push(x); }
    }
    return L;
  }
  // o arquivo desse nome pode estar (ou ainda aparecer) fora deste computador? '' = não há de onde vir; 'esperar' = está lá, ou não dá para saber
  // agora; 'falta' = procurei em todas as pastas e não achei, o que NÃO quer dizer que não venha. Só '' deixa reconstituir um arquivo nesse nome.
  function origem(n) {
    const r = raiz(), v = vinculos().get(n);
    const ilegivel = r.incerto || (!antiga() && ['nuvem.json', 'nuvem-estado.json'].some((f) => { const c = path.join(DATA, f); return fs.existsSync(c) && !ler(c); })); // havia uma pasta, só não dá para saber qual
    if (!ilegivel && !v && r.motivo === 'sem' && !pastas().length && !r.deOutro.has(n)) return '';
    const L = [localizar(n, true), ...[...pastas(), ...(v ? [v] : [])].map((p) => em(p, n))];
    return ilegivel || L.some((x) => x.arq || !['ausente', 'sem', 'origem'].includes(x.motivo)) ? 'esperar' : 'falta';
  }
  // certeza de que este nome não abre nada aqui nem tem de onde vir sozinho (o que não se sabe não é "nada")
  const nada = (n) => !temLocal(n) && !raiz().incerto && !vinculos().has(n) && (raiz().deOutro.has(n) || (real(n) !== n && !localizar(n, true).arq) || origem(n) === '');
  // pastas lembradas que têm anexos citados aqui e que não vieram: a pessoa confirma a pasta e o MyLoot copia
  const semLocal = (db, V) => [...ctx.citados(db)].filter((n) => !temLocal(n) && (V.has(n) || !localizar(n, true).arq));
  function origens(db, rot) {
    const V = vinculos(), faltam = semLocal(db, V);
    // a daqui (data/anexos) também conta: o registro veio sem o arquivo e sem prova de que é o mesmo, e só a pessoa sabe se é
    return [...pastas(), AQUI].map((p) => { const L = faltam.filter((n) => em(p, n).arq); return { pasta: p, aqui: p === AQUI, confirmada: L.every((n) => V.get(n) === p), arquivos: L.map(rot) }; }).filter((x) => x.arquivos.length);
  }
  // por que não veio: se uma pasta achada no Juntar tem o arquivo, diz onde e o que fazer
  function semTrazer(n, o) {
    if (['sem', 'origem', 'ausente', 'desligada'].includes(o.motivo) && em(AQUI, n).arq) return TXT_AQUI;
    const p = ['sem', 'origem', 'ausente'].includes(o.motivo) && pastas().find((x) => em(x, n).arq);
    return p ? 'O arquivo está em ' + path.join(p, 'anexos') + ', mas ainda não foi trazido. Se essa é a pasta do outro computador, confirme em Configurações → Dados e backup e o MyLoot copia para cá.' : o.txt;
  }
  const TXT_AQUI = 'O registro veio de um backup sem este arquivo. Aqui há um arquivo com o mesmo nome, mas não dá para saber se o conteúdo é o mesmo. Escolha em Configurações → Dados e backup.';
  // `mostrados`: os nomes que a pessoa viu na tela ao confirmar. O que surgiu depois disso fica para uma nova confirmação
  function confirmarOrigem(p, mostrados) {
    const pasta = [...pastas(), AQUI].find((x) => x === p);
    if (!pasta) throw Object.assign(new Error('Não conheço essa pasta. Abra esta tela de novo e tente outra vez.'), { status: 400 });
    if (trabalho && trabalho.rodando) throw Object.assign(new Error('Já estou trazendo anexos. Espere terminar e confirme de novo.'), { status: 409 });
    const V = vinculos(), vistos = Array.isArray(mostrados) ? new Set(mostrados) : null;
    let mudou = false;
    for (const n of semLocal(ctx.readDB().db, V)) if ((!vistos || vistos.has(n)) && V.get(n) !== pasta && em(pasta, n).arq) { V.set(n, pasta); mudou = true; }
    if (mudou) anotar({ vinculos: Object.fromEntries(V) });
    return trazerTodos();
  }
  const citado = (n) => ctx.citados(ctx.readDB().db).has(n);
  // o arquivo daqui ou, se faltar, o da pasta antiga (para abrir, baixar e exportar). Quem chama já sabe que um registro cita esse nome
  const achar = (n) => (n && temLocal(n) ? { arq: local(n) } : onde(n));
  const acharCitado = (n) => { if (n && temLocal(n)) return { arq: local(n) }; const o = (raiz().motivo !== 'sem' || vinculos().has(n)) && citado(n) ? onde(n) : nao('sem'); return !o.arq && n && nomeSimples(n) && em(AQUI, n).arq ? { ...o, txt: TXT_AQUI } : o; };

  // o mesmo, já conferindo que o da pasta antiga abre: arquivo "só na nuvem" aparece na pasta mas não abre sem internet
  async function abrir(n) {
    const o = acharCitado(n);
    if (!o.arq || !o.st) return o;
    try { const fd = await fs.promises.open(o.arq, 'r'); try { await fd.read(Buffer.alloc(1), 0, 1, 0); } finally { await fd.close(); } return o; }
    catch (_) { return nao('leitura'); }
  }

  // registros que chegaram (Juntar, restaurar) citando arquivo que não veio e que aqui ninguém conhecia: o nome não é ligado à pasta daqui
  function marcarDeOutro(nomes) {
    memo = null;
    const r = raiz(), n0 = r.deOutro.size;
    for (const n of nomes) if (!temLocal(n)) r.deOutro.add(n); // também sem pasta configurada: uma pode ser achada depois
    if (r.deOutro.size !== n0) anotar({ deOutro: [...r.deOutro] });
  }

  async function resumoDe(arq, para) {
    const h = crypto.createHash('sha256'); let n = 0;
    const fd = para ? await fs.promises.open(para, 'wx') : null;
    try {
      for await (const b of fs.createReadStream(arq)) {
        h.update(b); n += b.length;
        if (fd) for (let i = 0; i < b.length;) { try { i += (await fd.write(b, i)).bytesWritten; } catch (e) { e.gravando = true; throw e; } }
      }
      if (fd) await fd.sync();
    } finally { if (fd) await fd.close(); }
    return h.digest('hex') + ':' + n;
  }
  // põe o arquivo pronto no lugar sem nunca trocar um que já exista
  function entrar(tmp, dst) {
    try { fs.linkSync(tmp, dst); return; } catch (e) { if (e.code === 'EEXIST') throw e; }
    const fd = fs.openSync(dst, 'wx'); fs.closeSync(fd); // disco sem esse recurso (exFAT): reserva o nome e troca só a própria reserva
    try { fs.renameSync(tmp, dst); }
    catch (e) { try { if (fs.statSync(dst).size === 0) fs.unlinkSync(dst); } catch (_) {} throw e; }
  }
  const emCopia = new Map();
  function copiar(n, desligada) {
    if (!emCopia.has(n)) emCopia.set(n, copiar0(n, desligada).finally(() => emCopia.delete(n)));
    return emCopia.get(n);
  }
  async function copiar0(n, desligada) {
    if (temLocal(n)) return { estado: 'ja' };
    const o = onde(n, desligada);
    if (!o.arq) return { estado: 'falhou', ...o, txt: semTrazer(n, o) };
    const livre = ctx.livre(DATA);
    if (livre != null && o.st.size > livre - 50e6) return { estado: 'falhou', ...nao('espaco') };
    const tmp = path.join(DATA, 'tmp-nuvem-' + crypto.randomBytes(8).toString('hex'));
    try {
      let h;
      try { h = await resumoDe(o.arq, tmp); }
      catch (e) { return { estado: 'falhou', ...nao(e.code === 'ENOSPC' ? 'espaco' : e.gravando || e.path === tmp ? 'gravar' : 'leitura') }; }
      const st2 = fs.statSync(o.arq);
      if (st2.size !== o.st.size || st2.mtimeMs !== o.st.mtimeMs || h !== await resumoDe(o.arq)) return { estado: 'falhou', ...nao('mudou') };
      if (h !== await resumoDe(tmp)) return { estado: 'falhou', ...nao('gravar') };
      try { fs.utimesSync(tmp, o.st.atime, o.st.mtime); } catch (_) {}
      const de = onde(n, desligada);
      if (!de.arq || de.arq !== o.arq) return { estado: 'falhou', ...nao('mudou') };
      try { entrar(tmp, local(n)); }
      catch (e) { return e.code === 'EEXIST' && temLocal(n) ? { estado: 'ja' } : { estado: 'falhou', ...nao('gravar') }; }
      ctx.marcaInternet(local(n));
      return { estado: 'copiado' };
    } catch (_) { return { estado: 'falhou', ...nao('leitura') }; }
    finally { try { if (fs.existsSync(tmp)) fs.unlinkSync(tmp); } catch (_) {} }
  }
  // para Abrir e Mostrar na pasta: o programa de fora pode gravar no arquivo, então ele nunca recebe o da pasta antiga
  async function trazerUm(n) {
    if (n && temLocal(n)) return { ok: true };
    if ((raiz().motivo === 'sem' && !vinculos().has(n)) || !citado(n)) return nao('sem');
    const r = await copiar(n);
    return r.estado === 'falhou' ? r : { ok: true };
  }

  // nome que aparece na tela: o do anexo e o do item
  function rotulos(db) {
    const m = new Map();
    const ve = (o) => { for (const a of (o && Array.isArray(o.attachments) ? o.attachments : [])) { const n = a && path.basename(String(a.file || '')); if (n && !m.has(n)) m.set(n, { nome: String(a.name || n), item: String(o.title || '') }); } };
    (db.items || []).forEach(ve); (db.trash || []).forEach((t) => ve(t && t.data));
    return (n) => ({ arquivo: n, nome: n, item: '', ...(m.get(n) || (ctx.naVersao && ctx.naVersao(n))) });
  }

  // ---------- "Trazer todos os anexos para este computador" ----------
  let trabalho = null;
  function trazerTodos() {
    if (trabalho && trabalho.rodando) return trabalho;
    memo = null;
    const { db } = ctx.readDB(), L = [...ctx.citados(db)], rot = rotulos(db);
    const t = trabalho = { rodando: true, feitos: 0, total: L.length, quando: Date.now(), resultado: [] };
    (async () => {
      for (const n of L) {
        let r;
        try { r = temLocal(n) ? await comparar(n) : await copiar(n, true); } catch (_) { r = { estado: 'falhou', ...nao('leitura') }; }
        t.resultado.push({ ...rot(n), estado: r.estado, txt: r.txt || '', caminho: r.caminho || '' }); t.feitos++;
        await new Promise((ok) => setImmediate(ok));
      }
    })().finally(() => { t.rodando = false; });
    return t;
  }
  async function comparar(n) {
    const o = localizar(n, true); let st; try { st = fs.statSync(local(n)); } catch (_) {}
    if (!st || !st.isFile()) return { estado: 'falhou', ...nao('pasta') };
    const { dif, sem } = await diferencas(n, versoes(n));
    if (dif.length) return { estado: 'diferente', caminho: dif.map((x) => x.arq).join(' · '), txt: TXT_DIF };
    if (o.arq && sem.length) return { estado: 'semcomparar', txt: 'Já está neste computador. Não consegui ler o da pasta antiga para comparar.' };
    if (!o.arq) return ['leitura', 'fora', 'atalho'].includes(o.motivo) ? { estado: 'semcomparar', txt: 'Já está neste computador, mas não deu para comparar. ' + o.txt } : { estado: 'ja' };
    return { estado: 'ja' };
  }
  const TXT_DIF = 'O deste computador continua valendo. Na pasta antiga há outro arquivo com o mesmo nome e conteúdo diferente; ele também continua lá.';

  // ---------- o daqui × os das pastas antigas, pelos bytes (tamanho igual não quer dizer conteúdo igual) ----------
  const digeridos = new Map(), chaveDe = (arq) => { const s = fs.statSync(arq); return [arq, s.size, s.mtimeMs, s.ctimeMs, s.ino].join('|'); };
  // ate: até quando esperar (a tela não pode ficar presa num arquivo enorme ou que a nuvem ainda vai baixar)
  async function digerir(arq, ate) {
    const k = chaveDe(arq), ja = digeridos.get(k);
    if (ja && Date.now() - ja.quando < 600000) return ja.h;
    if (ate && Date.now() >= ate) throw new Error('tempo');
    const h = await (ate ? resumoAte(arq, ate) : resumoDe(arq));
    if (chaveDe(arq) !== k) throw new Error('mudou');
    if (digeridos.size > 5000) digeridos.clear();
    digeridos.set(k, { h, quando: Date.now() });
    return h;
  }
  function resumoAte(arq, ate) {
    return new Promise((ok, no) => {
      const h = crypto.createHash('sha256'), s = fs.createReadStream(arq); let n = 0;
      const t = setTimeout(() => { no(new Error('tempo')); s.destroy(); }, Math.max(1, ate - Date.now()));
      s.on('data', (b) => { h.update(b); n += b.length; }).on('end', () => { clearTimeout(t); ok(h.digest('hex') + ':' + n); }).on('error', (e) => { clearTimeout(t); no(e); });
    });
  }
  async function diferencas(n, V, ate) {
    const dif = [], sem = []; let st, meu;
    try { st = fs.statSync(local(n)); meu = fs.realpathSync(local(n)); } catch (_) { return { dif, sem }; }
    for (const x of V) {
      if (!x.arq) sem.push(x);
      else if (x.arq === meu) continue;
      else if (x.st.size !== st.size) dif.push(x);
      else try { if (await digerir(local(n), ate) !== await digerir(x.arq, ate)) dif.push(x); } catch (_) { sem.push(x); }
    }
    return { dif, sem };
  }

  // ---------- backup completo ----------
  // anexos citados que não estão em data/anexos: os que dá para ler na pasta antiga entram no ZIP; os outros são ditos, um a um
  const lidos = new Map();
  async function paraBackup(conferir) {
    memo = null;
    const { db } = ctx.readDB(), rot = rotulos(db), anexos = [], faltaram = [], aConferir = [], r0 = raiz(); let semPasta = 0;
    const jaVai = (nome) => anexos.some((a) => a.nome === 'anexos/' + nome);
    // a outra versão entra ao lado, com um nome tirado do conteúdo; a daqui continua sendo a que os registros abrem
    const aoLado = async (n, x) => {
      const diz = (txt) => aConferir.push({ ...rot(n), caminhos: [x.arq], txt });
      if (!conferir) return diz(TXT_DIF);
      let h; try { h = await digerir(x.arq); } catch (_) { return diz('Na pasta antiga há outro arquivo com este nome, mas não consegui ler para incluir. Guarde uma cópia dele à mão.'); }
      const pre = 'nuvem-' + h.slice(0, 12) + '-';
      let nome = pre + n.slice(-180);
      if (!ctx.nomeSeguro(nome)) return diz('Há outra versão deste arquivo, e o nome dela não pode entrar num backup. Guarde uma cópia à mão.');
      for (let i = 2; temLocal(nome); i++) { // já está aqui (veio de um backup assim): não repete
        try { if (await digerir(local(nome)) === h) break; } catch (_) {}
        nome = pre + i + '-' + n.slice(-180);
      }
      if (!temLocal(nome) && !jaVai(nome)) anexos.push({ nome: 'anexos/' + nome, arquivo: x.arq, tamanho: x.st.size, mtime: x.st.mtime });
      diz('Há duas versões com conteúdo diferente. Uma vai com o nome de sempre e a outra vai junto, como anexos/' + nome + '.');
    };
    for (const n of ctx.citados(db)) {
      if (temLocal(n)) {
        if (!arquivoExiste(local(n))) { faltaram.push({ ...rot(n), txt: motivoTxt('pasta') }); continue; }
        if (r0.ligada && r0.motivo === 'fora') semPasta++;
        const { dif, sem } = await diferencas(n, versoes(n), conferir ? 0 : 1);
        for (const x of dif) await aoLado(n, x);
        if (conferir && sem.length) aConferir.push({ ...rot(n), caminhos: sem.filter((x) => x.arq).map((x) => x.arq), txt: 'Vai a versão deste computador. Não consegui ler a da pasta antiga para comparar.' });
        continue;
      }
      const o = onde(n, true); // a mesma busca do resgate: com a sincronização desligada, o que está na pasta antiga também vai
      if (!o.arq) { faltaram.push({ ...rot(n), txt: semTrazer(n, o) }); continue; }
      if (!ctx.nomeSeguro(n) || n[0] === '.') { faltaram.push({ ...rot(n), txt: 'O nome do arquivo não pode ser restaurado de um backup. Guarde uma cópia à mão: ' + o.arq }); continue; }
      const k = o.arq + '|' + o.st.size + '|' + o.st.mtimeMs;
      if (conferir && !(Date.now() - lidos.get(k) < 600000)) { // arquivo "só na nuvem" aparece na pasta mas pode não abrir sem internet
        try { if (!(await resumoDe(o.arq)).endsWith(':' + o.st.size)) throw 0; lidos.set(k, Date.now()); }
        catch (_) { faltaram.push({ ...rot(n), txt: motivoTxt('leitura') }); continue; }
      }
      anexos.push({ nome: 'anexos/' + n, arquivo: o.arq, tamanho: o.st.size, mtime: o.st.mtime });
      for (const x of versoes(n)) { // outra pasta lembrada tem o mesmo nome: se o conteúdo for outro, as duas versões vão
        if (!x.arq || x.arq === o.arq) continue;
        if (x.st.size === o.st.size) {
          if (!conferir) continue;
          try { if (await digerir(o.arq) === await digerir(x.arq)) continue; } catch (_) { aConferir.push({ ...rot(n), caminhos: [x.arq], txt: 'Não consegui ler para comparar com a outra cópia.' }); continue; }
        }
        await aoLado(n, x);
      }
    }
    if (semPasta) aConferir.unshift({ arquivo: '', nome: 'Pasta antiga da sincronização', item: '', txt: 'Não consegui abrir a pasta antiga (' + r0.pasta + ') para comparar ' + (semPasta === 1 ? 'um anexo' : semPasta + ' anexos') + '. Vai a versão deste computador.' });
    return { db, anexos, faltaram, conferir: aConferir };
  }

  // ---------- o que o outro computador deixou na pasta e ainda não chegou aqui (só leitura) ----------
  const LISTAS = ctx.listas, J = JSON.stringify;
  const prazo = (p, ms) => { let t; return Promise.race([p, new Promise((_, no) => { t = setTimeout(() => no(new Error('tempo')), ms); })]).finally(() => clearTimeout(t)); };
  async function doOutro(db) {
    const r = raiz(), out = { total: 0, lixeira: 0, pcs: [], ilegiveis: 0, semPasta: false, assinatura: '' };
    if (r.motivo === 'sem') return null;
    const docs = [];
    try {
      await prazo((async () => {
        const dir = path.join(r.pasta, 'MyLoot-sync', 'aparelhos');
        for (const f of await fs.promises.readdir(dir)) {
          if (!/^[a-z0-9]+\.json$/i.test(f) || f === r.id + '.json') continue;
          try { const o = JSON.parse(await fs.promises.readFile(path.join(dir, f), 'utf8')); if (!o || !o.reg || typeof o.reg !== 'object') throw 0; docs.push({ f, o }); } catch (_) { out.ilegiveis++; }
        }
      })(), 15000);
    } catch (_) { out.semPasta = true; return out; }
    const est = ler(path.join(DATA, 'nuvem-estado.json')) || {};
    const reg = path.resolve(String(est.pasta || '.')) === path.resolve(path.join(r.pasta, 'MyLoot-sync')) && est.reg && typeof est.reg === 'object' ? est.reg : {};
    const aqui = new Map(), lixo = new Map();
    for (const t of db.trash || []) if (t && t.data) {
      aqui.set(['trash', t.kind, t.data.id, t.at].join(':'), t); // a chave que a sincronização usava para a Lixeira
      lixo.set(String(t.data.id), Math.max(Number(t.at) || 0, lixo.get(String(t.data.id)) || 0));
    }
    for (const k of LISTAS) if (k !== 'trash') for (const x of db[k] || []) if (x && x.id != null) aqui.set(k + ':' + x.id, x);
    const max = (t) => Math.max(0, ...Object.values(t || {}).map(Number)), vistos = [];
    for (const { f, o } of docs) {
      let n = 0, nl = 0;
      for (const [id, ro] of Object.entries(o.reg)) {
        const k = id.slice(0, id.indexOf(':'));
        if (!LISTAS.includes(k) || !ro || !ro.v || !ro.t || typeof ro.t !== 'object') continue;
        const lo = aqui.get(id), rl = reg[id], del = Number(ro.del) || 0, m = max(ro.t);
        if (del && m <= del) { if (k !== 'trash' && lo && rl && del > (Number(rl.del) || 0) && del > max(rl.t)) { n++; vistos.push(f + id + del); } continue; } // apagado lá
        let pende;
        const rm = rl && rl.t && typeof rl.t === 'object' ? max(rl.t) : 0, idR = id.slice(id.indexOf(':') + 1);
        // Lixeira de lá: entrada que este computador nunca recebeu. A que ele já teve e tirou (esvaziou ou restaurou) não volta como pendência.
        if (k === 'trash' && !lo) pende = !(rl && ((Number(rl.del) || 0) >= m || rm >= m));
        // foi para a Lixeira daqui e depois mudou lá: a versão mais nova só existe lá
        else if (!lo && lixo.has(idR)) pende = m > Math.max(rm, Number(rl && rl.del) || 0, lixo.get(idR));
        else if (!lo) pende = !lixo.has(id.slice(id.indexOf(':') + 1)) && !(rl && (Number(rl.del) || 0) >= m);
        else pende = Object.keys(ro.t).some((c) => Number(ro.t[c]) > (rl && rl.t ? Number(rl.t[c]) || 0 : lo.updated || lo.created || lo.at || 1) && J(ro.v[c]) !== J(lo[c]));
        if (pende) { if (k === 'trash') nl++; else n++; vistos.push(f + id + m); }
      }
      out.total += n; out.lixeira += nl;
      out.pcs.push({ nome: String(o.nome || f).slice(0, 60), quando: Number(o.quando) || 0, n, lixeira: nl });
    }
    out.assinatura = vistos.length ? crypto.createHash('sha1').update(vistos.sort().join('|')).digest('hex') : '';
    return out;
  }

  async function status() {
    const n = antiga();
    memo = null;
    if (!n) { // nunca sincronizou aqui, mas um Juntar achou a pasta do outro computador
      const { db } = ctx.readDB(), L = origens(db, rotulos(db));
      if (!pastas().length && !L.length) return { usava: false };
      return { usava: false, origens: L, trabalho };
    }
    const st = ler(FICHA) || {}, { db } = ctx.readDB(), rot = rotulos(db), naNuvem = [], semArquivo = [], conferir = [], semComparar = [], ate = Date.now() + 4000;
    for (const f of ctx.citados(db)) {
      if (!temLocal(f)) { const o = onde(f, true); if (o.arq) naNuvem.push(rot(f)); else semArquivo.push({ ...rot(f), motivo: o.motivo, txt: semTrazer(f, o) }); continue; }
      const { dif, sem } = await diferencas(f, versoes(f), ate);
      if (dif.length) conferir.push({ ...rot(f), caminhos: dif.map((x) => x.arq), caminho: dif.map((x) => x.arq).join(' · ') });
      else if (sem.length) semComparar.push({ ...rot(f), caminhos: sem.filter((x) => x.arq).map((x) => x.arq) });
    }
    const r = raiz(), outro = await doOutro(db);
    if (outro && outro.assinatura && outro.assinatura === st.conferiu) outro.conferido = true;
    return { usava: true, visto: !!st.visto, ...n, pastaFora: r.motivo === 'fora', txtFora: r.motivo === 'fora' ? motivoTxt('fora') : '', faltam: naNuvem.length + semArquivo.length, pendentes: pendencias([...naNuvem, ...semArquivo].map((x) => x.arquivo)).pendentes, naNuvem, semArquivo, conferir, semComparar, origens: origens(db, rot), outro, trabalho };
  }
  const andamento = () => trabalho;
  const conferi = (a) => anotar({ conferiu: String(a || '').slice(0, 64) });
  function visto() { anotar({ visto: Date.now() }); }
  // o arquivo que a ficha abriria (o daqui, o da pasta confirmada ou o da pasta antiga), para comparar o conteúdo com o de um backup
  const acharTudo = (n) => (n && temLocal(n) ? { arq: local(n) } : onde(n, true)); // a busca do resgate: vale também com a sincronização desligada
  return { acharTudo, arquivo: (n) => acharTudo(n).arq || '', lembrarReais, status, andamento, visto, conferi, usa: () => pastas().length > 0, lembrarPasta, confirmarOrigem, origem, pendencias, arquivoExiste, achar, acharCitado, abrir, localizar, marcarDeOutro, trazerUm, trazerTodos, paraBackup, real, nada };
};
