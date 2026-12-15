// Trazer do outro computador: junta o banco de um backup com o banco deste PC.
// REGRA: nada daqui é apagado nem sobrescrito. O que não existe aqui entra; o que já é igual fica como está; o mesmo registro com conteúdo
// diferente fica em DUAS versões (a que veio ganha id próprio, o campo `trazido` e o sufixo no nome). O id da versão que veio sai do conteúdo
// dela: trazer o mesmo backup de novo chega ao mesmo id e não duplica. `db.trazidos` guarda a impressão digital do que já foi trazido: se
// depois a pessoa mexer no registro aqui, trazer outra vez a MESMA versão não cria uma terceira.
// Só funções puras: quem lê o arquivo, guarda a cópia de segurança e grava é o server.js.
'use strict';
const crypto = require('crypto');
const path = require('path');
const VS = require('./public/versoes');
const temas = require('./public/temas');

// lista do banco -> [tipo na Lixeira, campo do nome]
const REG = { clients: ['client', 'nome'], opps: ['opp', 'titulo'], tasks: ['task', 'text'], cartoes: ['cartao', 'nome'], fin: ['fin', 'desc'], items: ['item', 'title'], habits: ['habit', 'nome'], goals: ['goal', 'nome'], tools: ['tool', 'n'] };
const DE_LIXO = Object.fromEntries(Object.entries(REG).map(([k, [kind]]) => [kind, k]));
const COR_TEMA = ['corEscuro', 'corClaro'];
const OPCOES = ['categories', 'cliCols', 'itemStatus', 'taskPrios', 'finCats', 'finFormas', 'toolGroups', 'taskLists', 'cliCampos'];
const CONHECIDAS = new Set([...Object.keys(REG), ...OPCOES, 'pastas', 'homeWidgets', 'itemTypes', 'trash', 'packs', 'packFiles']);
const SUFIXO = ' (do outro computador)', ETIQ = 'do-outro-computador';
// não são conteúdo: não fazem duas versões
const VOLATIL = new Set(['id', 'created', 'updated', '_xp', '_new', '_novo', '_salvo', 'rascunho', 'trazido', 'ord', 'attachments', 'xpd', 'versaoDe', 'vale', 'oc']);
// somam em algum total: de um registro em duas versões, só uma conta (public/versoes.js)
const CONTAM = ['fin', 'habits', 'goals'];
// quem aponta para quem, pelo id
const LIGA = { items: [['cat', 'categories'], ['pasta', 'pastas'], ['status', 'itemStatus'], ['client', 'clients']], tasks: [['lista', 'taskLists'], ['prio', 'taskPrios'], ['client', 'clients']],
  clients: [['status', 'cliCols']], opps: [['client', 'clients']], fin: [['client', 'clients'], ['oppId', 'opps'], ['cartaoId', 'cartoes'], ['faturaCartaoId', 'cartoes']], tools: [['g', 'toolGroups']], pastas: [['parent', 'pastas']] };
// conta que se repete: qual é a ocorrência dentro da série. O número da parcela ou o mês da série (`oc`, posto quando o lançamento nasce ou muda de
// data); o vencimento não conta. Lançamento de antes do `oc`: o mês em que ele vence
const temOc = (x) => typeof x.oc === 'string' && /^\d{4}-\d\d$/.test(x.oc);
const ocorrencia = (x) => (x.parc ? 'p' + x.parc : temOc(x) ? x.oc : String(x.data || '').slice(0, 7));
const nMes = (c) => { const m = /^(\d{4})-(\d\d)$/.exec(c); return m ? m[1] * 12 + +m[2] : NaN; };
const VOL_TAREFA = new Set(['doneAt', 'repProx', 'repFeita']);
// ajustes que são deste computador: não vêm do outro
const SO_DAQUI = /^(drive|janela|bkUlt|updPulada|versaoVista|aiSetupDone|aiTools|aiVia|aiUltima|aiModel|toolsMigrado|musica|pet|guiaPosto|tour)/;
const obj = (o) => !!o && typeof o === 'object' && !Array.isArray(o);
const J = JSON.stringify;
const clone = (o) => JSON.parse(J(o));
const sha = (t) => crypto.createHash('sha1').update(t).digest('hex');
const norm = (s) => String(s == null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase();
const arqDe = (a) => path.basename(String((a && a.file) || ''));
const anexosDe = (o) => (Array.isArray(o.attachments) ? o.attachments.filter(obj) : []);

// texto igual para conteúdo igual: chaves em ordem e sem os campos vazios (versões diferentes do app preenchem vazios diferentes)
function estavel(v) {
  if (Array.isArray(v)) return '[' + v.map(estavel).join(',') + ']';
  if (obj(v)) return '{' + Object.keys(v).sort().map((k) => { const t = estavel(v[k]); return ['null', '""', 'false', '[]', '{}'].includes(t) ? '' : J(k) + ':' + t; }).filter(Boolean).join(',') + '}';
  const t = J(v); return t === undefined ? 'null' : t;
}
const semId = (L) => (Array.isArray(L) ? L.map((x) => { if (!obj(x)) return x; const c = Object.assign({}, x); delete c.id; return c; }) : L);
function conteudo(k, o) {
  const c = {};
  for (const f of Object.keys(o)) if (!VOLATIL.has(f) && !(k === 'tasks' && VOL_TAREFA.has(f))) {
    c[f] = f === 'checklist' || f === 'links' || (k === 'clients' && f === 'contatos') ? semId(o[f]) : o[f];
  }
  if (k === 'fin') {
    if (c.escopo !== 'pessoal') delete c.escopo;
    if (Array.isArray(c.baixas)) {
      c.baixas = c.baixas
        .filter((b) => obj(b) && b.id != null && b.id !== '')
        .map((b) => ({ id: String(b.id), data: String(b.data || ''), centavos: Math.max(0, Math.round(Number(b.centavos) || 0)) }))
        .filter((b) => b.centavos > 0)
        .sort((a, b) => a.id.localeCompare(b.id));
    }
    if (Array.isArray(c.baixasDel)) {
      c.baixasDel = [...new Set(c.baixasDel.filter((x) => typeof x === 'string' && x))].sort();
    }
  }
  return estavel(c);
}
const ficha = (t) => { try { const o = JSON.parse(t); return obj(o) ? o : null; } catch (_) { return null; } };
// a ficha tem até duas camadas: a versão salva e a que está em edição (aberta: campos + _salvo; fechada: campos + rascunho)
function camadas(k, o) {
  let L = [o]; const s = o._salvo ? ficha(o._salvo) : null, r = o.rascunho ? ficha(o.rascunho) : null;
  if (s) L = [s, o]; else if (r) L = [o, r];
  L = L.map((x) => ({ t: conteudo(k, x), a: anexosDe(x) }));
  if (o._salvo && !s) L.push({ t: String(o._salvo), a: [] });
  if (o.rascunho && !r) L.push({ t: String(o.rascunho), a: [] });
  return L.length === 2 && s && L[0].t === L[1].t && J(L[0].a) === J(L[1].a) ? [L[0]] : L;
}
// cria ou troca um campo também dentro do rascunho e da versão salva
function naFichaToda(o, fn) {
  fn(o);
  for (const f of ['_salvo', 'rascunho']) { const d = typeof o[f] === 'string' ? ficha(o[f]) : null; if (d) { const antes = J(d); fn(d); if (J(d) !== antes) o[f] = J(Object.fromEntries(Object.keys(d).sort().map((x) => [x, d[x]]))); } }
}

// antes do migrate: registro sem id ganha um id que sai do conteúdo (o migrate sortearia um novo a cada vez, e trazer de novo duplicaria)
function preparar(db) {
  for (const k of Object.keys(db)) {
    if (!Array.isArray(db[k]) || k === 'trash') continue;
    const vistos = new Map();
    for (const o of db[k]) {
      if (!obj(o) || (o.id != null && o.id !== '')) continue;
      const h = sha(k + J(o)), n = vistos.get(h) || 0; vistos.set(h, n + 1);
      o.id = 'si-' + sha(h + n).slice(0, 16);
    }
  }
  return db;
}
// nomes dos anexos citados no banco (itens, Lixeira, rascunhos)
function citados(db) {
  const out = new Set();
  const ve = (o) => { if (obj(o)) naLeitura(o, (x) => anexosDe(x).forEach((a) => {
    const f = arqDe(a);
    if (f) out.add(f);
  })); };
  for (const it of db.items || []) ve(it);
  for (const t of db.trash || []) ve(t && t.data);
  return out;
}
function naLeitura(o, fn) { fn(o); for (const f of ['_salvo', 'rascunho']) { const d = typeof o[f] === 'string' ? ficha(o[f]) : null; if (d) fn(d); } }

// anexos do backup que entraram com outro nome (aqui já havia outro arquivo com aquele): quem cita o nome velho passa a citar o novo
// confirma (regra 5, abaixo): o que a pessoa confirmou nesta ficha fica com o nome daqui; idDe: de que ficha é, quando o registro não diz
function trocarArquivos(db, trocas, confirma, idDe) {
  if (!trocas || !trocas.size) return db;
  const ve = (o) => { if (obj(o)) naFichaToda(o, (x) => anexosDe(x).forEach((a) => { const f = arqDe(a), n = trocas.get(f); if (n && !confirmado(confirma, f, 'id' in o ? o.id : idDe)) a.file = n; })); };
  for (const it of Array.isArray(db.items) ? db.items : []) ve(it);
  for (const t of Array.isArray(db.trash) ? db.trash : []) ve(t && t.data);
  return db;
}

// ---------- DE QUEM É ESTE NOME DE ANEXO (regra única: restaurar, juntar, resgatar, receber arquivo e material de pacote passam por ela) ----------
// 1. Há arquivo em data/anexos: o nome é desse arquivo. Nunca é trocado, apagado nem sobrescrito.
// 2. Não há, mas algo daqui cita o nome (banco, Lixeira, rascunhos, cópias automáticas, versões das fichas): ele é da ficha que cita e fica
//    RESERVADO, mesmo que a pasta antiga esteja no ar e vazia. Só a origem ligada à ficha (a pasta antiga deste computador ou a que a pessoa
//    confirmou para esse anexo) grava nele. O que chega entra com outro nome, mesmo que os bytes pareçam os mesmos: duplicar pode, trocar não.
// 3. O que chega citando um nome daqui (ou de um arquivo que está em data/anexos), sem trazer os bytes, só é o mesmo arquivo se a MESMA ficha
//    cita esse nome nos dois lados E a impressão que veio no backup (CRC e tamanho) bate com a do arquivo daqui: os dois computadores podem ter
//    editado o mesmo anexo. Senão, a ficha que chegou passa a esperar num nome só dela (tv-falta-…), que guarda o original no fim para achar o
//    arquivo quando a pessoa confirmar (o da pasta antiga ou o deste computador). Se o arquivo não está aqui nem tem de onde vir, não há o que trocar.
// 4. Prova é só o conteúdo. De cada nome, dos dois lados, sabe-se o conteúdo ('crc:tamanho'), sabe-se que não há nada (NADA) ou não se sabe. Só é o
//    mesmo anexo quando os dois são conhecidos e iguais. Diferente ou desconhecido: as duas referências ficam. Código de pacote, de guia ou de ficha,
//    nome e tamanho não provam nada. Vale na ficha, na Lixeira, no rascunho, na versão salva e no histórico, ao juntar e ao restaurar.
// 5. Ao juntar, o conteúdo que não se sabe (nem diferente, nem NADA) a pessoa pode confirmar que é o daqui. Vale só para os anexos mostrados, e só na
//    ficha que cita o mesmo nome nos dois lados (banco ou histórico) com o arquivo existindo aqui. Nenhum arquivo muda. Não fica lembrado: dois backups
//    iguais podem ter saído com o arquivo editado entre um e outro, então repetir o backup pergunta de novo.
const confirmado = (confirma, f, id) => { const c = confirma && confirma.get(f); return !!c && id != null && c.ids.has(String(id)); };
function confirmaveis(vindo, local, incerto) { // nome -> ids das fichas que citam esse nome nos dois lados
  const V = citacoes(vindo), L = citacoes(local), out = new Map();
  for (const [n, ids] of V) { const eu = incerto(n) && L.get(n), I = eu ? [...ids].filter((id) => eu.has(id)) : []; if (I.length) out.set(n, new Set(I)); }
  return out;
}
const chaveNome = (n) => String(n).normalize('NFC').toLowerCase(); // há discos em que maiúscula e acento não fazem outro nome
function citacoes(db) { // nome -> ids das fichas que citam
  const M = new Map();
  const ve = (o) => { if (obj(o)) naLeitura(o, (x) => anexosDe(x).forEach((a) => { const n = arqDe(a); if (!n) return; const I = M.get(n) || M.set(n, new Set()).get(n); if (o.id != null && o.id !== '') I.add(String(o.id)); })); };
  for (const it of Array.isArray(db.items) ? db.items : []) ve(it);
  for (const t of Array.isArray(db.trash) ? db.trash : []) ve(t && t.data);
  return M;
}
const RE_FALTA = /^tv-falta-[0-9a-f]{12}-([^]+)$/;
const nomeReal = (n) => { for (let m; (m = RE_FALTA.exec(n));) n = m[1]; return n; };
// nome em que um anexo sem os bytes espera. Sai do nome e da prova: repetir o mesmo backup chega ao mesmo nome, e dois conteúdos nunca esperam juntos
const NADA = '-';
function nomeEspera(n, prova, i) {
  const h = sha([n, prova, i || ''].join('|')).slice(0, 12) + '-', base = nomeReal(n), novo = 'tv-falta-' + h + base;
  return Buffer.byteLength(novo) > 250 ? 'tv-sem-' + h + base.slice(-70) : novo; // comprido demais: o nome original fica anotado à parte
}
// itens 3 e 4: devolve nome -> nome próprio para o que chegou sem bytes e não é comprovadamente o arquivo daqui. aqui = { tem, cita, mesma, nada };
// p = { iguais: nomes com o conteúdo provado, prontos: nomes de espera que aqui já têm o conteúdo esperado, conteudo: nome -> prova que veio, lote: de
// que backup veio (faz as vezes da prova) }. O nome de espera que aqui já tem outro conteúdo não serve: espera no seguinte.
function separar(db, comBytes, aqui, p = {}) {
  const trocas = new Map();
  for (const [n, ids] of citacoes(db)) {
    if (comBytes.has(n)) continue;
    const v = p.conteudo && p.conteudo.get(n);
    if (v === NADA ? !aqui.tem(n) || (aqui.nada(n) && aqui.mesma(n, ids)) : v && aqui.tem(n) && p.iguais && p.iguais.has(n) && (!aqui.cita(n) || aqui.mesma(n, ids))) continue;
    const prova = v === NADA ? NADA + [...ids].sort() : v || p.lote || '', serve = (t) => !comBytes.has(t) && (!aqui.tem(t) || aqui.nada(t) || !!(p.prontos && p.prontos.has(t)));
    let i = 0, t; do t = nomeEspera(n, prova, i++); while (!serve(t));
    trocas.set(n, t);
  }
  return trocas;
}
const loteDe = (db) => sha(J(db));

// ---------- o que vai junto com os registros no .json e no .myloot: histórico das fichas e impressão dos anexos ----------
// É um texto dentro da lista da Lixeira. O migrate, inclusive o da 2.30, só guarda objetos nas listas: quem restaura numa versão antiga abre o backup
// normalmente e o texto não fica no banco (uma impressão velha, exportada de novo depois, daria como igual um arquivo que mudou).
const EXTRAS = 'myloot-extras:';
const comExtras = (db, x) => Object.assign({}, db, { trash: [...(Array.isArray(db.trash) ? db.trash : []), EXTRAS + J({ v: 1, conteudo: Object.fromEntries(x.conteudo), versoes: Object.fromEntries(x.versoes), versoesFora: !!x.versoesFora })] });
function tirarExtras(raw) { // tira do banco e devolve { conteudo, versoes }
  const out = { conteudo: new Map(), versoes: new Map(), tem: false, versoesFora: false };
  if (!obj(raw) || !Array.isArray(raw.trash)) return out;
  const meu = (x) => typeof x === 'string' && x.startsWith(EXTRAS);
  for (const t of raw.trash.filter(meu)) {
    const o = ficha(t.slice(EXTRAS.length)); if (!o) continue;
    out.tem = true; out.versoesFora = !!o.versoesFora;
    for (const [n, v] of Object.entries(obj(o.conteudo) ? o.conteudo : {})) if (v === NADA || /^[0-9a-f]{1,8}:\d+$/.test(v)) out.conteudo.set(n, v);
    for (const [n, L] of Object.entries(obj(o.versoes) ? o.versoes : {})) if (Array.isArray(L)) out.versoes.set(n, L.filter((v) => obj(v) && obj(v.dados)));
  }
  raw.trash = raw.trash.filter((x) => !meu(x));
  return out;
}
// ---------- histórico das fichas ----------
// as versões como fichas, para as regras dos anexos valerem também para elas
const fichasDe = (versoes) => [...versoes].flatMap(([arq, L]) => L.map((v) => Object.assign({ id: arq.replace(/^\w+-|\.json$/g, '') }, v.dados)));
const comVersoes = (db, versoes) => ({ items: [...(Array.isArray(db.items) ? db.items : []), ...fichasDe(versoes)], trash: db.trash });
const trocarNasVersoes = (versoes, trocas, confirma) => { for (const [arq, L] of versoes) trocarArquivos({ items: L.map((v) => v.dados) }, trocas, confirma, arq.replace(/^\w+-|\.json$/g, '')); };
// junta o histórico que veio ao daqui: nada daqui sai. Só não repete a versão idêntica, com os anexos já nos nomes daqui (os provados): a que espera
// noutro nome é outra. O que veio é marcado: o limite de versões guardadas só corta as daqui.
function juntarVersoes(daqui, veio) {
  const puro = (v) => J(v.dados), ja = new Set(daqui.map(puro)), novas = [];
  for (const v of veio) { if (ja.has(puro(v))) continue; ja.add(puro(v)); novas.push({ em: Number(v.em) || 0, dados: v.dados, trazido: true }); }
  return { L: novas.length ? [...daqui, ...novas].sort((a, b) => (b.em || 0) - (a.em || 0)) : daqui, n: novas.length };
}

// arquivo de um computador na pasta antiga da sincronização (MyLoot-sync/aparelhos/<id>.json): vira um banco comum, só com o que estava vivo.
// O que o outro PC apagou de vez não volta; o que está na Lixeira dele vem como Lixeira.
function deAparelho(raw) {
  if (!obj(raw) || raw.app !== 'myloot' || !obj(raw.reg) || Array.isArray(raw.items)) return null;
  const db = { items: [], trash: [] };
  for (const [id, r] of Object.entries(raw.reg)) {
    if (!obj(r) || !obj(r.v)) continue;
    const marcas = Object.values(obj(r.t) ? r.t : {}).map(Number).filter(Number.isFinite);
    if (r.del && !(Math.max(0, ...marcas) > r.del)) continue;
    const k = id.slice(0, id.indexOf(':'));
    if (!(k in REG) && !OPCOES.includes(k) && !['pastas', 'homeWidgets', 'itemTypes', 'trash'].includes(k)) continue;
    (db[k] || (db[k] = [])).push(clone(r.v));
  }
  return { id: String(raw.id || ''), nome: String(raw.nome || '').slice(0, 60) || 'outro computador', db };
}

// o migrate cortou alguma coisa do que veio? Devolve a explicação, ou '' se entrou tudo inteiro. raw: já passado por preparar(); V: depois do migrate
function cortou(raw, V) {
  const nome = (k, o) => '“' + String(o[(REG[k] || [0, 'name'])[1]] || o.name || o.id || 'sem nome').slice(0, 60) + '”';
  for (const k of [...Object.keys(REG), ...OPCOES, 'pastas', 'homeWidgets']) {
    const a = (Array.isArray(raw[k]) ? raw[k] : []).filter(obj), b = Array.isArray(V[k]) ? V[k] : [];
    const ids = new Set(a.map((o) => String(o.id))), idsV = new Set(b.map((o) => String(o.id)));
    if (idsV.size < ids.size) return 'há registros no backup (' + k + ') com códigos que viram o mesmo aqui, e um deles se perderia.';
    if (k !== 'pastas' && b.length < a.length) return 'o backup tem registros demais em ' + k + ', e nem todos entrariam.';
    if (b.length !== a.length) continue; // pasta repetida (mesmo id): fica a primeira e ninguém perde o vínculo
    for (let i = 0; i < a.length; i++) {
      const x = a[i], y = b[i];
      for (const f of ['id', ...(LIGA[k] || []).map((l) => l[0]), 'serie', 'versaoDe']) if (x[f] != null && String(x[f]).length > 100 && String(y[f]).length < String(x[f]).length) return 'o registro ' + nome(k, x) + ' tem um código comprido demais (' + f + '), que seria cortado.';
      if (k === 'clients' && obj(x.extra)) {
        const cheio = Object.entries(x.extra).filter(([, v]) => v != null && v !== ''), e = obj(y.extra) ? y.extra : {};
        if (Object.keys(e).length < cheio.length) return 'a ficha do cliente ' + nome(k, x) + ' tem um campo próprio que esta versão não guarda.';
        for (const [c, v] of cheio) { const w = e[c] !== undefined ? e[c] : e[String(c).replace(/[^\w.:-]/g, '_')]; if (typeof v === 'string' && typeof w === 'string' && w.length < v.length) return 'um campo próprio da ficha do cliente ' + nome(k, x) + ' é comprido demais e seria cortado.'; }
      }
    }
  }
  return '';
}

// depois de juntar: alguém ficou apontando para algo que existia lá (ou aqui) e não existe no banco que vai ser gravado? Devolve o nome, ou ''
function vinculoPerdido(novo, local, V) {
  const ids = (d, l) => new Set([...(Array.isArray(d[l]) ? d[l] : []), ...(['clients', 'opps', 'fin', 'cartoes'].includes(l) ? (d.trash || []).filter((t) => t && DE_LIXO[t.kind] === l && obj(t.data)).map((t) => t.data) : [])].map((o) => o.id));
  const mem = new Map(), tem = (d, n, l) => mem.get(n + l) || mem.set(n + l, ids(d, l)).get(n + l);
  // cada um é comparado com o banco de onde veio: o que já apontava para o nada lá (ou aqui) não é perda
  const some = (eDaqui, l, id) => !tem(novo, 'n', l).has(id) && (eDaqui ? tem(local, 'l', l) : tem(V, 'v', l)).has(id);
  const nome = (k, o) => '“' + String(o[(REG[k] || [0, 'name'])[1]] || 'sem nome').slice(0, 60) + '”';
  for (const k of Object.keys(LIGA)) for (const o of novo[k] || []) {
    const meu = tem(local, 'l', k).has(o.id);
    for (const [f, l] of LIGA[k]) if (o[f] && some(meu, l, o[f])) return nome(k, o);
    if (k === 'opps' && o.finId && some(meu, 'fin', o.finId)) return nome(k, o);
    if (k === 'clients' && obj(o.extra)) for (const c of Object.keys(o.extra)) if (some(meu, 'cliCampos', c)) return nome(k, o);
    if (k === 'tools' && Array.isArray(o.gs)) for (const g of o.gs) if (some(meu, 'toolGroups', g)) return nome(k, o);
  }
  // no Financeiro o vínculo é pelo nome da categoria e da forma
  const nomes = (d, l, t) => new Set((d[l] || []).filter((x) => !t || x.tipo === t).map((x) => x.name));
  const perdeu = (eDaqui, l, t, n) => { const c = l + (t || ''); const m = (q, d) => mem.get(q + c + '#') || mem.set(q + c + '#', nomes(d, l, t)).get(q + c + '#'); return !m('n', novo).has(n) && (eDaqui ? m('l', local) : m('v', V)).has(n); };
  for (const f of novo.fin || []) { const meu = tem(local, 'l', 'fin').has(f.id); if ((f.cat && perdeu(meu, 'finCats', f.tipo, f.cat)) || (f.forma && perdeu(meu, 'finFormas', '', f.forma))) return nome('fin', f); }
  return '';
}

// marca a versão que veio: aparece em qualquer tela pelo nome, e nos itens e clientes também pela etiqueta
function marcar(k, o, de, agora) {
  const campo = REG[k][1], mk = { de, em: agora };
  naFichaToda(o, (x) => {
    const n = String(x[campo] || (k === 'fin' ? (x.tipo === 'saida' ? 'Saída' : 'Entrada') : k === 'opps' ? 'Oportunidade' : k === 'cartoes' ? 'Cartão' : 'Sem título'));
    x[campo] = n.endsWith(SUFIXO) ? n : n + SUFIXO;
    if (k === 'items' || k === 'clients') x.tags = [...new Set([...(Array.isArray(x.tags) ? x.tags : []), ETIQ])];
    x.trazido = mk; x.versaoDe = de; delete x.vale;
    delete x.arq; delete x.arqEm; // arquivado sumiria da lista: a versão que veio fica à vista
    if (k === 'tasks') delete x.repProx; // reabrir a versão que veio não pode tirar a próxima tarefa, que é da versão daqui
  });
  if (k === 'tasks') o.xpd = true; // o mesmo registro não dá pontos de novo
  return o;
}
function desmarcar(k, o) {
  const campo = REG[k][1], c = clone(o);
  naFichaToda(c, (x) => {
    if (typeof x[campo] === 'string' && x[campo].endsWith(SUFIXO)) x[campo] = x[campo].slice(0, -SUFIXO.length);
    if (Array.isArray(x.tags)) x.tags = x.tags.filter((t) => t !== ETIQ);
    delete x.trazido; delete x.versaoDe; delete x.vale;
  });
  return c;
}

// local e vindo: bancos já lidos pelo migrate. ctx: { agora, crcV(arquivo): 'crc:tamanho' do que veio com os bytes; prova(arquivo no backup): o do que
// veio sem eles; crcL(arquivo, fora): o do daqui (fora: conta também o que só está na pasta antiga), todos undefined quando não se sabe; trocas:
// Map(arquivo do backup -> nome daqui); real(nome de espera): o nome original; incertos: nomes de espera sem prova nenhuma; confirma: Map(arquivo -> { ids, espera }) do que a
// pessoa confirmou que é o daqui (regra 5); temAqui(arquivo), semAnexos }
function juntar(local, vindo, ctx) {
  const db = clone(local), V = clone(vindo);
  const r = { novos: {}, duas: {}, iguais: 0, jaTrazidos: 0, naLixeira: 0, opcoes: 0, mantidos: 0, lixeira: 0, lista: [], faltam: 0, pontos: false, ajustes: false };
  const mem = Object.assign(Object.create(null), obj(db.trazidos) ? db.trazidos : {}), memNova = Object.create(null);
  const mais = (g, k) => { g[k] = (g[k] || 0) + 1; };
  const lista = (d, k) => (Array.isArray(d[k]) ? d[k] : (d[k] = []));

  // ----- arquivos: quem aponta para um nome que aqui é de outro arquivo passa a apontar para o nome novo -----
  const crcV = (f) => ctx.crcV(f);
  trocarArquivos({ items: lista(V, 'items'), trash: lista(V, 'trash') }, ctx.trocas, ctx.confirma);
  const doConfirmado = (f) => { const c = ctx.confirma && ctx.confirma.get(f); return c && !crcV(f) ? c : null; };
  const destroca = new Map([...ctx.trocas].map(([velho, novo]) => [novo, velho])), noBackup = (f) => destroca.get(f) || f;
  const provaDe = (f) => crcV(f) || ctx.prova(noBackup(f)); // o conteúdo do anexo que veio
  // o mesmo anexo: conteúdo conhecido e igual dos dois lados. O que veio com os bytes só se compara com o que está em data/anexos (o da pasta antiga
  // pode sumir); o que veio sem, também com o da pasta antiga. Sem prova, o separar já pôs o que veio num nome só dele: nomes diferentes
  const mesmoAnexo = (a, b) => { // a: daqui, b: do backup
    if (String(a.name || '') !== String(b.name || '')) return false;
    const fa = arqDe(a), fb = arqDe(b); if (fa === fb && doConfirmado(fb)) return true; // com o nome daqui só está na ficha em que foi confirmado
    const ca = ctx.crcL(fa, !crcV(fb)), cb = provaDe(fb);
    if (!ca) return fa === fb;
    return cb ? ca === cb : nomeEspera(ctx.real(fb), ca) === fb; // lá também falta, e o que lá se espera é exatamente o arquivo daqui
  };
  const mesmosAnexos = (La, Lb) => { if (La.length !== Lb.length) return false; const sobra = La.slice(); return Lb.every((b) => { const i = sobra.findIndex((a) => mesmoAnexo(a, b)); if (i < 0) return false; sobra.splice(i, 1); return true; }); };
  const igual = (k, a, b) => { const x = camadas(k, a), y = camadas(k, b); return x.length === y.length && x.every((c, i) => c.t === y[i].t && mesmosAnexos(c.a, y[i].a)); };
  // impressão digital do que veio: texto + anexos, cada um com o conteúdo (ou, sem prova, com o nome em que espera)
  // (tirada do registro como ele veio, antes de religar categorias e pastas: assim não muda com o que a pessoa renomeia aqui)
  const dgs = new Map();
  const digital = (k, o) => dgs.get(o) || dgs.set(o, calcDigital(k, o)).get(o);
  // (a do confirmado é a mesma de quando espera: o que já tinha vindo sem confirmar não entra uma terceira vez)
  const calcDigital = (k, o) => ({ dig: sha(camadas(k, o).map((c) => c.t + '|' + c.a.map((a) => { const f = arqDe(a); return a.name + '>' + noBackup(f) + '#' + (provaDe(f) || (doConfirmado(f) || {}).espera || f); }).sort().join('|')).join('||')).slice(0, 20) });
  // os anexos do que veio continuam por aqui? Já ter trazido uma vez não basta: o arquivo daqui pode ter sido editado depois
  const aqui = { nomes: new Set(), perto: new Set(), longe: new Set() };
  const poeAqui = (o) => { if (obj(o)) naLeitura(o, (x) => anexosDe(x).forEach((a) => { const f = arqDe(a), p = ctx.crcL(f), l = ctx.crcL(f, true); aqui.nomes.add(f); if (p) aqui.perto.add(p); if (l) aqui.longe.add(l); })); };
  for (const it of lista(db, 'items')) poeAqui(it);
  for (const t of lista(db, 'trash')) if (t) poeAqui(t.data);
  const guardados = (k, o) => camadas(k, o).every((c) => c.a.every((a) => {
    const f = arqDe(a), vem = crcV(f), v = provaDe(f);
    return !f || (!vem && aqui.nomes.has(f)) || (!!v && (vem ? aqui.perto : aqui.longe).has(v));
  }));
  // todas as versões já trazidas ficam anotadas: um backup mais velho que o último também não volta como novidade
  const jaVisto = (k, chave, o) => typeof mem[chave] === 'string' && mem[chave].split(' ').includes(digital(k, o).dig) && guardados(k, o);
  const anota = (chave, dig) => { const L = (memNova[chave] || (typeof mem[chave] === 'string' ? mem[chave] : '')).split(' ').filter(Boolean); if (!L.includes(dig)) L.push(dig); memNova[chave] = L.join(' '); };

  for (const k of Object.keys(REG)) for (const o of lista(V, k)) { delete o._new; delete o._novo; digital(k, o); }
  for (const t of V.trash) if (t && DE_LIXO[t.kind] && obj(t.data)) digital(DE_LIXO[t.kind], t.data);

  // ----- opções, categorias, colunas e pastas: valem as daqui; entram as que faltam -----
  // REGRA: cada uma de lá vira UMA daqui, e duas de lá nunca viram a mesma (nem com o nome igual, nem só com o acento diferente): o que estava
  // separado continua separado. Primeiro quem tem o mesmo código, depois o mesmo nome, depois o nome parecido; quem sobra entra.
  const alias = {}, nomeFin = new Map(), refs = {};
  const semAlias = 'Não juntei para não perder nada: ';
  { // códigos que os registros de lá citam direto: a daqui com esse código já é de alguém
    const cita = (k, o) => naLeitura(o, (x) => {
      for (const [c, l] of LIGA[k] || []) if (x[c]) (refs[l] || (refs[l] = new Set())).add(x[c]);
      if (k === 'clients' && obj(x.extra)) for (const c of Object.keys(x.extra)) (refs.cliCampos || (refs.cliCampos = new Set())).add(c);
      if (k === 'tools' && Array.isArray(x.gs)) for (const g of x.gs) (refs.toolGroups || (refs.toolGroups = new Set())).add(g);
    });
    for (const k of [...Object.keys(REG), 'pastas']) for (const o of lista(V, k)) cita(k, o);
    for (const t of V.trash) if (t && DE_LIXO[t.kind] && obj(t.data)) cita(DE_LIXO[t.kind], t.data);
  }
  const mudouOpcao = (eu, o) => { const a = Object.assign({}, eu), b = Object.assign({}, o); for (const x of [a, b]) { delete x.ord; delete x.updated; delete x.fechada; delete x.created; } if (estavel(a) !== estavel(b)) r.mantidos++; };
  const entraOpcao = (k, o) => { const L = lista(db, k); let m = -1; for (const x of L) m = Math.max(m, Number(x.ord) || 0); const c = Object.assign({}, o, k === 'categories' ? {} : { ord: m + 1 }); L.push(c); r.opcoes++; return c; };
  const casador = (k, sub) => { // devolve a função que liga um punhado de opções de lá às daqui
    const L = lista(db, k), A = alias[k] || (alias[k] = new Map()), porId = new Map(), exato = new Map(), perto = new Map(), de = new Set([...lista(V, k).map((o) => o.id), ...(refs[k] || [])]);
    const poe = (M, c, x) => (M.get(c) || M.set(c, []).get(c)).push(x), ch = (x, n) => J([n, sub(x)]);
    for (const x of L) { if (!porId.has(x.id)) porId.set(x.id, x); poe(exato, ch(x, x.name), x); poe(perto, ch(x, norm(x.name)), x); }
    return (novas) => {
      const passo = (S, M, n) => S.filter((o) => { const par = (M.get(ch(o, n(o.name))) || []).find((x) => !de.has(x.id)); if (!par) return true; de.add(par.id); A.set(o.id, par.id); return false; });
      let S = novas.filter((o) => { const eu = porId.get(o.id); if (eu) mudouOpcao(eu, o); return !eu; });
      S = passo(S, exato, (n) => n); S = passo(S, perto, norm);
      for (const o of S) { const eu = porId.get(o.id); if (eu) mudouOpcao(eu, o); else porId.set(o.id, entraOpcao(k, o)); }
    };
  };
  for (const k of OPCOES) if (k !== 'finCats' && k !== 'finFormas') casador(k, (x) => (k === 'cliCampos' ? x.tipo : ''))(lista(V, k));
  { // pastas: um nível de cada vez, para a de baixo já saber o código da de cima
    const casa = casador('pastas', (x) => x.parent || ''), P = lista(V, 'pastas'), tem = new Set(P.map((p) => p.id)), filhas = new Map(), vistas = new Set();
    for (const p of P) { const c = p.parent && tem.has(p.parent) ? p.parent : ''; (filhas.get(c) || filhas.set(c, []).get(c)).push(p); }
    const nivel = (L) => { L = L.filter((p) => !vistas.has(p.id) && vistas.add(p.id)); casa(L.map((p) => Object.assign({}, p, { parent: alias.pastas.get(p.parent) || p.parent }))); return L.flatMap((p) => filhas.get(p.id) || []); };
    for (let L = filhas.get('') || []; L.length;) L = nivel(L);
    for (const p of P) if (!vistas.has(p.id)) nivel([p]);
  }
  // no Financeiro o lançamento guarda o NOME da categoria e da forma: quem não pode se repetir é o nome
  for (const k of ['finCats', 'finFormas']) {
    const L = lista(db, k), tp = (x) => (k === 'finCats' ? x.tipo || '' : ''), ch = (x, n) => J([tp(x), n]), porId = new Map(L.map((x) => [x.id, x])), nomeL = new Map(L.map((x) => [ch(x, x.name), x])), usadas = new Set(), tomado = new Set();
    const c = k === 'finCats' ? 'cat' : 'forma', deV = new Set(lista(V, k).map((o) => ch(o, o.name)));
    for (const x of [...V.fin, ...V.trash.filter((t) => t && t.kind === 'fin' && obj(t.data)).map((t) => t.data)]) if (x[c] && !deV.has(ch(x, x[c]))) tomado.add(ch(x, x[c])); // nome solto, que só o lançamento tem
    const vira = (o, eu) => { nomeFin.set(k + '|' + tp(o) + '|' + o.name, eu.name); tomado.add(ch(o, eu.name)); usadas.add(eu.id); if (eu.id === o.id) mudouOpcao(eu, o); return false; };
    let S = lista(V, k).filter((o) => { const eu = nomeL.get(ch(o, o.name)); return eu ? vira(o, eu) : true; });
    const cabe = (o, eu) => eu && tp(eu) === tp(o) && !usadas.has(eu.id) && !tomado.has(ch(o, eu.name));
    S = S.filter((o) => (cabe(o, porId.get(o.id)) ? vira(o, porId.get(o.id)) : true));
    const perto = new Map(); for (const x of L) { const q = ch(x, norm(x.name)); (perto.get(q) || perto.set(q, []).get(q)).push(x); }
    S = S.filter((o) => { const eu = (perto.get(ch(o, norm(o.name))) || []).find((x) => cabe(o, x)); return eu ? vira(o, eu) : true; });
    for (const o of S) {
      if (nomeFin.has(k + '|' + tp(o) + '|' + o.name)) continue; // duas de lá com o mesmo nome: para os lançamentos já era uma só
      const id = porId.has(o.id) ? 'tv-' + sha(k + '|' + o.id + '|' + ch(o, o.name)).slice(0, 20) : o.id, eu = porId.get(id);
      if (cabe(o, eu)) { vira(o, eu); continue; }
      if (eu) throw new Error(semAlias + 'a opção “' + String(o.name).slice(0, 60) + '” do Financeiro se misturaria com outra. Nada foi mudado neste computador.');
      porId.set(id, entraOpcao(k, Object.assign({}, o, { id }))); vira(o, porId.get(id));
    }
  }
  // conferência: duas de lá viraram a mesma daqui? Então para
  for (const k of Object.keys(alias)) { const L = [...alias[k].values()]; if (new Set(L).size < L.length) throw new Error(semAlias + 'duas opções de ' + k + ' virariam a mesma. Nada foi mudado neste computador.'); }
  { const M = new Map(); for (const [c, n] of nomeFin) { const q = c.split('|').slice(0, 2).join('|') + '|' + n; if (M.has(q)) throw new Error(semAlias + 'duas opções do Financeiro virariam “' + String(n).slice(0, 60) + '”. Nada foi mudado neste computador.'); M.set(q, c); } }
  const al = (k, id) => (alias[k] && alias[k].get(id)) || id;
  const religa = (k, o) => naFichaToda(o, (x) => {
    if (k === 'items') { for (const [f, l] of [['cat', 'categories'], ['pasta', 'pastas'], ['status', 'itemStatus']]) if (x[f]) x[f] = al(l, x[f]); }
    else if (k === 'tasks') { if (x.lista) x.lista = al('taskLists', x.lista); if (x.prio) x.prio = al('taskPrios', x.prio); }
    else if (k === 'clients') {
      if (x.status) x.status = al('cliCols', x.status);
      if (obj(x.extra)) { // conferido depois de religar: cada campo continua com o seu valor
        const antes = Object.entries(x.extra), novo = {}; for (const [c, v] of antes) novo[al('cliCampos', c)] = v;
        if (Object.keys(novo).length !== antes.length || antes.some(([c, v]) => novo[al('cliCampos', c)] !== v)) throw new Error(semAlias + 'dois campos da ficha do cliente “' + String(x.nome || 'sem nome').slice(0, 60) + '” virariam um só. Nada foi mudado neste computador.');
        x.extra = novo;
      }
    }
    else if (k === 'fin') { const a = nomeFin.get('finCats|' + x.tipo + '|' + x.cat), b = nomeFin.get('finFormas||' + x.forma); if (a != null) x.cat = a; if (b != null) x.forma = b; }
    else if (k === 'tools') { if (x.g) x.g = al('toolGroups', x.g); if (Array.isArray(x.gs)) x.gs = x.gs.map((g) => al('toolGroups', g)); }
  });

  // ----- registros -----
  const por = {}, idsV = {}, lix = new Map(), aliasT = new Map(), aliasCli = new Map(), aliasOpp = new Map(), cliLix = new Map(), aliasCartao = new Map(), cartLix = new Map();
  for (const t of lista(db, 'trash')) if (t && obj(t.data)) { const c = (DE_LIXO[t.kind] || t.kind) + ':' + t.data.id; (lix.get(c) || lix.set(c, []).get(c)).push(t.data); }
  for (const k of Object.keys(REG)) {
    por[k] = new Map(); for (const o of lista(db, k)) if (!por[k].has(o.id)) por[k].set(o.id, o);
    idsV[k] = new Set(lista(V, k).map((o) => o.id));
    for (const o of V[k]) religa(k, o);
  }
  // tarefa que se repete: a próxima nasce com id sorteado em cada PC. A próxima da MESMA tarefa é o mesmo registro nos dois
  {
    const lixV = new Set(V.trash.filter((t) => t && t.kind === 'task' && obj(t.data)).map((t) => t.data.id)), pv = new Map(V.tasks.map((t) => [t.id, t])), acha = (id) => por.tasks.get(id) || (lix.get('tasks:' + id) || [])[0];
    for (const t of V.tasks) {
      let a = t, b = acha(t.id);
      for (let n = 0; n < 500 && a && b && a.repProx && b.repProx && a.repProx !== b.repProx; n++) {
        const pa = pv.get(a.repProx), pb = acha(b.repProx);
        if (!pa || !pb || por.tasks.has(pa.id) || lix.has('tasks:' + pa.id) || idsV.tasks.has(pb.id) || lixV.has(pb.id) || aliasT.has(pa.id)) break; // id que os dois já conhecem não é par de outro
        aliasT.set(pa.id, pb.id); a = pa; b = pb;
      }
    }
  }
  // conta fixa renovada nos dois PCs: o mês novo tem id diferente em cada um. É a mesma ocorrência quando a série e a ocorrência são as mesmas, mesmo
  // com outro vencimento. Reconhecida uma vez, a ligação fica em db.trazidos ('fin>id de lá'). Na dúvida (mais de um candidato, ou dado antigo com
  // o vencimento no mês vizinho) as duas ficam, ligadas como versões: conta só a daqui até a pessoa escolher.
  const aliasFin = new Map(), duvida = new Map();
  const escopoFin = (x) => (x && x.escopo === 'pessoal' ? 'pessoal' : 'empresa');
  {
    const lixoF = (d) => d.trash.filter((t) => t && t.kind === 'fin' && obj(t.data)).map((t) => t.data), deV = new Set([...idsV.fin, ...lixoF(V).map((x) => x.id)]), usada = new Set(), g = (M, c, x) => (M.get(c) || M.set(c, []).get(c)).push(x);
    const chaveSerie = (x) => escopoFin(x) + '|' + x.serie;
    const cand = (L) => { const M = new Map(); for (const x of L) if (x.serie && !x.trazido && !VS.tem(x) && !deV.has(x.id)) g(M, chaveSerie(x), x); return M; }, viva = cand(db.fin), lixo = cand(lixoF(db)), W = new Map();
    const liga = (o, x) => { aliasFin.set(o.id, x.id); usada.add(x.id); memNova['fin>' + o.id] = x.id; };
    for (const o of V.fin) {
      if (!o.serie || VS.tem(o) || por.fin.has(o.id) || lix.has('fin:' + o.id)) continue;
      const ja = mem['fin>' + o.id], x = typeof ja === 'string' && !deV.has(ja) && !usada.has(ja) && (por.fin.get(ja) || (lix.get('fin:' + ja) || [])[0]);
      if (x && escopoFin(x) === escopoFin(o)) liga(o, x); else g(W, chaveSerie(o), o);
    }
    for (const [serie, L0] of W) {
      const K = new Map(), livres = (M) => { const q = new Map(); for (const x of M.get(serie) || []) if (!usada.has(x.id)) g(q, ocorrencia(x), x); return q; }, A = livres(viva), Z = livres(lixo);
      for (const o of L0) g(K, ocorrencia(o), o);
      let sobra = [];
      for (const [c, w] of K) {
        let l = (A.get(c) || Z.get(c) || []).slice(), v = w;
        if (!l.length) { sobra.push(...v); continue; }
        const todas = l, soUm = (L, d) => L.filter((y) => y.data === d).length === 1;
        if (l.length > 1 || v.length > 1) { // a mesma data dos dois lados, uma de cada: é ela
          const pares = v.filter((o) => soUm(v, o.data) && soUm(l, o.data)); for (const o of pares) { const x = l.find((y) => y.data === o.data); liga(o, x); }
          l = l.filter((x) => !usada.has(x.id)); v = v.filter((o) => !aliasFin.has(o.id));
        }
        if (l.length === 1 && v.length === 1) liga(v[0], l[0]);
        else for (const o of v) { const x = l[0] || todas[0]; duvida.set(o.id, x.id); for (const y of l) usada.add(y.id); }
      }
      // dado antigo, sem a referência: um lançamento que sobrou dos dois lados em meses vizinhos pode ser o mesmo com o vencimento trocado
      const resto = (viva.get(serie) || []).filter((x) => !usada.has(x.id) && !x.parc);
      sobra = sobra.filter((o) => !o.parc).sort((a, b) => String(a.data).localeCompare(String(b.data)));
      for (const o of sobra) { const x = resto.find((y) => !usada.has(y.id) && !(temOc(o) && temOc(y)) && Math.abs(nMes(ocorrencia(y)) - nMes(ocorrencia(o))) === 1); if (x) { duvida.set(o.id, x.id); usada.add(x.id); } }
    }
  }
  const elos = [...duvida].map(([id, de]) => ({ id, versaoDe: de }));
  // versões do mesmo registro: o grupo pode juntar gente dos dois PCs. Enquanto houver uma daqui, quem conta não muda sozinho por causa do que veio
  const daqui = {};
  for (const k of CONTAM) {
    for (const o of V[k]) if (VS.tem(o)) o.versaoDe = (k === 'fin' && aliasFin.get(o.versaoDe)) || o.versaoDe;
    const noLixo = db.trash.filter((t) => t && DE_LIXO[t.kind] === k && obj(t.data)).map((t) => t.data);
    const raiz = VS.raizes([...db[k], ...noLixo, ...V[k], ...(k === 'fin' ? elos : [])]), raizL = VS.raizes([...db[k], ...noLixo]), G = { viva: new Map(), lixo: new Map(), propria: new Map(), raiz: (id) => raiz(String(id)), minha: (id) => raizL(String(id)) };
    for (const o of db[k]) if (!G.viva.has(G.raiz(o.id))) G.viva.set(G.raiz(o.id), o.id);
    for (const o of db[k]) if (!G.propria.has(G.minha(o.id))) G.propria.set(G.minha(o.id), o.id);
    for (const o of noLixo) if (!G.lixo.has(G.raiz(o.id))) G.lixo.set(G.raiz(o.id), o.id);
    daqui[k] = G;
  }
  const idCopia = (k, o, i) => 'tv-' + sha(k + ':' + o.id + ':' + digital(k, o).dig + (i ? ':' + i : '')).slice(0, 20);
  const temCopia = (k, id) => por[k].has(id) || lix.has(k + ':' + id);
  // a versão que veio já está aqui, com os anexos dela? Se algum anexo mudou desde então, ela entra de novo, com outro id
  const copia = (k, o) => { const tem = temCopia(k, idCopia(k, o)); if (tem && guardados(k, o)) return { id: idCopia(k, o), tem }; let i = 0; while (temCopia(k, idCopia(k, o, i))) i++; return { id: idCopia(k, o, i), tem: false }; };
  // cliente que aqui está na Lixeira: se algo que está entrando é dele, ele vem junto como outra ficha (a da Lixeira não muda)
  const cliente = (o) => {
    naFichaToda(o, (x) => {
      if (!x.client) return;
      if (!aliasCli.has(x.client) && cliLix.has(x.client)) poeCopia('clients', cliLix.get(x.client), x.client);
      if (aliasCli.has(x.client)) x.client = aliasCli.get(x.client);
    });
  };
  const cartao = (o) => {
    naFichaToda(o, (x) => {
      for (const cf of ['cartaoId', 'faturaCartaoId']) {
        if (!x[cf]) continue;
        if (!aliasCartao.has(x[cf]) && cartLix.has(x[cf])) poeCopia('cartoes', cartLix.get(x[cf]), x[cf]);
        if (aliasCartao.has(x[cf])) x[cf] = aliasCartao.get(x[cf]);
      }
    });
  };
  const destinoFin = new Map(), oppsNovas = [];
  const religaOpp = (o) => naFichaToda(o, (x) => { if (aliasOpp.has(x.oppId)) x.oppId = aliasOpp.get(x.oppId); });
  const contaAnexos = (o) => naLeitura(o, (x) => anexosDe(x).forEach((a) => { const f = arqDe(a); if (f && !crcV(f) && !ctx.temAqui(f)) r.faltam++; }));
  const poe = (k, o) => {
    if (k !== 'clients') cliente(o);
    if (k === 'fin') cartao(o);
    lista(db, k).push(o); por[k].set(o.id, o); if (k === 'opps') oppsNovas.push(o); if (k === 'items') { contaAnexos(o); poeAqui(o); }
  };
  const idxVer = {};
  const versoesDe = (k, de) => {
    if (!idxVer[k]) { idxVer[k] = new Map(); for (const x of [...db[k], ...db.trash.filter((t) => t && DE_LIXO[t.kind] === k && obj(t.data)).map((t) => t.data)]) if (VS.tem(x) && String(x.id).startsWith('tv-')) (idxVer[k].get(x.versaoDe) || idxVer[k].set(x.versaoDe, []).get(x.versaoDe)).push(x); }
    return idxVer[k].get(de) || [];
  };
  function poeCopia(k, o, de) {
    const { id, tem } = copia(k, o);
    if (k === 'clients' && !por.clients.has(de)) aliasCli.set(de, por.clients.has(id) || !lix.has(k + ':' + id) ? id : de);
    if (k === 'cartoes') aliasCartao.set(de, por.cartoes.has(id) || !lix.has(k + ':' + id) ? id : de);
    if (k === 'opps') aliasOpp.set(o.id, id);
    if (k === 'fin') destinoFin.set(o.id, id);
    if (tem) { r.jaTrazidos++; return; }
    // a mesma versão já veio por outro caminho: não entra outra
    const ja = versoesDe(k, de).find((x) => igual(k, desmarcar(k, x), desmarcar(k, marcar(k, clone(o), de, ctx.agora))));
    if (ja) { if (k === 'fin') destinoFin.set(o.id, ja.id); if (k === 'opps') aliasOpp.set(o.id, ja.id); if (aliasCli.get(de) === id && k === 'clients') aliasCli.set(de, por.clients.has(ja.id) ? ja.id : de); if (k === 'cartoes') aliasCartao.set(de, por.cartoes.has(ja.id) || !lix.has(k + ':' + ja.id) ? ja.id : de); r.jaTrazidos++; return; }
    const nome = String(o[REG[k][1]] || 'Sem nome'), c = marcar(k, clone(o), de, ctx.agora); c.id = id;
    const pro = CONTAM.includes(k) && daqui[k].propria.get(daqui[k].minha(id)); if (pro) c.versaoDe = pro; // o id já é o elo de um grupo daqui: fica nesse grupo (não emenda dois que aqui contam separados)
    if (CONTAM.includes(k) && !por[k].has(de) && !daqui[k].viva.has(daqui[k].raiz(de))) c.vale = -1; // a daqui está na Lixeira: só conta se a pessoa escolher
    poe(k, c); mais(r.duas, k); r.lista.push({ k, id, de, nome: nome.slice(0, 120) });
  }
  const lixChave = new Set(lista(db, 'trash').map((t) => t.kind + ':' + (t.data && t.data.id) + ':' + t.at));
  // As oportunidades apagadas entram antes dos lançamentos da Lixeira.
  const lixoVindo = lista(V, 'trash');
  for (const k of Object.keys(REG)) {
    if (k === 'fin') for (const t of lixoVindo) if (t?.kind === 'opp') juntarLixeira(t);
    for (const o of V[k]) {
      if (k === 'fin') religaOpp(o);
      const chave = k + ':' + o.id, d = digital(k, o), visto = jaVisto(k, chave, o);
      let lid = (k === 'tasks' && aliasT.get(o.id)) || o.id, eu = por[k].get(lid);
      if (!eu && k === 'fin' && aliasFin.has(o.id)) { lid = aliasFin.get(o.id); eu = por.fin.get(lid); }
      if (!eu && k === 'tools' && !lix.has(chave)) eu = db.tools.find((x) => x.n === o.n && x.u === o.u && !idsV.tools.has(x.id) && igual(k, x, o));
      const com = (x) => { const c = clone(x); naFichaToda(c, (y) => { if (aliasCli.has(y.client)) y.client = aliasCli.get(y.client); if (k === 'fin') { if (aliasCartao.has(y.cartaoId)) y.cartaoId = aliasCartao.get(y.cartaoId); if (aliasCartao.has(y.faturaCartaoId)) y.faturaCartaoId = aliasCartao.get(y.faturaCartaoId); } }); return c; };
      const bate = (x) => igual(k, x, o) || (o.client && aliasCli.has(o.client) && igual(k, x, com(o))) || (k === 'fin' && ((o.cartaoId && aliasCartao.has(o.cartaoId)) || (o.faturaCartaoId && aliasCartao.has(o.faturaCartaoId))) && igual(k, x, com(o)));
      const T = lix.get(k + ':' + lid) || [];
      // a versão marcada que o outro PC tinha trazido DAQUI volta para casa: é o registro daqui
      const casa = VS.tem(o) ? o.versaoDe : obj(o.trazido) ? o.trazido.de : null, orig = !eu && casa != null && por[k].get(casa);
      if (orig && (bate(orig) || igual(k, orig, desmarcar(k, o)) || (o.client && aliasCli.has(o.client) && igual(k, orig, com(desmarcar(k, o)))) || (k === 'fin' && ((o.cartaoId && aliasCartao.has(o.cartaoId)) || (o.faturaCartaoId && aliasCartao.has(o.faturaCartaoId))) && igual(k, orig, com(desmarcar(k, o)))))) { if (k === 'clients') aliasCli.set(o.id, orig.id); if (k === 'cartoes') aliasCartao.set(o.id, orig.id); if (k === 'opps') aliasOpp.set(o.id, orig.id); if (k === 'fin') destinoFin.set(o.id, orig.id); /* quem aponta para ela aponta para o daqui */ r.iguais++; anota(chave, d.dig); continue; }
      if (k === 'fin' && lid !== o.id) destinoFin.set(o.id, lid);
      if (k === 'opps' && visto && eu && !bate(eu)) {
        const id = idCopia(k, o);
        if (temCopia(k, id)) aliasOpp.set(o.id, id);
      }
      if (k === 'cartoes' && visto && eu && !bate(eu)) {
        const id = idCopia(k, o);
        if (temCopia(k, id)) aliasCartao.set(o.id, id);
      }
      if (eu && bate(eu)) r.iguais++;
      else if (eu) { if (visto) r.jaTrazidos++; else poeCopia(k, o, lid); }
      else if (T.length) {
        if (T.some(bate)) { r.naLixeira++; if (k === 'clients') { const id = idCopia(k, o); if (por.clients.has(id)) aliasCli.set(o.id, id); else cliLix.set(o.id, o); } if (k === 'cartoes') { const id = idCopia(k, o); if (por.cartoes.has(id)) aliasCartao.set(o.id, id); else cartLix.set(o.id, o); } }
        else if (visto) { r.jaTrazidos++; if (k === 'clients') { const id = idCopia(k, o); if (por.clients.has(id)) aliasCli.set(o.id, id); } if (k === 'cartoes') { const id = idCopia(k, o); if (por.cartoes.has(id)) aliasCartao.set(o.id, id); } }
        else poeCopia(k, o, lid);
      } else {
        const c = clone(o); if (k === 'tasks' && aliasT.has(c.repProx)) c.repProx = aliasT.get(c.repProx);
        // versão de um registro que existe aqui (ou na Lixeira daqui): entra fora das contas, para a pessoa escolher
        const G = CONTAM.includes(k) ? daqui[k] : null, rz = G && G.raiz(c.id), irma = G && (G.viva.get(rz) || G.lixo.get(rz));
        if (irma) {
          const pro = G.propria.get(G.minha(c.id)); if (pro) c.versaoDe = pro; else if (!VS.tem(c)) c.versaoDe = irma;
          if (G.viva.has(rz)) delete c.vale; else c.vale = -1;
          if (!obj(c.trazido)) c.trazido = { de: c.versaoDe, em: ctx.agora };
          poe(k, c); mais(r.duas, k); r.lista.push({ k, id: c.id, de: c.versaoDe, nome: String(c[REG[k][1]] || 'Sem nome').slice(0, 120) });
        } else { poe(k, c); mais(r.novos, k); }
        if (k === 'items' && Array.isArray(V.packFiles)) { db.packFiles = Array.isArray(db.packFiles) ? db.packFiles : []; for (const p of V.packFiles) if (typeof p === 'string' && p.startsWith(o.id + '|') && !db.packFiles.includes(p)) db.packFiles.push(p); }
      }
      anota(chave, d.dig);
    }
  }

  const pontuouLa = [...V.tasks, ...V.trash.filter((t) => t && t.kind === 'task' && obj(t.data)).map((t) => t.data)].filter((o) => o.xpd && !VS.tem(o)).map((o) => ({ id: o.id, repProx: o.repProx })); // antes do laço abaixo, que troca ids
  // ----- Lixeira do outro PC: entra o que aqui não existe. Se a ficha está viva aqui, só entra quando o conteúdo é outro (com id próprio) -----
  function juntarLixeira(t) {
    const k = DE_LIXO[t.kind];
    if (!k || !obj(t.data) || t.data.id == null) { if (!db.trash.some((x) => estavel(x) === estavel(t))) { db.trash.push(t); r.lixeira++; } return; }
    if (lixChave.has(t.kind + ':' + t.data.id + ':' + t.at)) { const e = db.trash.find((x) => x.kind === t.kind && x.at === t.at && x.data && x.data.id === t.data.id); if (e && igual(k, e.data, t.data)) return; }
    const o = t.data; religa(k, o); if (k === 'fin') religaOpp(o); naFichaToda(o, (y) => { if (aliasCli.has(y.client)) y.client = aliasCli.get(y.client); if (k === 'fin') { if (aliasCartao.has(y.cartaoId)) y.cartaoId = aliasCartao.get(y.cartaoId); if (aliasCartao.has(y.faturaCartaoId)) y.faturaCartaoId = aliasCartao.get(y.faturaCartaoId); } });
    const eu = por[k].get(o.id), T = lix.get(k + ':' + o.id) || [];
    if ((eu && igual(k, eu, o)) || T.some((x) => igual(k, x, o))) return;
    if (eu || T.length) {
      const { id, tem } = copia(k, o); if (tem) { if (k === 'opps') aliasOpp.set(o.id, id); return; }
      if (jaVisto(k, k + ':' + o.id, o)) return; // esta versão já foi trazida quando ainda estava viva lá
      if (k === 'opps') aliasOpp.set(o.id, id);
      if (k === 'fin') destinoFin.set(o.id, id);
      marcar(k, o, o.id, ctx.agora); o.id = id;
    }
    db.trash.push({ ...t, data: o }); (lix.get(k + ':' + o.id) || lix.set(k + ':' + o.id, []).get(k + ':' + o.id)).push(o); r.lixeira++;
    if (k === 'items') { contaAnexos(o); poeAqui(o); }
    if (k === 'opps') oppsNovas.push(o);
    // conta fixa: o mês que lá está na Lixeira e aqui está vivo com outro id. Se a pessoa restaurar, não soma duas vezes
    if (k === 'fin' && o.serie && !VS.tem(o)) { const x = db.fin.find((y) => y.serie === o.serie && escopoFin(y) === escopoFin(o) && y.id !== o.id && !VS.tem(y) && ocorrencia(y) === ocorrencia(o)); if (x && !idsV.fin.has(x.id)) o.versaoDe = x.id; }
  }
  for (const t of lixoVindo) if (t?.kind !== 'opp') juntarLixeira(t);
  for (const o of oppsNovas) if (destinoFin.has(o.finId)) o.finId = destinoFin.get(o.finId);
  if (r.lixeira) db.trash.sort((a, b) => (b.at || 0) - (a.at || 0));

  // ----- Início: a montagem é a daqui. Do outro vem só o que a pessoa escreveu (bloco de notas, atalhos) e os widgets criados por ela -----
  const W = lista(db, 'homeWidgets'), escrito = (w) => String((obj(w.cfg) && (w.cfg.texto || w.cfg.links)) || '').trim();
  const poeW = (w, o) => { W.push(Object.assign({}, w, o, { ord: Math.max(-1, ...W.map((x) => Number(x.ord) || 0)) + 1 })); };
  for (const w of lista(V, 'homeWidgets')) {
    const eu = W.find((x) => x.id === w.id), ch = 'homeWidgets:' + w.id, h = sha(escrito(w)).slice(0, 16), id = 'tv-' + sha(ch + h).slice(0, 20);
    if (!eu) { if (escrito(w) || !/^w-/.test(w.id)) { poeW(w, {}); mais(r.novos, 'homeWidgets'); } }
    else if (escrito(w) && escrito(w) !== escrito(eu) && !String(mem[ch] || '').split(' ').includes(h) && !W.some((x) => x.id === id)) {
      poeW(w, { id, oculto: false, titulo: ((w.titulo || (w.tipo === 'nota' ? 'Notas' : 'Atalhos')).slice(0, 36) + SUFIXO) });
      mais(r.duas, 'homeWidgets'); r.lista.push({ k: 'homeWidgets', id, de: w.id, nome: w.titulo || (w.tipo === 'nota' ? 'Bloco de notas do Início' : 'Atalhos do Início') });
    }
    if (escrito(w)) anota(ch, h);
  }

  // ----- pontos: em cada dia e em cada contador fica o MAIOR (somar contaria duas vezes o que os dois já tinham) -----
  const G = obj(db.game) ? db.game : (db.game = {}), H = obj(V.game) ? V.game : {};
  const num = (v) => typeof v === 'number' && Number.isFinite(v);
  const maior = (a, b, f) => { if (num(b[f]) && b[f] > (Number(a[f]) || 0)) a[f] = b[f]; };
  const maiores = (a, b) => { for (const f of Object.keys(b)) if (f !== '__proto__') maior(a, b, f); };
  maior(G, H, 'xp'); maior(G, H, 'goalDays');
  if (obj(G.counters) && obj(H.counters)) maiores(G.counters, H.counters);
  if (obj(G.achievements) && obj(H.achievements)) for (const f of Object.keys(H.achievements)) if (f !== '__proto__' && !G.achievements[f]) G.achievements[f] = H.achievements[f];
  if (obj(G.log) && obj(H.log)) for (const d of Object.keys(H.log)) {
    if (!/^\d{4}-\d\d-\d\d$/.test(d) || !obj(H.log[d])) continue;
    if (!obj(G.log[d])) { G.log[d] = H.log[d]; continue; }
    const a = G.log[d], b = H.log[d]; maior(a, b, 'xp');
    for (const f of ['by', 'n']) if (obj(b[f])) { if (!obj(a[f])) a[f] = {}; maiores(a[f], b[f]); }
  }
  if (obj(G.streak) && obj(H.streak) && typeof H.streak.last === 'string' && num(H.streak.count)) {
    if (H.streak.last > String(G.streak.last || '') || (H.streak.last === G.streak.last && H.streak.count > (Number(G.streak.count) || 0))) G.streak = H.streak;
  }

  // o que já deu pontos lá não dá de novo aqui. Fica anotado à parte (db.pontuadas): o registro daqui não muda. Na tarefa que se repete, anota também
  // qual é a próxima: concluir a daqui não cria outra igual
  const P = Object.assign(Object.create(null), obj(db.pontuadas) ? db.pontuadas : {}), poePonto = (c, v) => { if (c !== '__proto__' && (P[c] === undefined || (P[c] === 1 && v !== 1))) P[c] = v; };
  if (obj(V.pontuadas)) for (const c of Object.keys(V.pontuadas)) poePonto(c.startsWith('tasks:') && aliasT.has(c.slice(6)) ? 'tasks:' + aliasT.get(c.slice(6)) : c, typeof V.pontuadas[c] === 'string' ? aliasT.get(V.pontuadas[c]) || V.pontuadas[c] : 1);
  const locais = (k, id) => [...(Array.isArray(local[k]) ? local[k] : []), ...(local.trash || []).filter((t) => t && DE_LIXO[t.kind] === k && obj(t.data)).map((t) => t.data)].filter((x) => x.id === id);
  const idxT = new Map(); for (const x of [...(local.tasks || []), ...(local.trash || []).filter((t) => t && t.kind === 'task' && obj(t.data)).map((t) => t.data)]) (idxT.get(x.id) || idxT.set(x.id, []).get(x.id)).push(x);
  for (const o of pontuouLa) {
    const id = aliasT.get(o.id) || o.id, L = idxT.get(id) || [];
    if (L.some((x) => !x.xpd)) poePonto('tasks:' + id, o.repProx ? aliasT.get(o.repProx) || o.repProx : 1);
  }
  const feito = (h, d) => (Number(obj(h.log) && h.log[d]) || 0) >= Math.max(1, Number(h.alvo) || 1), bateu = (g) => !!g.feitoEm || (Number(g.alvo) > 0 && Number(g.atual) >= Number(g.alvo));
  if (ctx.hoje) for (const o of V.habits) if (!VS.tem(o) && feito(o, ctx.hoje) && locais('habits', o.id).some((x) => !feito(x, ctx.hoje))) poePonto('habits:' + o.id + ':' + ctx.hoje, 1);
  for (const o of V.goals) if (!VS.tem(o) && bateu(o) && locais('goals', o.id).some((x) => !bateu(x))) poePonto('goals:' + o.id, 1);
  if (Object.keys(P).length) { db.pontuadas = {}; for (const c of Object.keys(P).sort()) db.pontuadas[c] = P[c]; }
  r.pontos = J(db.game) !== J(local.game) || J(db.pontuadas || {}) !== J(local.pontuadas || {});

  // ----- ajustes: valem os daqui; entram os que aqui nem existem -----
  if (obj(V.settings)) for (const f of Object.keys(V.settings)) {
    if (f !== '__proto__' && f !== 'finFiltros' && f !== 'temasProprios' && !COR_TEMA.includes(f) && !(f in db.settings) && (!SO_DAQUI.test(f) || f === 'pet')) db.settings[f] = V.settings[f];
  }
  if (Array.isArray(V.settings?.finFiltros)) {
    const filtros = lista(db.settings, 'finFiltros');
    const porId = new Map(filtros.map((f) => [f.id, f]));
    for (const dado of V.settings.finFiltros) {
      if (!obj(dado) || typeof dado.id !== 'string') continue;
      const filtro = clone(dado);
      if (aliasCli.has(filtro.client)) filtro.client = aliasCli.get(filtro.client);
      if (filtro.cat) {
        if (filtro.tipo) filtro.cat = nomeFin.get('finCats|' + filtro.tipo + '|' + filtro.cat) ?? filtro.cat;
        else {
          const s = nomeFin.get('finCats|saida|' + filtro.cat), e = nomeFin.get('finCats|entrada|' + filtro.cat);
          if (s != null && (e == null || e === s)) filtro.cat = s;
          else if (e != null && s == null) filtro.cat = e;
        }
      }
      if (filtro.forma) filtro.forma = nomeFin.get('finFormas||' + filtro.forma) ?? filtro.forma;
      const eu = porId.get(filtro.id);
      if (eu && estavel(eu) === estavel(filtro)) continue;
      if (eu) filtro.id = 'tv-' + sha('finFiltros:' + filtro.id + ':' + estavel(filtro)).slice(0, 20);
      if (porId.has(filtro.id)) continue;
      filtros.push(filtro);
      porId.set(filtro.id, filtro);
    }
  }
  // temas próprios: entram os que faltam; o mesmo id com outras cores entra com id novo
  const aliasTema = new Map();
  if (Array.isArray(V.settings?.temasProprios)) {
    for (const t of temas.validos(V.settings)) {
      const meus = lista(db.settings, 'temasProprios');
      const eu = meus.find((x) => obj(x) && x.id === t.id);
      if (eu && estavel(eu) === estavel(t)) continue;
      const id = eu ? 'tv-' + sha('temasProprios:' + t.id + ':' + estavel(t)).slice(0, 20) : t.id;
      if (id !== t.id) aliasTema.set(t.id, id);
      if (!meus.some((x) => obj(x) && x.id === id)) meus.push({ ...t, id });
    }
  }
  // a cor escolhida lá só entra se o tema dela existe aqui
  const idsTema = new Set([...temas.lista, ...temas.proprios(db.settings)].map((t) => t.id));
  if (obj(V.settings)) for (const f of COR_TEMA) {
    const id = aliasTema.get(V.settings[f]) || V.settings[f];
    if (!(f in db.settings) && idsTema.has(id)) db.settings[f] = id;
  }
  // partes do banco que esta versão não conhece: entram os registros (ou a parte inteira) que faltam
  for (const k of Object.keys(V)) {
    if (k === '__proto__' || CONHECIDAS.has(k) || k === 'trazidos' || k === 'pontuadas' || k === 'settings' || k === 'game' || k === 'version' || k === 'packFilesIni') continue;
    if (!(k in db)) { db[k] = V[k]; continue; }
    if (!Array.isArray(db[k]) || !Array.isArray(V[k])) continue;
    for (const o of V[k]) {
      if (!obj(o) || o.id == null) continue;
      const eu = db[k].find((x) => obj(x) && x.id === o.id), id = 'tv-' + sha(k + o.id + estavel(o)).slice(0, 20);
      if (!eu) db[k].push(o); else if (estavel(eu) !== estavel(o) && !db[k].some((x) => obj(x) && x.id === id)) db[k].push(Object.assign({}, o, { id, trazido: { de: o.id, em: ctx.agora } }));
    }
  }
  r.ajustes = [...Object.keys(db)].some((k) => k !== 'trazidos' && k !== 'pontuadas' && k !== 'game' && !CONHECIDAS.has(k) && J(db[k]) !== J(local[k])) || J(db.packFiles) !== J(local.packFiles);
  const trazidos = Object.assign({}, mem, memNova);
  db.trazidos = {}; for (const f of Object.keys(trazidos).sort()) db.trazidos[f] = trazidos[f];
  const soma = (g) => Object.values(g).reduce((s, n) => s + n, 0);
  r.semConferir = [...citados(db)].filter((f) => ctx.incertos.has(f)).sort(); // esperam sem que se saiba qual era o conteúdo lá
  r.totalNovos = soma(r.novos); r.totalDuas = soma(r.duas);
  return { db, r, mudou: J(Object.assign({}, db, { trazidos: 0 })) !== J(Object.assign({}, local, { trazidos: 0 })) };
}

module.exports = { juntar, preparar, citados, anexosDe, arqDe, trocarArquivos, chaveNome, citacoes, NADA, nomeReal, nomeEspera, separar, confirmaveis, loteDe, comExtras, tirarExtras, fichasDe, comVersoes, trocarNasVersoes, juntarVersoes, deAparelho, cortou, vinculoPerdido, SUFIXO, ETIQ };
