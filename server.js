// MyLoot - servidor local (só módulos nativos do Node).
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const cp = require('child_process');
const os = require('os');
const crypto = require('crypto');
const stream = require('stream');
const zlib = require('zlib');
const VS = require('./public/versoes');
const FIN_CALC = require('./public/fin_calc');
const WIN = process.platform === 'win32', MAC = process.platform === 'darwin';
const UPD = require('./atualizar');
const SMOKE_ATUALIZACAO = process.argv[2] === '--verificar-atualizacao';

const ROOT = __dirname;
const REVISAO_SUPERVISIONADA = process.argv[2] === '--abrir-revisao' && !!process.send;
const REINICIANDO = process.argv.includes('--reiniciando');
const INSTALACAO = module.parent?.exports?.instalacaoMyLoot || ROOT;
const DATA_REAL = process.env.MYLOOT_DATA || process.env.MOCHILA_DATA || path.join(INSTALACAO, 'data');
const DB_VERSION = 3;
if (require.main === module && REVISAO_SUPERVISIONADA) {
  process.once('disconnect', () => process.exit(1));
  const raiz = process.argv[3];
  if (raiz !== ROOT) {
    // Revisões guardadas antes do teste de abertura podem não proteger o banco por conta própria.
    if (!UPD.validadaParaAbertura(raiz)) verificarBancoEm(path.join(DATA_REAL, 'db.json'));
    module.exports.instalacaoMyLoot = ROOT;
    require(path.join(raiz, 'server.js'));
    return;
  }
}
if (require.main === module && !SMOKE_ATUALIZACAO && !REVISAO_SUPERVISIONADA) {
  const selecao = UPD.estado(ROOT);
  if (selecao.reparar || selecao.atual !== '.') {
    UPD.supervisionar(ROOT, selecao, REINICIANDO);
    return;
  }
}
const PORT = SMOKE_ATUALIZACAO ? (Number(process.argv[3]) || 0)
  : (Number(process.env.MYLOOT_PORT || process.env.MOCHILA_PORT) || 4321);
const PUB = path.join(ROOT, 'public');
// O chat precisa do caminho de data/ já resolvido (atalho ou junction); a verificação de uma versão nova usa pasta descartável.
const DATA_CONFIG = SMOKE_ATUALIZACAO ? fs.mkdtempSync(path.join(os.tmpdir(), 'myloot-abertura-')) : path.resolve(DATA_REAL);
fs.mkdirSync(DATA_CONFIG, { recursive: true });
const RESOLVIDO = fs.realpathSync.native(DATA_CONFIG);
const DATA = WIN && /^\\\\/.test(RESOLVIDO) && !/^\\\\/.test(DATA_CONFIG) ? fs.realpathSync(DATA_CONFIG) : RESOLVIDO;
if (SMOKE_ATUALIZACAO) {
  // Só o diretório descartável criado por esta verificação.
  process.on('exit', () => { try { fs.rmSync(DATA_CONFIG, { recursive: true, force: true }); } catch (_) {} });
}
const DB = path.join(DATA, 'db.json');
const BAK = path.join(DATA, 'backups');
const ANX = path.join(DATA, 'anexos');
const MINI = path.join(DATA, 'miniaturas'); // imagem da 1ª página dos PDFs (gerada uma vez pelo app; dá para apagar, volta sozinha)
const MANIFEST = path.join(DATA, 'drive-manifest.json');

// anexos que podem abrir dentro do app (o resto sempre baixa como arquivo)
const ANEXO_NA_TELA = new Set(['.png', '.jpg', '.jpeg', '.gif', '.webp', '.ico', '.pdf', '.txt', '.md', '.mp3', '.wav', '.ogg', '.opus', '.m4a', '.mp4', '.webm']);
const MIME = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.gif': 'image/gif', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.pdf': 'application/pdf',
  '.txt': 'text/plain; charset=utf-8', '.md': 'text/plain; charset=utf-8', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.ogg': 'audio/ogg', '.opus': 'audio/ogg', '.m4a': 'audio/mp4',
  '.mp4': 'video/mp4', '.webm': 'video/webm', '.ttf': 'font/ttf', '.woff2': 'font/woff2',
};

// ---------- dados ----------
const today = () => { const d = new Date(), p = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; }; // dia local
// id de item usado em nome de pasta/arquivo (Drive, exportar): só letras, números, _ e -; nunca sai da pasta
const idSeg = (id) => String(id == null ? '' : id).replace(/[^\w-]/g, '_').slice(0, 80) || 'item';
const uid = () => Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-4);

function defaults() {
  return {
    version: DB_VERSION,
    settings: { theme: 'dark', themeAuto: true, fontScale: 1, compact: false, sounds: true, musica: false, musicaVol: 0.2, musicaLoop: false, confetti: true, gamify: true, dailyGoal: 50,
      view: 'grid', boardBy: 'status', janela: 'app', aiModel: 'claude-opus-5-5', drive: { on: false, path: '' } },
    categories: [], items: [], tasks: [], trash: [], clients: [], opps: [], fin: [], cartoes: [], habits: [], goals: [], tools: [], cliCols: [], pastas: [],
    itemStatus: [], taskPrios: [], finCats: [], finFormas: [], toolGroups: [], homeWidgets: HOME_W.map((o) => Object.assign({}, o, { cfg: {} })),
    game: { xp: 0, log: {}, streak: { last: '', count: 0 }, achievements: {}, counters: {}, goalDays: 0 },
  };
}

// primeira abertura (só quando ainda não existe db.json): categorias básicas e a nota de boas-vindas.
// Tarefas, clientes e financeiro nascem vazios; os materiais prontos entram pelos pacotes da pasta exemplos/.
function seed() {
  const d = defaults();
  const now = Date.now();
  d.categories = [
    { id: 'c-ia', name: 'Inteligência Artificial', icon: '🤖', color: '#8b5cf6' },
    { id: 'c-est', name: 'Estudos', icon: '📘', color: '#3ad7ff' },
    { id: 'c-dev', name: 'Programação', icon: '💻', color: '#3cffaa' },
    { id: 'c-vida', name: 'Vida pessoal', icon: '🏡', color: '#ffbe46' },
  ];
  const mk = (i, o) => Object.assign({ id: 's' + i, type: 'nota', title: '', desc: '', content: '', checklist: [], links: [], attachments: [], cat: '', status: 'ver', tags: [], date: '', fav: false, created: now - i * 3600e3, updated: now - i * 3600e3 }, o);
  d.items = [
    mk(9, { type: 'nota', title: 'Bem-vindo ao MyLoot! 🎁', cat: 'c-vida', status: 'ver', fav: true, tags: ['comece-aqui'], desc: 'Guarde tudo num lugar só.', content: 'Dicas rápidas:\n• Ctrl+K busca em tudo\n• Arraste um arquivo para a janela para criar um item\n• Clique direito no cartão abre o menu\n• Concluir tarefas dá XP — suba de nível!' }),
  ];
  return d;
}

// ids e valores que a tela põe dentro de atributos HTML: só caracteres seguros (dado vindo de backup ou de outro programa
// não consegue injetar código). A mesma troca vale para o id e para quem aponta para ele, então as ligações continuam.
const SEGURO = /^[\w.:-]{1,100}$/;
const sid = (v) => (v == null || v === '' ? v : SEGURO.test(String(v)) ? v : String(v).replace(/[^\w.:-]/g, '_').slice(0, 100));
const COR = /^#[0-9a-f]{3,8}$/i;
const CLI_COLS = [
  { id: 'prospect', name: 'Prospect', em: '🎯', color: '#ffbe46', ord: 0 }, { id: 'ativo', name: 'Ativo', em: '🟢', color: '#3cffaa', ord: 1 },
  { id: 'pausado', name: 'Pausado', em: '⏸️', color: '#3ad7ff', ord: 2 }, { id: 'encerrado', name: 'Encerrado', em: '📁', color: '#9aa3c9', ord: 3 },
];
const umDe = (v, L, pad) => (L.includes(v) ? v : pad);
const TIPOS = ['estudo', 'prompt', 'instrucao', 'comando', 'link', 'nota'];
// tipos de item (v2.21.0): os 6 ids são fixos (Conexões, exportação e voz dependem deles); a pessoa muda nome, emoji, cor, ordem e esconde
const ITEM_TIPOS = [['estudo', 'Estudo / PDF', '📚', '#3ad7ff'], ['prompt', 'Prompt', '✨', '#a78bfa'], ['instrucao', 'Instrução', '📜', '#ffbe46'],
  ['comando', 'Comando', '⌨️', '#3cffaa'], ['link', 'Link', '🔗', '#ff7ac6'], ['nota', 'Nota', '📝', '#ff9d4a']].map(([id, name, em, color], i) => ({ id, name, em, color, ord: i, oculto: false }));
// listas de opções que a pessoa edita (v2.20.0). Os padrão têm id FIXO: dois PCs que criam o padrão sozinhos
// chegam aos mesmos ids, e trazer o backup de um para o outro (juntar.js) não duplica.
const ITEM_ST = [
  { id: 'ver', name: 'Para ver', em: '👀', color: '#ffbe46', ord: 0 }, { id: 'and', name: 'Em andamento', em: '⛏️', color: '#3ad7ff', ord: 1 },
  { id: 'ok', name: 'Concluído', em: '✅', color: '#3cffaa', ord: 2 },
];
const TASK_PR = [
  { id: 'alta', name: 'Alta', em: '🔴', color: '#ff486e', ord: 0 }, { id: 'media', name: 'Média', em: '🟡', color: '#ffbe46', ord: 1 },
  { id: 'baixa', name: 'Baixa', em: '🔵', color: '#3ad7ff', ord: 2 },
];
const FIN_CATS = [
  ['fe-servico', 'entrada', 'Serviço / cliente', '🤝'], ['fe-venda', 'entrada', 'Venda de produto', '🛍️'], ['fe-comissao', 'entrada', 'Comissão / parceria', '🤜'],
  ['fe-rend', 'entrada', 'Rendimento', '📈'], ['fe-outros', 'entrada', 'Outros', '➕'],
  ['fs-ferr', 'saida', 'Ferramentas e assinaturas', '🧰'], ['fs-imp', 'saida', 'Impostos e taxas', '🏛️'], ['fs-ads', 'saida', 'Anúncios e marketing', '📣'],
  ['fs-equip', 'saida', 'Equipamentos', '💻'], ['fs-pro', 'saida', 'Pró-labore / salário', '👤'], ['fs-equipe', 'saida', 'Equipe e freelas', '👥'],
  ['fs-casa', 'saida', 'Casa e contas', '🏠'], ['fs-alim', 'saida', 'Alimentação', '🍽️'], ['fs-transp', 'saida', 'Transporte', '🚗'], ['fs-outros', 'saida', 'Outros', '➖'],
].map(([id, tipo, name, em], i) => ({ id, tipo, name, em, color: tipo === 'entrada' ? '#3cffaa' : '#ff7e00', ord: i }));
const FIN_FORMAS = [['fp-pix', 'PIX', '⚡'], ['fp-cartao', 'Cartão', '💳'], ['fp-boleto', 'Boleto', '🧾'], ['fp-transf', 'Transferência', '🏦'], ['fp-dinheiro', 'Dinheiro', '💵']]
  .map(([id, name, em], i) => ({ id, name, em, color: '#9aa3c9', ord: i }));
// Início montado com widgets: o padrão repete o Início de antes da v2.20.0
const HOME_W = [
  ['w-saudacao', 'saudacao', 'g', ''], ['w-mapa', 'mapa', 'p', 'duplo'], ['w-captura', 'captura', 'g', ''], ['w-hoje', 'hoje', 'm', ''],
  ['w-missoes', 'missoes', 'm', ''], ['w-andamento', 'andamento', 'p', ''], ['w-favoritos', 'favoritos', 'p', ''], ['w-recentes', 'recentes', 'p', ''],
].map(([id, tipo, tam, alto], i) => ({ id, tipo, tam, alto, ord: i, oculto: false, updated: 0 }));
const W_TAM = ['p', 'm', 'g', 'cheio'];
const texto = (v) => String(v == null ? '' : v).replace(/[<>]/g, '');
// lista de opções: nome, emoji e cor limpos; vazia volta ao padrão (precisa de pelo menos uma), menos onde `vazio` permite
function limparOpc(out, k, padrao, extra) {
  if (!out[k].length && padrao.length) out[k] = padrao.map((o) => Object.assign({}, o));
  out[k] = out[k].map((o, i) => Object.assign({ // sem limite de quantidade nem de tamanho: cortar aqui apagaria registro ou soltaria vínculo
    id: o.id || uid(), name: String(o.name || 'Sem nome').replace(/[<>]/g, ''), em: String(o.em || '').replace(/[<>"'&]/g, ''),
    color: COR.test(String(o.color || '')) ? o.color : '#9aa3c9', ord: Number.isFinite(+o.ord) ? +o.ord : i, updated: o.updated || 0,
  }, extra ? extra(o) : {}));
}
function limparWidgets(out, raw) {
  if (!Array.isArray(raw.homeWidgets)) out.homeWidgets = HOME_W.map((o) => Object.assign({}, o, { cfg: {} })); // lista vazia é escolha da pessoa: fica vazia
  out.homeWidgets = out.homeWidgets.map((w, i) => {
    const cfg = {};
    if (w.cfg && typeof w.cfg === 'object' && !Array.isArray(w.cfg)) {
      for (const [c, v] of Object.entries(w.cfg)) {
        if (!/^\w{1,30}$/.test(c) || c === '__proto__') continue;
        if (typeof v === 'string') cfg[c] = v;
        else if (typeof v === 'number' && Number.isFinite(v)) cfg[c] = v;
        else if (typeof v === 'boolean') cfg[c] = v;
        else if (Array.isArray(v)) cfg[c] = v.filter((x) => typeof x === 'string');
      }
    }
    return { id: sid(w.id || uid()), tipo: /^[a-z]{2,20}$/.test(w.tipo || '') ? w.tipo : 'nota', ord: Number.isFinite(+w.ord) ? +w.ord : i,
      tam: umDe(w.tam, W_TAM, 'm'), alto: w.alto === 'duplo' ? 'duplo' : '', oculto: !!w.oculto, soPc: !!w.soPc, soCel: !!w.soCel,
      titulo: texto(w.titulo), cfg, updated: w.updated || 0 };
  });
}
const OPCS = ['itemStatus', 'taskPrios', 'finCats', 'finFormas', 'toolGroups', 'itemTypes', 'taskLists', 'cliCampos'];
function limparIds(out) {
  for (const k of ['categories', 'items', 'tasks', 'clients', 'fin', 'cartoes', 'habits', 'goals', 'tools', 'cliCols', 'pastas', ...OPCS]) for (const o of out[k]) { if (o.id != null) o.id = sid(o.id); }
  for (const t of out.tasks) t.prio = sid(t.prio) || 'media';
  for (const it of out.items) it.status = sid(it.status) || 'ver';
  for (const t of out.tasks) {
    if (t.lista) t.lista = sid(t.lista);
    if (t.iaSessao) t.iaSessao = sid(t.iaSessao);
    if ('aguardando' in t) t.aguardando = !!t.aguardando;
  }
  for (const c of out.clients) {
    const x = {}; if (c.extra && typeof c.extra === 'object' && !Array.isArray(c.extra)) for (const [k, v] of Object.entries(c.extra)) if (typeof v === 'string' || typeof v === 'number') x[sid(k)] = String(v).slice(0, 2000);
    if (c.extra !== undefined || Object.keys(x).length) c.extra = x;
  }
  for (const f of out.tools) { if (f.g != null) f.g = sid(f.g); }
  for (const c of out.categories) { if (c.color != null && !COR.test(String(c.color))) c.color = '#8b5cf6'; }
  for (const t of out.trash) { if (t.data && typeof t.data === 'object' && t.data.id != null) t.data.id = sid(t.data.id); if (t.kind != null) t.kind = sid(t.kind); }
  for (const c of out.clients) c.status = sid(c.status) || 'ativo';
  for (const k of ['items', 'tasks', 'fin']) for (const o of out[k]) { if (o.client) o.client = sid(o.client); if (o.serie) o.serie = sid(o.serie); }
  for (const f of out.fin) {
    if (f.cartaoId) f.cartaoId = sid(f.cartaoId);
    if (f.faturaCartaoId) f.faturaCartaoId = sid(f.faturaCartaoId);
  }
  for (const k of ['items', 'tasks', 'clients', 'fin', 'cartoes', 'habits', 'goals', 'tools', 'opps']) for (const o of out[k] || []) if (o && o.versaoDe) o.versaoDe = sid(o.versaoDe);
  for (const it of out.items) { if (it.cat) it.cat = sid(it.cat); }
}

function verificarFormato(raw) {
  if (Number(raw?.version) > DB_VERSION) {
    throw Object.assign(new Error('O banco usa um formato de dados mais novo. Abra uma versão compatível do MyLoot.'),
      { code: 'MYLOOT_BANCO_MAIS_NOVO' });
  }
}

function verificarBancoEm(arquivo) {
  let bruto;
  try { bruto = JSON.parse(fs.readFileSync(arquivo, 'utf8')); }
  catch (e) { if (e.code && e.code !== 'ENOENT') throw e; }
  verificarFormato(bruto);
}

// migra qualquer formato antigo para o atual, sem perder nada.
// REGRA: não esvazia, não corta e não descarta valor que a pessoa já tinha salvo (data com hora, link de outro programa, emoji longo…).
// A proteção contra HTML e endereço perigoso fica em quem mostra, abre ou exporta (M.esc, M.fmtDate, M.urlAbre no app; mdLink e yaml aqui).
function migrate(raw) {
  verificarFormato(raw);
  const d = defaults();
  if (!raw || typeof raw !== 'object') return d;
  const out = Object.assign({}, d, raw);
  out.settings = Object.assign({}, d.settings, raw.settings || {});
  out.settings.drive = Object.assign({}, d.settings.drive, (raw.settings || {}).drive || {});
  // menus da pessoa (ordem, ocultos e os 3 atalhos do celular): só ids de página, para nenhum backup de fora pôr HTML na barra
  for (const k of ['bnav', 'navOrdem', 'navOculto']) if (k in out.settings) { const L = Array.isArray(out.settings[k]) ? out.settings[k].filter((x) => typeof x === 'string' && /^[a-z]{1,12}$/.test(x)).slice(0, 40) : []; if (k === 'bnav' && L.length !== 3) delete out.settings[k]; else out.settings[k] = L; }
  out.game = Object.assign({}, d.game, raw.game || {});
  out.game.streak = Object.assign({}, d.game.streak, out.game.streak || {});
  for (const k of ['log', 'achievements', 'counters']) if (out.game[k] == null) out.game[k] = {};
  if ('pontuadas' in out && (!out.pontuadas || typeof out.pontuadas !== 'object' || Array.isArray(out.pontuadas))) delete out.pontuadas; // o que já deu pontos em outro computador (juntar.js)
  for (const k of ['categories', 'items', 'tasks', 'trash', 'clients', 'fin', 'cartoes', 'habits', 'goals', 'tools', 'cliCols', 'pastas', 'homeWidgets', ...OPCS]) out[k] = Array.isArray(out[k]) ? out[k].filter((o) => o && typeof o === 'object' && !Array.isArray(o)) : [];
  out.opps = Array.isArray(out.opps) ? out.opps.filter((o) => o && typeof o === 'object' && !Array.isArray(o)) : [];
  for (const o of out.opps) {
    o.id = sid(o.id || uid()) || uid();
    o.client = sid(o.client || ''); o.finId = sid(o.finId || '');
    o.titulo = String(o.titulo || ''); o.obs = String(o.obs || '');
    o.estagio = umDe(o.estagio, ['lead', 'proposta', 'negoc', 'ganho', 'perdido'], 'lead');
    o.valor = Math.round((Number(o.valor) || 0) * 100) / 100;
    o.previsao = o.previsao || ''; o.created = o.created || Date.now(); o.updated = o.updated || o.created;
  }
  limparOpc(out, 'itemStatus', ITEM_ST);
  limparOpc(out, 'taskPrios', TASK_PR);
  limparOpc(out, 'finCats', FIN_CATS, (o) => ({ tipo: o.tipo === 'saida' ? 'saida' : 'entrada' }));
  limparOpc(out, 'finFormas', FIN_FORMAS);
  limparOpc(out, 'toolGroups', []); // grupos próprios de "Minhas ferramentas" (os oficiais ficam no código)
  limparOpc(out, 'itemTypes', ITEM_TIPOS, (o) => ({ oculto: !!o.oculto, name: String(o.name || 'Tipo').replace(/[<>"'&]/g, '').slice(0, 40) || 'Tipo' }));
  limparOpc(out, 'taskLists', []); // listas (projetos) de tarefas: t.lista aponta para uma delas
  limparOpc(out, 'cliCampos', [], (o) => ({ tipo: umDe(o.tipo, ['texto', 'numero', 'data', 'link'], 'texto') })); // campos próprios da ficha do cliente (c.extra)
  out.itemTypes = out.itemTypes.filter((o, i, L) => TIPOS.includes(o.id) && L.findIndex((x) => x.id === o.id) === i);
  for (const t of ITEM_TIPOS) if (!out.itemTypes.some((o) => o.id === t.id)) out.itemTypes.push(Object.assign({}, t));
  limparWidgets(out, raw);
  out.fin.forEach((f) => {
    if (f.oppId) f.oppId = sid(f.oppId);
    f.id = f.id || uid(); f.tipo = f.tipo === 'saida' ? 'saida' : 'entrada'; f.valor = Math.round((Number(f.valor) || 0) * 100) / 100;
    f.data = diaDe(f.data) || today(); // data com hora junto: fica o dia dela
    f.pago = f.pago === true || f.pago === 1 || /^(true|1|sim|pago|recebido|quitado)$/i.test(String(f.pago ?? '').trim());
    for (const k of ['desc', 'pagoEm', 'cat', 'client', 'forma', 'serie', 'parc', 'obs']) f[k] = f[k] || '';
    if (f.escopo != null && f.escopo !== '') f.escopo = f.escopo === 'pessoal' ? 'pessoal' : 'empresa';
    if (f.destino != null && f.destino !== '') f.destino = f.destino === 'pessoal' ? 'pessoal' : '';
    if (f.natureza != null && f.natureza !== '') f.natureza = umDe(f.natureza, ['pro-labore', 'distribuicao'], '');
    if ('dispensado' in f) f.dispensado = !!f.dispensado;
    if (f.cartaoId) f.cartaoId = sid(f.cartaoId);
    if (f.faturaCartaoId) f.faturaCartaoId = sid(f.faturaCartaoId);
    if (f.faturaMes != null) f.faturaMes = /^\d{4}-\d\d$/.test(String(f.faturaMes)) ? String(f.faturaMes) : '';
    if (Array.isArray(f.baixas)) {
      const vistos = new Set();
      f.baixas = f.baixas.filter((b) => b && typeof b === 'object').map((b) => {
        const id = sid(String(b.id || uid()));
        const centavos = Math.max(0, Math.round(Number(b.centavos) || 0));
        return { id, data: diaDe(b.data) || '', centavos };
      }).filter((b) => b.id && b.centavos > 0 && !vistos.has(b.id) && vistos.add(b.id));
    }
    if (Array.isArray(f.baixasDel)) {
      f.baixasDel = [...new Set(f.baixasDel.filter((x) => typeof x === 'string' && x).map((x) => sid(x)).filter(Boolean))].slice(-100);
    }
    if (Array.isArray(f.baixas) || f.dispensado) FIN_CALC.recalcularPago(f);
  });
  out.cartoes.forEach((c) => {
    c.id = c.id || uid();
    c.nome = String(c.nome || '').slice(0, 80);
    c.fechamento = Math.min(31, Math.max(1, Math.trunc(Number(c.fechamento) || 1)));
    c.vencimento = Math.min(31, Math.max(1, Math.trunc(Number(c.vencimento) || 10)));
    c.escopo = c.escopo === 'empresa' ? 'empresa' : 'pessoal';
  });
  out.clients.forEach((c) => {
    c.id = c.id || uid(); c.nome = c.nome || ''; c.status = c.status || 'ativo';
    for (const k of ['empresa', 'email', 'whats', 'insta', 'site', 'trello', 'pasta', 'notas']) c[k] = c[k] || '';
    c.tags = Array.isArray(c.tags) ? c.tags : []; c.created = c.created || Date.now(); c.updated = c.updated || c.created;
    if ('contatos' in c) c.contatos = Array.isArray(c.contatos) ? c.contatos.filter((o) => o && typeof o === 'object' && !Array.isArray(o)) : [];
    c.status = String(c.status).slice(0, 100); // o id da coluna passa por sid() em limparIds
  });
  // pastas da Biblioteca (em níveis): parent aponta para outra pasta; pasta que sumiu ou laço vira raiz
  { const vistos = new Set(); out.pastas = out.pastas.filter((o) => { const id = sid(String(o.id || '')); if (!id || !vistos.has(id)) { if (id) vistos.add(id); return true; } return false; }); } // id repetido: fica a primeira
  out.pastas = out.pastas.map((o, i) => ({ id: sid(o.id || uid()), name: String(o.name || 'Pasta').replace(/[<>"'&]/g, '') || 'Pasta', parent: o.parent ? sid(String(o.parent).slice(0, 100)) : '', ord: Number.isFinite(+o.ord) ? +o.ord : i, fechada: !!o.fechada, updated: o.updated || 0 }));
  { // índice por id e resultado guardado: árvore funda (ou de backup de fora) não deixa a leitura lenta
    const por = new Map(out.pastas.map((o) => [o.id, o])), bom = new Map();
    // só a pasta que fecha o laço (ou que aponta para pasta que sumiu) vira raiz; as de baixo continuam dentro dela
    // devolve '' se o caminho chega à raiz; senão, a pasta cujo elo está errado (fecha o laço ou aponta para pasta que sumiu)
    const sobe = (o) => { const cam = [], ja = new Set(); let x = o; while (x) { if (bom.has(x.id)) { cam.forEach((c) => bom.set(c, true)); return ''; } if (ja.has(x.id)) return cam[cam.length - 1]; cam.push(x.id); ja.add(x.id); if (!x.parent) { cam.forEach((c) => bom.set(c, true)); return ''; } const y = por.get(x.parent); if (!y) return x.id; x = y; } return ''; };
    out.pastas.forEach((o) => { let corta; while ((corta = sobe(o))) por.get(corta).parent = ''; });
  }
  // colunas do funil de clientes: a pessoa cria, renomeia, reordena e apaga (quadro estilo Trello)
  if (!out.cliCols.length) out.cliCols = CLI_COLS.map((o) => Object.assign({}, o));
  out.cliCols = out.cliCols.map((o, i) => ({
    id: o.id || uid(), name: String(o.name || 'Coluna'), em: String(o.em || '').replace(/[<>"'&]/g, ''),
    color: COR.test(String(o.color || '')) ? o.color : '#9aa3c9', ord: Number.isFinite(+o.ord) ? +o.ord : i, updated: o.updated || 0,
  }));
  out.items.forEach((it) => {
    it.id = it.id || uid();
    it.type = it.type || 'nota';
    it.title = it.title || '';
    it.desc = it.desc || '';
    it.content = it.content || '';
    it.checklist = Array.isArray(it.checklist) ? it.checklist : [];
    it.links = Array.isArray(it.links) ? it.links : [];
    it.attachments = Array.isArray(it.attachments) ? it.attachments.filter((a) => a && typeof a === 'object') : [];
    it.attachments.forEach((a) => { a.id = sid(String(a.id || uid()).slice(0, 100)); }); // o id do anexo vai para data-id na ficha
    it.tags = Array.isArray(it.tags) ? it.tags : [];
    it.status = String(it.status || 'ver').slice(0, 100); // id de db.itemStatus (passa por sid() em limparIds)
    it.type = umDe(it.type, TIPOS, 'nota');
    it.cat = it.cat || '';
    it.date = it.date || '';
    it.fav = !!it.fav;
    it.client = it.client || '';
    it.pasta = it.pasta ? sid(String(it.pasta).slice(0, 100)) : '';
    it.created = it.created || Date.now();
    it.updated = it.updated || it.created;
  });
  out.tasks.forEach((t) => { t.id = t.id || uid(); t.text = t.text || ''; t.date = t.date || ''; t.prio = t.prio || 'media'; t.done = !!t.done; t.created = t.created || Date.now(); t.client = t.client || ''; t.rep = t.rep || ''; t.hora = t.hora || ''; t.prio = String(t.prio).slice(0, 100); });
  limparIds(out);
  out.version = DB_VERSION;
  return out;
}

const dormir = (ms) => { try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms); } catch (_) {} };
const erro503 = (msg, code) => Object.assign(new Error(msg), { status: 503, code });
let corrompidoSalvo = null;

function readDB() {
  let txt = '', readErr = null;
  for (let i = 0; i < 4; i++) {
    try { txt = fs.readFileSync(DB, 'utf8'); readErr = null; break; }
    catch (e) {
      if (e.code === 'ENOENT') return { db: seed(), fresh: true };
      readErr = e;
      if (i < 3) dormir(45);
    }
  }
  if (readErr) {
    logErro('db.json indisponível (' + (readErr.code || readErr.message) + ')');
    throw erro503('O arquivo dos seus dados está temporariamente ocupado. Tente de novo em instantes.', readErr.code);
  }
  let raw, parseErr = null;
  try {
    const clean = txt.replace(/^\uFEFF/, '');
    if (!clean.trim()) throw new SyntaxError('arquivo vazio');
    raw = JSON.parse(clean);
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new SyntaxError('formato inválido');
  } catch (e) {
    parseErr = e;
  }
  if (!parseErr) return { db: migrate(raw), fresh: false };

  // arquivo corrompido (JSON inválido ou vazio): guarda cópia e volta para a cópia automática mais nova
  if (corrompidoSalvo !== txt) {
    try { fs.copyFileSync(DB, path.join(DATA, 'db.corrompido-' + Date.now() + '.json')); corrompidoSalvo = txt; } catch (_) {}
  }
  let baks = [];
  try {
    baks = fs.readdirSync(BAK).filter((f) => RE_COPIA.test(f)).map((f) => ({ f, t: fs.statSync(path.join(BAK, f)).mtimeMs })).sort((a, b) => b.t - a.t);
  } catch (_) {}
  for (const { f: b } of baks) {
    let bakRaw;
    try {
      bakRaw = JSON.parse(fs.readFileSync(path.join(BAK, b), 'utf8').replace(/^\uFEFF/, ''));
      if (!bakRaw || typeof bakRaw !== 'object' || !Array.isArray(bakRaw.items)) continue;
    } catch (_) { continue; }
    const db = migrate(bakRaw);
    try { gravarArquivo(DB, JSON.stringify(db, null, 1)); }
    catch (we) {
      logErro('falha ao gravar recuperação da cópia ' + b + ': ' + we.message);
      throw erro503('Não consegui restaurar a cópia automática porque o arquivo de dados está ocupado.', we.code);
    }
    REV++;
    RECUPERADO = { de: b, em: Date.now() };
    logErro('db.json ilegível: recuperado da cópia ' + b + ' (' + parseErr.message + ')');
    return { db, fresh: false, recuperado: true };
  }
  logErro('db.json ilegível sem cópia válida (' + parseErr.message + ')');
  throw erro503('O arquivo dos seus dados está danificado e nenhuma cópia automática pôde ser recuperada. Nada foi sobrescrito.');
}

// REV muda a cada gravação: o PC e o celular comparam para não salvar um por cima do outro
let REV = Date.now();
let RECUPERADO = null; // { de, em } quando o db.json estava ilegível e voltou de uma cópia
const ERROS = path.join(DATA, 'erros.log');
function logErro(msg) { try { fs.appendFileSync(ERROS, new Date().toISOString() + ' ' + String(msg).slice(0, 2000) + '\n'); } catch (_) {} }
// grava em .tmp, força o disco (queda de energia não deixa arquivo vazio) e só então troca
function gravarArquivo(f, txt) {
  const tmp = f + '.tmp', fd = fs.openSync(tmp, 'w');
  try { fs.writeSync(fd, txt); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
  for (let i = 1; ; i++) try { fs.renameSync(tmp, f); return; } catch (e) { if (i > 20 || !['EPERM', 'EACCES', 'EBUSY'].includes(e.code)) throw e; dormir(25); } // no Windows, o antivírus prende o arquivo por um instante
}
function writeDB(db) {
  dailyBackup(); // a cópia do dia guarda o banco de ANTES da primeira gravação do dia
  gravarArquivo(DB, JSON.stringify(db, null, 1));
  REV++;
}

function dailyBackup() {
  const f = path.join(BAK, 'db-' + today() + '.json');
  if (fs.existsSync(f) || !fs.existsSync(DB)) return;
  try {
    fs.copyFileSync(DB, f);
    const all = fs.readdirSync(BAK).filter((x) => /^db-.*\.json$/.test(x)).sort();
    // mantém os 20 mais recentes (arquivos extras são movidos para _antigos, nunca apagados)
    const extra = all.slice(0, Math.max(0, all.length - 20));
    if (extra.length) {
      const old = path.join(BAK, '_antigos');
      fs.mkdirSync(old, { recursive: true });
      extra.forEach((x) => { try { fs.renameSync(path.join(BAK, x), path.join(old, x)); } catch (_) {} });
    }
  } catch (_) {}
}

// ---------- utilitários http ----------
// compressão só para quem vem pela rede (celular): no próprio PC comprimir custa mais do que economiza
const TEXTO = /^(text\/|application\/json|application\/javascript|image\/svg)/;
function comprimir(req, tipo, n) {
  if (!req || n < 2048 || !TEXTO.test(tipo || '')) return false;
  const ip = String(req.socket && req.socket.remoteAddress || '');
  if (ip === '127.0.0.1' || ip === '::1' || ip === '::ffff:127.0.0.1') return false;
  return /\bgzip\b/.test(req.headers['accept-encoding'] || '');
}
function send(res, code, body, type, extra) {
  let buf = Buffer.isBuffer(body) ? body : Buffer.from(typeof body === 'string' ? body : JSON.stringify(body));
  const h = Object.assign({ 'Content-Type': type || 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }, extra || {});
  if (!h['Content-Encoding'] && !h['Content-Disposition'] && comprimir(res.req, h['Content-Type'], buf.length)) {
    buf = zlib.gzipSync(buf, { level: 5 }); h['Content-Encoding'] = 'gzip'; h.Vary = 'Accept-Encoding';
  }
  h['Content-Length'] = buf.length;
  res.writeHead(code, h);
  res.end(buf);
}
// o banco inteiro passa por aqui ao salvar e ao restaurar: o limite é folgado, e «Juntar» recusa o que passaria dele (LIM_JUNTO), para nunca
// montar um banco que o app depois não consegue gravar
const LIM_BANCO = 480e6, LIM_JUNTO = 240e6;
const readBody = (req, max = LIM_BANCO) => new Promise((ok, no) => {
  const parts = []; let n = 0;
  req.on('data', (c) => { n += c.length; if (n > max) { no(new Error('grande demais')); req.destroy(); } else parts.push(c); });
  req.on('end', () => ok(Buffer.concat(parts)));
  req.on('error', no);
});
const safeName = (n) => String(n || 'arquivo').replace(/[\\/:*?"<>|\x00-\x1f]/g, '_').replace(/^\.+/, '_').slice(0, 120) || 'arquivo';

function serveFile(req, res, file, extraHeaders, opcional = false) {
  fs.stat(file, (err, st) => {
    if (opcional && err?.code === 'ENOENT') {
      res.writeHead(204, { ...extraHeaders, 'Cache-Control': 'no-store' });
      return res.end();
    }
    if (err || !st.isFile()) return send(res, 404, { erro: 'não achei' });
    const ext = path.extname(file).toLowerCase();
    const type = MIME[ext] || 'application/octet-stream';
    // no-cache + ETag: o navegador guarda e só pergunta se mudou (304); atualização do app continua aparecendo na hora
    const etag = 'W/"' + st.size.toString(36) + '-' + Math.floor(st.mtimeMs).toString(36) + '"';
    const h = Object.assign({ 'Content-Type': type, 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-cache', ETag: etag }, extraHeaders || {});
    if (req.headers['if-none-match'] === etag && !req.headers.range) { res.writeHead(304, { ETag: etag, 'Cache-Control': 'no-cache' }); return res.end(); }
    const range = /^bytes=(\d*)-(\d*)$/i.exec(req.headers.range || '');
    if (range) {
      const [, inicio, fim] = range;
      const sufixo = !inicio;
      const s = sufixo ? Math.max(0, st.size - Number(fim)) : Number(inicio);
      const e = sufixo || !fim ? st.size - 1 : Math.min(Number(fim), st.size - 1);
      if (s > e) { res.writeHead(416, { 'Content-Range': 'bytes */' + st.size }); return res.end(); }
      res.writeHead(206, Object.assign(h, { 'Content-Range': `bytes ${s}-${e}/${st.size}`, 'Content-Length': e - s + 1 }));
      return fs.createReadStream(file, { start: s, end: e }).on('error', () => res.destroy()).pipe(res);
    }
    if (st.size < 4e6 && comprimir(req, type, st.size)) {
      return fs.readFile(file, (e2, b) => {
        if (e2) return send(res, 500, { erro: 'não consegui ler' });
        const z = zlib.gzipSync(b, { level: 6 });
        res.writeHead(200, Object.assign(h, { 'Content-Encoding': 'gzip', Vary: 'Accept-Encoding', 'Content-Length': z.length }));
        res.end(z);
      });
    }
    res.writeHead(200, Object.assign(h, { 'Content-Length': st.size }));
    fs.createReadStream(file).on('error', () => res.destroy()).pipe(res);
  });
}

function inside(base, p) {
  const rel = path.relative(base, p);
  return rel && !rel.startsWith('..') && !path.isAbsolute(rel);
}

// ---------- Google Drive ----------
function findDrive() {
  const out = [];
  const tem = (p) => { try { if (fs.statSync(p).isDirectory() && !out.includes(p)) out.push(p); } catch (_) {} };
  const home = os.homedir();
  if (WIN) {
    for (let c = 65; c <= 90; c++) for (const n of ['Meu Drive', 'My Drive']) tem(`${String.fromCharCode(c)}:\\${n}`);
  }
  if (MAC) {
    // Google Drive para Mac: ~/Library/CloudStorage/GoogleDrive-<conta>/Meu Drive (ou o antigo /Volumes/GoogleDrive)
    const cs = path.join(home, 'Library', 'CloudStorage');
    try { for (const d of fs.readdirSync(cs)) if (/^GoogleDrive/i.test(d)) for (const n of ['Meu Drive', 'My Drive']) tem(path.join(cs, d, n)); } catch (_) {}
    for (const n of ['Meu Drive', 'My Drive']) tem(path.join('/Volumes', 'GoogleDrive', n));
  }
  for (const n of ['Google Drive', 'My Drive', 'Meu Drive', 'GoogleDrive', 'google-drive']) tem(path.join(home, n));
  return out;
}

// abre um arquivo/pasta no programa padrão do sistema (Windows, Mac ou Linux); "mostrar" seleciona na pasta
function abrirNoSistema(alvo, mostrar) {
  const solto = { detached: true, stdio: 'ignore' };
  const ch = WIN ? cp.spawn('explorer.exe', mostrar ? ['/select,' + alvo] : [alvo], solto)
    : MAC ? cp.spawn('open', mostrar ? ['-R', alvo] : [alvo], solto)
      : cp.spawn('xdg-open', [mostrar ? path.dirname(alvo) : alvo], solto);
  ch.on('error', () => {}); ch.unref();
}

const TYPE_DIR = { estudo: 'Estudo-PDF', prompt: 'Prompts', instrucao: 'Instrucoes', comando: 'Comandos', link: 'Links', nota: 'Notas' };
const STATUS = { ver: 'Para ver', and: 'Em andamento', ok: 'Concluído' };
const slug = (s) => String(s || 'sem-titulo').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 50) || 'item';

// saída em Markdown: só endereço inofensivo vira link; o resto sai escrito (nada se perde e nada fica clicável por engano)
const LINK_MD = /^(https?:\/\/|mailto:|tel:|obsidian:|notion:|www\.)[^\s<>()]/i;
const mdTxt = (t) => String(t == null ? '' : t).replace(/[\r\n]+/g, ' ');
const mdNome = (t) => mdTxt(t).trim().replace(/[[\]]/g, '\\$&');
const mdLink = (nome, url) => {
  const u = mdTxt(url).replace(/[\x00-\x1f\x7f]/g, '').trim(), n = mdNome(nome);
  if (!LINK_MD.test(u)) return (n && n !== mdNome(u) ? n + ': ' : '') + '`' + u.replace(/`/g, "'") + '`';
  const alvo = (/^www\./i.test(u) ? 'https://' + u : u).replace(/[\s<>()]/g, (c) => '%' + c.charCodeAt(0).toString(16).padStart(2, '0'));
  return '[' + (n || mdNome(u)) + '](' + alvo + ')';
};
const yaml = (v) => (/^[\w:.+-]+$/.test(String(v)) ? String(v) : JSON.stringify(String(v)));

function itemToMd(it, db) {
  const cat = db.categories.find((c) => c.id === it.cat);
  const L = [];
  L.push('---');
  L.push(`titulo: ${JSON.stringify(it.title)}`);
  L.push(`tipo: ${it.type}`);
  if (cat) L.push(`categoria: ${JSON.stringify(cat.name)}`);
  const st = ((db && db.itemStatus) || []).find((s) => s.id === it.status);
  L.push(`status: ${st ? st.name : STATUS[it.status] || it.status}`);
  if (it.tags.length) L.push(`etiquetas: [${it.tags.map((t) => JSON.stringify(t)).join(', ')}]`);
  if (it.date) L.push(`data: ${yaml(it.date)}`);
  if (it.fav) L.push('favorito: true');
  L.push(`criado: ${new Date(it.created).toISOString()}`);
  L.push(`id: ${it.id}`);
  L.push('---', '', `# ${it.title || 'Sem título'}`, '');
  if (it.desc) L.push(it.desc, '');
  if (it.content) L.push(it.type === 'link' || it.type === 'nota' ? it.content : '```\n' + it.content + '\n```', '');
  if (it.checklist.length) { L.push('## Checklist'); it.checklist.filter(Boolean).forEach((c) => L.push(`- [${c.done ? 'x' : ' '}] ${typeof c === 'object' ? c.t : c}`)); L.push(''); }
  if (it.links.length) { L.push('## Links'); it.links.filter(Boolean).forEach((l) => L.push('- ' + mdLink(l.label || l.url, l.url))); L.push(''); }
  if (it.attachments.length) { const nomes = EXP.nomesAnexos(it.attachments, safeName); L.push('## Anexos'); it.attachments.forEach((a, i) => L.push(`- [${a.name}](anexos/${idSeg(it.id)}/${encodeURIComponent(nomes[i])})`)); L.push(''); }
  return L.join('\n');
}

// O Drive é uma cópia, mas a pessoa pode ter mexido nela. O manifesto (data/drive-manifest.json) guarda a marca do que o app
// escreveu da última vez em cada arquivo: o hash do texto nos .md; tamanho e data nos anexos (ler anexo grande a cada cópia seria lento).
// Arquivo diferente dessa marca (editado por fora) ou que saiu da exportação nunca é sobrescrito nem apagado: vai para _substituidos/<data>/.
const marcaTxt = (s) => 'h:' + crypto.createHash('sha1').update(s).digest('hex');
const marcaArq = (st) => 'a:' + st.size + ':' + Math.round(st.mtimeMs);
const intacto = (m, st) => { const x = /^a:(\d+):(\d+)$/.exec(m || ''); return !!x && +x[1] === st.size && Math.abs(+x[2] - st.mtimeMs) < 2000; };
function hashArquivo(f) { // aos pedaços, para não carregar um anexo grande inteiro
  const h = crypto.createHash('sha1'), b = Buffer.alloc(1 << 20), fd = fs.openSync(f, 'r');
  try { let n; while ((n = fs.readSync(fd, b, 0, b.length, null)) > 0) h.update(b.subarray(0, n)); } finally { fs.closeSync(fd); }
  return h.digest('hex');
}
const hojeLocal = today;

function driveSync(db) {
  const cfg = db.settings.drive || {};
  if (!cfg.path) throw new Error('Escolha a pasta do Drive.');
  if (!fs.existsSync(cfg.path)) throw new Error('A pasta do Drive não existe: ' + cfg.path);
  const antigo = path.join(cfg.path, 'Mochila'), base = fs.existsSync(antigo) && !fs.existsSync(path.join(cfg.path, 'MyLoot')) ? antigo : path.join(cfg.path, 'MyLoot');
  fs.mkdirSync(base, { recursive: true });
  const rel = (f) => path.relative(base, f).split(path.sep).join('/');
  let velho = {};
  try { velho = JSON.parse(fs.readFileSync(MANIFEST, 'utf8')) || {}; } catch (_) {}
  const antes = {};
  if (velho.v === 2) { if (velho.base === base) Object.assign(antes, velho.arquivos); }
  else for (const f of Object.keys(velho)) if (inside(base, f)) antes[rel(f)] = ''; // manifesto antigo: sabia o que o app criou, mas não o conteúdo
  const depois = {}, dia = hojeLocal();
  let written = 0, movidos = 0, erros = 0;
  // tira o arquivo do caminho sem apagar. Se não conseguir, devolve false e ninguém escreve por cima dele.
  const guardar = (file) => {
    try {
      let dst = path.join(base, '_substituidos', dia, path.relative(base, file));
      fs.mkdirSync(path.dirname(dst), { recursive: true });
      if (fs.existsSync(dst)) { const e = path.extname(dst); dst = dst.slice(0, dst.length - e.length) + '-' + Date.now() + e; }
      EXP.mover(file, dst); movidos++;
      return true;
    } catch (_) { erros++; return false; }
  };
  for (const it of db.items) {
    const dir = path.join(base, TYPE_DIR[it.type] || 'Outros');
    fs.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, `${slug(it.title)}-${idSeg(it.id)}.md`);
    if (!inside(base, file)) continue;
    const md = itemToMd(it, db), r = rel(file), marca = marcaTxt(md);
    let atual = null, ilegivel = false;
    if (fs.existsSync(file)) { try { atual = fs.readFileSync(file, 'utf8'); } catch (_) { ilegivel = true; erros++; } }
    if (atual === md) depois[r] = marca;
    else if (!ilegivel && (atual === null || (antes[r] && marcaTxt(atual) === antes[r]) || guardar(file))) { fs.writeFileSync(file, md); written++; depois[r] = marca; }
    else depois[r] = antes[r] || ''; // não deu para ler ou para guardar a versão de fora: fica como está e tenta na próxima
    const nomes = EXP.nomesAnexos(it.attachments, safeName);
    for (const [i, a] of it.attachments.entries()) {
      const origem = SAIU.achar(path.basename(String(a.file || ''))), src = origem.arq;
      if (!src && !['fora', 'leitura'].includes(origem.motivo)) continue;
      const adir = path.join(dir, 'anexos', idSeg(it.id));
      const dst = path.join(adir, nomes[i]), ra = rel(dst); // dois anexos com o mesmo nome no mesmo item: o segundo sai como "nome (2)"
      if (!inside(base, dst)) continue;
      if (ra in depois) continue;
      if (!src) { erros++; if (antes[ra] != null) depois[ra] = antes[ra]; continue; } // a pasta antiga está fora do ar: a cópia que já existe fica onde está
      try {
        fs.mkdirSync(adir, { recursive: true });
        const s1 = fs.statSync(src);
        let s2 = null; try { s2 = fs.statSync(dst); } catch (_) {}
        if (s2) {
          const meu = intacto(antes[ra], s2);
          // já está igual: como o app deixou, e o anexo não mudou depois, ou com o mesmo conteúdo (o tamanho sozinho não prova)
          if (s2.size === s1.size && ((meu && s1.mtimeMs <= s2.mtimeMs && s1.ctimeMs <= s2.ctimeMs) || hashArquivo(src) === hashArquivo(dst))) { depois[ra] = marcaArq(s2); continue; }
          // conteúdo diferente: só escreve por cima do que está exatamente como o app deixou (a folga de 2 s esconderia uma edição feita logo depois)
          if (antes[ra] !== marcaArq(s2) && !guardar(dst)) { depois[ra] = antes[ra] || ''; continue; }
        }
        fs.copyFileSync(src, dst); written++;
        depois[ra] = marcaArq(fs.statSync(dst));
      } catch (_) { erros++; if (antes[ra] != null) depois[ra] = antes[ra]; }
    }
  }
  // o que o app tinha criado e saiu da exportação (item apagado, título ou tipo trocado) vai para _substituidos em vez de ser apagado
  for (const r of Object.keys(antes)) {
    if (r in depois || r.startsWith('_substituidos/')) continue;
    const f = path.join(base, r), nfc = r.normalize('NFC');
    if (nfc !== r && nfc in depois) { try { if (fs.statSync(f).ino === fs.statSync(path.join(base, nfc)).ino) continue; } catch (_) {} } // no Mac o nome antigo (acento decomposto) é este mesmo arquivo
    if (inside(base, f) && fs.existsSync(f) && !guardar(f)) depois[r] = antes[r];
  }
  const tmp = MANIFEST + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify({ v: 2, base, arquivos: depois }));
  fs.renameSync(tmp, MANIFEST);
  return { escritos: written, movidos, erros, itens: db.items.length, pasta: base };
}

// ---------- cópias automáticas (data/backups): listar e voltar para uma delas ----------
const RE_COPIA = /^(db-\d{4}-\d\d-\d\d|antes-de-(restaurar|sincronizar|juntar)-\d+)\.json$/; // as de sincronizar são de quem usava a sincronização (até a 2.29)
const copiasLidas = new Map(); // contar os registros pede abrir o arquivo: guarda o resultado enquanto ele não mudar
function listarCopias() {
  let anexos = new Set();
  try { anexos = new Set(fs.readdirSync(ANX)); } catch (_) {}
  const out = [];
  for (const f of fs.readdirSync(BAK)) {
    if (!RE_COPIA.test(f)) continue;
    try {
      const st = fs.statSync(path.join(BAK, f)), k = f + '|' + st.size + '|' + st.mtimeMs;
      let c = copiasLidas.get(k);
      if (!c) {
        const d = JSON.parse(fs.readFileSync(path.join(BAK, f), 'utf8'));
        const n = (x) => (Array.isArray(d[x]) ? d[x].length : 0), antes = /^antes-de-(?:restaurar|sincronizar|juntar)-(\d+)/.exec(f);
        c = { arquivo: f, tipo: antes ? (f.includes('sincronizar') ? 'nuvem' : f.includes('juntar') ? 'juntar' : 'antes') : 'diaria', quando: antes ? Number(antes[1]) : Math.round(st.mtimeMs), tamanho: st.size, itens: n('items'), tarefas: n('tasks'), clientes: n('clients'),
          arqs: (Array.isArray(d.items) ? d.items : []).flatMap((i) => (i.attachments || []).map((a) => path.basename(a.file || ''))) };
        copiasLidas.set(k, c);
      }
      out.push({ arquivo: c.arquivo, tipo: c.tipo, quando: c.quando, tamanho: c.tamanho, itens: c.itens, tarefas: c.tarefas, clientes: c.clientes, anexos: c.arqs.length, anexosFaltando: c.arqs.filter((a) => !anexos.has(a) && !SAIU.localizar(a).arq).length });
    } catch (_) { out.push({ arquivo: f, tipo: f.startsWith('db-') ? 'diaria' : 'antes', quando: 0, ruim: true }); }
  }
  return out.sort((a, b) => b.quando - a.quando);
}
// antes de qualquer restauração, o banco de agora vira uma cópia em data/backups (e aparece na lista de cópias automáticas)
function guardarAtual() { if (fs.existsSync(DB)) fs.copyFileSync(DB, path.join(BAK, 'antes-de-restaurar-' + Date.now() + '.json')); }
let restaurando = false;
// as três restaurações passam por aqui: guarda o banco de agora e só então troca
function trocarBanco(novo, antes) {
  guardarAtual();
  if (antes) antes();
  writeDB(novo);
}

// ---------- trazer do outro computador (juntar.js) ----------
// O arquivo enviado fica numa pasta de trabalho até a pessoa confirmar a prévia. Nada do banco nem dos anexos muda antes disso.
const JN = require('./juntar');
let TRAZER = null; // { id, tmp, arq, senha } — a senha do .myloot só existe aqui, na memória; no disco fica só o arquivo cifrado
const limparTrazer = () => { TRAZER = null; for (const f of fs.readdirSync(DATA)) if (/^tmp-trazer-\d+$/.test(f)) { try { fs.rmSync(path.join(DATA, f), { recursive: true, force: true }); } catch (_) {} } };
// recebe o arquivo: o .zip vai direto para o disco; o resto (.json, .myloot) passa pela memória, para a senha do .myloot nunca ser gravada
async function receberEnvio(req, arq) {
  const it = req[Symbol.asyncIterator](), L = []; let n = 0, fim = false;
  const mais = async () => { const r = await it.next(); if (r.done) { fim = true; return; } L.push(r.value); n += r.value.length; };
  while (n < 4 && !fim) await mais();
  const ini = Buffer.concat(L);
  if (n >= 4 && ini.readUInt32LE(0) === 0x04034b50) {
    await stream.promises.pipeline((async function* () { yield ini; for (;;) { const r = await it.next(); if (r.done) return; yield r.value; } })(), fs.createWriteStream(arq));
    return null;
  }
  while (!fim) { await mais(); if (n > LIM_BANCO) throw new Error('Esse arquivo é grande demais para um backup só dos registros.'); }
  let raw = null; try { raw = JSON.parse(Buffer.concat(L).toString('utf8').replace(/^\uFEFF/, '')); } catch (_) {}
  if (!raw || typeof raw !== 'object') throw new Error('Esse arquivo não parece um backup do MyLoot.');
  if (raw.formato === 'myloot-cripto') throw new Error('Esse arquivo tem senha. Escolha de novo e digite a senha.');
  const cripto = raw.cripto && typeof raw.cripto === 'object' ? raw.cripto : null;
  fs.writeFileSync(arq, cripto ? JSON.stringify(Object.fromEntries(['formato', 'v', 'salt', 'iv', 'tag', 'dados'].map((k) => [k, cripto[k]]))) : Buffer.concat(L));
  return cripto ? String(raw.senha == null ? '' : raw.senha) : null;
}
// de quem é cada nome de anexo aqui (a regra está em juntar.js): tudo o que cita um nome conta, também o que só volta se a pessoa pedir (cópias
// automáticas, versões das fichas, banco que se estragou), porque voltar para ele não pode abrir o arquivo de outra ficha.
const citacoesLidas = new Map();
function citacoesDoArquivo(f) {
  const st = fs.statSync(f), k = st.size + '|' + st.mtimeMs, ja = citacoesLidas.get(f);
  if (ja && ja.k === k) return ja.M;
  const txt = fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, ''); let M;
  try {
    const d = JSON.parse(txt);
    M = JN.citacoes(Array.isArray(d) ? { items: d.map((v) => v && v.dados && { id: path.basename(f, '.json').slice(5), ...v.dados }) } : d); // versões de uma ficha: item-<id>.json
  } catch (_) { // não abre como JSON: os nomes ainda dá para ler, só não de qual ficha são
    M = new Map([...txt.matchAll(/\\*"file\\*"\s*:\s*\\*"([^"\\]+)/g)].map((m) => [path.basename(m[1]), new Set()]));
  }
  citacoesLidas.set(f, { k, M });
  return M;
}
function nomesDaqui() {
  const porChave = new Map();
  const soma = (M) => { for (const [n, ids] of M) {
    const k = JN.chaveNome(n), P = porChave.get(k) || porChave.set(k, new Map()).get(k), I = P.get(n) || P.set(n, new Set()).get(n);
    for (const id of ids) I.add(id);
  } };
  soma(JN.citacoes(readDB().db));
  const lista = (dir, re) => { try { return fs.readdirSync(dir).filter((f) => re.test(f)).map((f) => path.join(dir, f)); } catch (_) { return []; } };
  for (const f of [...lista(BAK, RE_COPIA), ...lista(DATA, /^db\.corrompido-\d+\.json$/), ...lista(path.join(DATA, 'versoes'), /^item-.*\.json$/)]) try { soma(citacoesDoArquivo(f)); } catch (_) {}
  const comuns = (n, ids) => { const I = (porChave.get(JN.chaveNome(n)) || new Map()).get(n); return !!I && [...ids].some((id) => I.has(id)); };
  let velhas = false;
  return {
    tem: (n) => porChave.has(JN.chaveNome(n)) || (EXP.nomeSeguro(n) && SAIU.arquivoExiste(path.join(ANX, n))),
    cita: (n) => porChave.has(JN.chaveNome(n)),
    nada: (n) => SAIU.nada(n),
    mesma(n, ids) { // a mesma ficha cita o nome nos dois lados; as cópias antigas, guardadas à parte, só são lidas em caso de dúvida
      if (!comuns(n, ids) && !velhas) { velhas = true; for (const f of lista(path.join(BAK, '_antigos'), /\.json$/)) try { soma(citacoesDoArquivo(f)); } catch (_) {} }
      return comuns(n, ids);
    },
  };
}
// ---------- histórico das fichas (data/versoes): vai no backup e, na volta, se junta ao daqui (regra em juntar.js) ----------
const DIR_VERSOES = path.join(DATA, 'versoes');
const arquivosVersoes = () => { try { return fs.readdirSync(DIR_VERSOES).filter((f) => EXP.RE_VERSOES.test(f)).sort(); } catch (_) { return []; } };
const lerVersoes = (f) => { try { return EXP.versoesLidas(fs.readFileSync(path.join(DIR_VERSOES, f), 'utf8')); } catch (_) { return null; } };
const versoesParaBackup = () => arquivosVersoes().map((nome) => ({ nome, dados: fs.readFileSync(path.join(DIR_VERSOES, nome)) }));
// histórico que não abre não é trocado por um novo: o que havia fica guardado ao lado
function guardarRuim(f) { if (fs.existsSync(f) && !EXP.versoesLidas(fs.readFileSync(f, 'utf8'))) fs.copyFileSync(f, f + '.estragado-' + Date.now()); }
// o que entraria em cada arquivo; com gravar, entra. `copias`: fichas que entraram ao lado ("do outro computador"), que levam o histórico também
function gravarVersoes(vindas, copias, soContar) {
  const alvos = new Map(vindas); let n = 0;
  for (const c of copias || []) {
    const t = { items: 'item-', clients: 'client-' }[c.k], L = t && vindas.get(t + idSeg(c.de) + '.json');
    if (L) alvos.set(t + idSeg(c.id) + '.json', L.map((v) => ({ em: v.em, dados: { ...v.dados, id: c.id } })));
  }
  for (const [nome, veio] of alvos) {
    if (!EXP.RE_VERSOES.test(nome)) continue;
    const f = path.join(DIR_VERSOES, nome), j = JN.juntarVersoes(lerVersoes(nome) || [], veio);
    n += j.n;
    if (!j.n || soContar) continue;
    guardarRuim(f); fs.mkdirSync(DIR_VERSOES, { recursive: true }); gravarArquivo(f, JSON.stringify(j.L));
  }
  return n;
}
const citadosNasVersoes = () => { const S = new Set(); for (const f of arquivosVersoes()) if (f.startsWith('item-')) try { for (const n of citacoesDoArquivo(path.join(DIR_VERSOES, f)).keys()) S.add(n); } catch (_) {} return S; };
// tudo o que pode precisar de um arquivo de anexo: o banco e as versões das fichas
const citadosTudo = (db) => new Set([...JN.citados(db), ...citadosNasVersoes()]);

// ---------- impressão dos anexos (CRC e tamanho): diz se o arquivo citado por um backup sem os bytes é o mesmo daqui ----------
const impressoes = new Map();
async function impressaoDe(arq, ate) {
  const st = await fs.promises.stat(arq), k = [arq, st.size, st.mtimeMs, st.ctimeMs, st.ino].join('|'), ja = impressoes.get(k);
  if (ja) return ja;
  if (!st.isFile()) return '';
  const ler = EXP.crcArquivo(arq); ler.catch(() => {});
  const x = await (ate ? Promise.race([ler, new Promise((_, no) => setTimeout(() => no(new Error('tempo')), Math.max(1, ate - Date.now())).unref())]) : ler), v = x.crc.toString(16) + ':' + x.n, s2 = await fs.promises.stat(arq);
  if (s2.size !== st.size || s2.mtimeMs !== st.mtimeMs) return '';
  if (impressoes.size > 20000) impressoes.clear();
  impressoes.set(k, v);
  return v;
}
// o arquivo daqui é lido até o fim; o que só está na pasta antiga (a nuvem pode ter de baixar) tem um prazo, e sem ler não há prova
const PRAZO_NUVEM = 20000;
async function impressaoDoNome(n, ate) {
  const arq = SAIU.arquivo(n); if (!arq) return '';
  try { return await impressaoDe(arq, inside(ANX, arq) ? 0 : ate); } catch (_) { return ''; }
}
// os registros (.json e .myloot) com o histórico das fichas e a impressão dos anexos. Histórico enorme só vai no backup completo
const MAX_HISTORICO = 100e6;
async function registrosComExtras() {
  const ate = Date.now() + PRAZO_NUVEM, conteudo = new Map(), versoes = new Map(); let tam = 0;
  for (const n of citadosTudo(readDB().db)) { const v = await impressaoDoNome(n, ate); if (v) conteudo.set(n, v); else if (SAIU.nada(n)) conteudo.set(n, JN.NADA); }
  for (const f of arquivosVersoes()) { const L = lerVersoes(f); if (L && L.length) { versoes.set(f, L); tam += Buffer.byteLength(JSON.stringify(JSON.stringify(L))); } }
  const versoesFora = tam > MAX_HISTORICO; if (versoesFora) versoes.clear();
  return JN.comExtras(readDB().db, { conteudo, versoes, versoesFora });
}
// o backup completo leva os arquivos; dos que faltam, diz quais com certeza não existem aqui (os outros faltaram por não abrir)
const comFaltas = (db) => JN.comExtras(db, { conteudo: new Map([...citadosTudo(db)].filter((n) => SAIU.nada(n)).map((n) => [n, JN.NADA])), versoes: new Map() });
// dos nomes que vieram sem os bytes, quais têm aqui um arquivo com a mesma impressão, no mesmo nome (iguais) ou no nome em que se espera por ele (prontos)
async function provados(nomes, comBytes, conteudo, aqui) {
  const iguais = new Set(), prontos = new Set(), ate = Date.now() + PRAZO_NUVEM;
  for (const n of nomes) {
    const v = conteudo.get(n); if (comBytes.has(n) || !v || v === JN.NADA) continue;
    if (aqui.tem(n) && await impressaoDoNome(n, ate) === v) iguais.add(n);
    for (let i = 0; ; i++) { const t = JN.nomeEspera(n, v, i); if (!aqui.tem(t) || aqui.nada(t)) break; if (await impressaoDoNome(t, ate) === v) { prontos.add(t); break; } }
  }
  return { iguais, prontos };
}
// o banco que vai entrar no lugar deste: o que ele (ou o histórico que veio) cita sem trazer o arquivo só fica ligado ao arquivo daqui com prova
async function semArquivo(novo, comBytes, versoes, conteudo, lote) {
  const tudo = () => JN.comVersoes(novo, versoes), ja = await provados(JN.citados(tudo()), comBytes, conteudo, nomesDaqui());
  const aqui = nomesDaqui(); // de novo: ler os arquivos leva tempo, e nesse meio algo pode ter sido salvo
  const trocas = JN.separar(tudo(), comBytes, aqui, { ...ja, conteudo, lote });
  const novos = [...JN.citados(tudo())].filter((n) => !comBytes.has(n) && !aqui.tem(n) && !trocas.has(n));
  JN.trocarArquivos(novo, trocas); JN.trocarNasVersoes(versoes, trocas);
  const fica = JN.citados(novo), esperam = [...trocas.values()].filter((n) => fica.has(n) && !SAIU.arquivoExiste(path.join(ANX, n)));
  return { pendentes: esperam.length, aplicar: () => { SAIU.marcarDeOutro([...novos, ...trocas.values()]); SAIU.lembrarReais(trocas); } };
}
// nome para um arquivo que está nascendo agora: nunca um que já exista ou que algo cite
function nomeNovo(nome, db) {
  const usados = new Set([...JN.citados(db)].map(JN.chaveNome));
  for (;;) { const f = uid() + '-' + nome; if (!usados.has(JN.chaveNome(f)) && !fs.existsSync(path.join(ANX, f))) return f; }
}
// o banco e o histórico daqui (sem as cópias automáticas): quem cita cada anexo agora
const citamAqui = (db) => JN.comVersoes(db, arquivosVersoes().map((f) => [f, lerVersoes(f) || []]));
const quemE = (n) => { const arq = SAIU.arquivo(n); try { const s = arq && fs.statSync(arq); return s && s.isFile() ? [arq, s.size, s.mtimeMs, s.ctimeMs, s.ino].join('|') : ''; } catch (_) { return ''; } };
// na hora de gravar, o que foi confirmado continua como a pessoa viu?
function confirmadoVale(x, db) {
  if (!x.ctx.confirma.size) return true;
  const L = JN.citacoes(citamAqui(db));
  return [...x.ctx.confirma].every(([n, f]) => quemE(n) === f.quem && L.has(n) && [...f.ids].every((id) => L.get(n).has(id)));
}
// lê o que veio e compara os anexos com os daqui; não muda nada. Quem chama fecha (fechar).
// escolha: o que a pessoa viu na prévia e confirmou (regra 5 em juntar.js); sem ela, nada é confirmado
async function lerTrazido(arq, senha, escolha) {
  const fd = fs.openSync(arq, 'r'), b4 = Buffer.alloc(4); fs.readSync(fd, b4, 0, 4, 0); fs.closeSync(fd);
  let raw = null, c = null;
  if (b4.readUInt32LE(0) === 0x04034b50) { c = await EXP.abrirCompleto(arq); raw = c.db; }
  else {
    try { raw = JSON.parse(fs.readFileSync(arq, 'utf8').replace(/^\uFEFF/, '')); } catch (_) {}
    if (raw && raw.formato === 'myloot-cripto') { const t = EXP.decifrar(raw, senha); try { raw = JSON.parse(t); } catch (_) { raw = null; } }
  }
  const ex = JN.tirarExtras(raw), versoes = new Map([...ex.versoes, ...(c ? c.versoes : [])]), conteudo = new Map([...ex.conteudo, ...(c ? c.conteudo : [])]);
  const ap = JN.deAparelho(raw); // arquivo de um computador na pasta antiga da sincronização (MyLoot-sync/aparelhos): só leitura
  const lote = ap ? 'aparelho:' + ap.id : raw ? JN.loteDe(raw) : '';
  if (ap) raw = ap.db;
  if (!raw || !Array.isArray(raw.items)) throw new Error('Esse arquivo não parece um backup do MyLoot.');
  const fechar = () => { if (c) c.z.fechar(); };
  try {
    const cru = JN.preparar(raw), vindo = migrate(JSON.parse(JSON.stringify(cru))), crcV = new Map(), copiar = [];
    const corte = JN.cortou(cru, vindo); // o que veio tem de caber inteiro: se algo seria cortado ou dois códigos virariam um, recusa tudo
    if (corte) throw new Error('Não juntei para não perder nada: ' + corte + ' Nada foi mudado neste computador.');
    const anexos = { novos: 0, dois: 0, iguais: 0, ignorados: c ? c.ignorados : 0 }, local = readDB().db;
    const tudo = JN.comVersoes(vindo, versoes), aqui = nomesDaqui(), { L: casados, trocas } = await EXP.casarAnexos(c ? c.arquivos : [], ANX, aqui.tem, JN.citados(tudo));
    for (const x of casados) {
      if (!x.repete) crcV.set(x.orig, x.v);
      crcV.set(x.nome, x.v);
      if (x.estado === 'igual') anexos.iguais++; else copiar.push({ e: x.e, nome: x.nome, orig: x.orig, repete: x.repete });
    }
    const separados = JN.separar(tudo, crcV, aqui, { ...await provados(JN.citados(tudo), crcV, conteudo, aqui), conteudo, lote });
    for (const [n, novo] of separados) trocas.set(n, novo);
    // o conteúdo do que é citado aqui (ficha, Lixeira, rascunho, versão salva), em data/anexos ou só na pasta antiga. Só se lê o que pode ser igual a
    // algo que veio: do resto, o tamanho já diz que é outro
    const tams = new Set([...crcV.values(), ...conteudo.values()].filter((v) => v !== JN.NADA).map((v) => +v.split(':')[1])), ate = Date.now() + PRAZO_NUVEM, daqui = new Map();
    const esperam = new Set([...JN.citados(tudo)].filter((n) => !crcV.has(n) && !/:/.test(conteudo.get(n) || '')).map((n) => SAIU.real(n)));
    for (const f of JN.citados(local)) {
      const arq = SAIU.arquivo(f); if (!arq) continue;
      let v = ''; try { const t = fs.statSync(arq).size; v = tams.has(t) || esperam.has(SAIU.real(f)) ? await impressaoDoNome(f, ate) : 'tam:' + t; } catch (_) {}
      if (v) daqui.set(f, { v, perto: inside(ANX, arq) });
    }
    const crcL = (f, fora) => { const x = daqui.get(f); return x && (x.perto || fora) ? x.v : undefined; };
    const incertos = new Set([...separados].filter(([n]) => !conteudo.has(n)).map(([, t]) => t));
    // o que dá para confirmar, com a identidade do arquivo daqui: se ele mudar depois da prévia, a confirmação não vale para ele
    const confirma = new Map();
    for (const [n, ids] of JN.confirmaveis(tudo, citamAqui(local), (f) => separados.has(f) && !conteudo.has(f))) { const quem = quemE(n); if (quem) confirma.set(n, { ids, quem, espera: separados.get(n) }); }
    if (escolha) for (const [n, e] of escolha) { const f = confirma.get(n); if (!f || f.quem !== e.quem || [...e.ids].some((id) => !f.ids.has(id))) throw new Error('Um dos anexos que você confirmou mudou neste computador depois da prévia, então não juntei. Nada foi mudado. Escolha o arquivo de novo.'); }
    const refs = new Set([...JN.citados(vindo)].filter((f) => !crcV.has(f)).map((f) => trocas.get(f) || f)); // o ZIP já fornece os outros
    const com = (conf) => {
      const V = confirma.size ? new Map([...versoes].map(([n, L]) => [n, JSON.parse(JSON.stringify(L))])) : versoes; JN.trocarNasVersoes(V, trocas, conf);
      return { vindo, versoes: V, confirma, com, versoesFora: ex.versoesFora, separados, c, copiar, anexos: { ...anexos }, fechar, refs, aqui, aparelho: ap, etiqueta: c && c.etiqueta, ctx: { confirma: conf, agora: Date.now(), hoje: today(), crcL, crcV: (f) => crcV.get(f), trocas, prova: (f) => { const v = conteudo.get(f); return v === JN.NADA ? undefined : v; }, real: (n) => SAIU.real(n), incertos, semAnexos: !c, temAqui: (f) => SAIU.arquivoExiste(path.join(ANX, f)) } };
    };
    return com(escolha || new Map());
  } catch (e) { fechar(); throw e; }
}
// quais anexos entram: os citados no banco juntado e os que o backup trouxe soltos. Os que só registros iguais aos daqui citam já estão aqui,
// com outro nome (cada PC instala os materiais de pacote com nomes próprios)
function escolherAnexos(x, db) {
  const fica = JN.citados(JN.comVersoes(db, x.versoes)), la = JN.citados(x.vindo), L = x.copiar.filter((y) => fica.has(y.nome) || !la.has(y.orig) || y.repete);
  x.anexos.novos = L.filter((y) => y.nome === y.orig).length; x.anexos.dois = L.length - x.anexos.novos;
  return L;
}
// Considera só os anexos do backup que continuam referenciados.
function anexosQueFaltam(x, db) {
  const fica = JN.citados(db);
  const { pasta, pastas, ...pendencias } = SAIU.pendencias([...x.refs].filter((f) => fica.has(f)), x.aparelho);
  Object.assign(x.anexos, pendencias);
  x.pastas = pastas;
  return pasta;
}
// última conferência antes de gravar: tudo o que estava aqui continua, igual. Se não, para sem mudar nada
function nadaSumiu(antes, depois) {
  for (const k of Object.keys(antes)) {
    if (!Array.isArray(antes[k])) continue;
    const L = new Map(); for (const o of Array.isArray(depois[k]) ? depois[k] : []) { const t = JSON.stringify(o); L.set(t, (L.get(t) || 0) + 1); }
    for (const o of antes[k]) { const t = JSON.stringify(o), n = L.get(t); if (!n) throw new Error('A conferência final achou uma diferença em "' + k + '", então não juntei. Nada foi mudado.'); L.set(t, n - 1); }
  }
}
// junta e confere, do jeito que vai ser gravado (depois do migrate): o daqui continua, o que veio entrou inteiro e todo vínculo aponta para algo.
// A prévia passa pela mesma conferência: se não couber, a recusa aparece antes de confirmar.
function juntarConferido(x) {
  const atual = readDB().db, j = JN.juntar(atual, x.vindo, x.ctx), novo = migrate(JSON.parse(JSON.stringify(j.db)));
  nadaSumiu(migrate(JSON.parse(JSON.stringify(atual))), novo);
  nadaSumiu(j.db, novo);
  const solto = JN.vinculoPerdido(novo, atual, x.vindo);
  if (solto) throw new Error('Não juntei para não perder nada: ' + solto + ' ficaria sem o vínculo que tinha no outro computador. Nada foi mudado neste computador.');
  if (Buffer.byteLength(JSON.stringify(novo, null, 1)) > LIM_JUNTO) throw new Error('Não juntei: os registros dos dois computadores juntos passam de ' + EXP.MB(LIM_JUNTO) + ', e o MyLoot não conseguiria salvar. Nada foi mudado.');
  return { atual, j, novo };
}

// ---------- Claude (API da Anthropic) ----------
// A chave fica em data/segredos.json, fora do db.json: não entra no backup nem vai para o Drive.
const https = require('https');
const INT = require('./integracoes');
const video = require('./video')({
  chat: () => CHAT.interno, data: DATA, root: ROOT, integracoes: INT, readSecrets: () => readSecrets(), settings: () => readDB().db.settings,
  send, readBody, serveFile, ipPrivado: (ip) => ipPrivado(ip),
  livre: (pasta) => EXP.livre(pasta), abrir: abrirNoSistema,
});
const EXP = require('./exportar');
const REDE = require('./celular')(); // só o próprio computador (o acesso pelo celular saiu na 2.28)
const CNX = require('./conexoes')(DATA);
// chat da aba IA (pasta chat/): conversa com o Claude Code instalado; guarda tudo em data/chat, fora do db.json
const CHAT = require('./chat')({ videoEdicao: video.interno, storeDir: path.join(DATA, 'chat'), legacyDataDir: DATA_CONFIG, discovery: { pathCompleto: () => pathCompleto() }, logger: logErro, versao: UPD.local(ROOT).versao });
// fechar o chat sem engolir o resultado: { ok:false } = sobrou programa da IA aberto
const fecharChat = async () => {
  const porta = MOBILE.parar();
  require('./mobile/store').encerrar(); // já, antes de esperar as IAs: ao desligar o computador, o Windows dá poucos segundos
  await porta.catch((e) => logErro('celular: fechar: ' + e.message)); // a porta do celular fecha antes do chat
  return CHAT.close().catch((e) => { logErro('chat: fechar: ' + e.message); return { ok: false }; });
};
// acesso pelo celular (pasta mobile/): segunda porta, desligada por padrão, só com as rotas da lista dela
const MOBILE = require('./mobile')({ data: DATA, publico: PUB, chat: CHAT.interno, video: video.interno, portaLocal: PORT, logger: logErro });
// as listas que a antiga sincronização levava (só para dizer o que ainda não chegou)
const LISTAS_NUVEM = ['categories', 'items', 'tasks', 'clients', 'opps', 'fin', 'cartoes', 'habits', 'goals', 'tools', 'cliCols', 'pastas', 'itemStatus', 'taskPrios', 'finCats', 'finFormas', 'toolGroups', 'homeWidgets', 'itemTypes', 'taskLists', 'cliCampos', 'trash'];
const SAIU = require('./saida-nuvem')(DATA, { readDB, ANX, citados: citadosTudo, naVersao: (n) => (citadosNasVersoes().has(n) ? { item: 'versão antiga de uma ficha' } : null), nomeReal: JN.nomeReal, nomeSeguro: EXP.nomeSeguro, gravar: gravarArquivo, drives: findDrive, livre: EXP.livre, marcaInternet: (f) => marcaInternet(f), listas: LISTAS_NUVEM });
const SECRETS = path.join(DATA, 'segredos.json');
const AI_MODELS = ['claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5'];
const readSecrets = (paraGravar) => {
  try { return JSON.parse(fs.readFileSync(SECRETS, 'utf8')) || {}; }
  catch (e) { if (paraGravar && e.code !== 'ENOENT') throw new Error('O arquivo de chaves (data/segredos.json) está danificado; nada foi gravado para não perder as outras chaves.'); return {}; }
};
function writeSecrets(s) { gravarArquivo(SECRETS, JSON.stringify(s)); }

const AI_ACTIONS = {
  melhorar: 'Melhore o texto: mais claro, direto e bem escrito, mantendo o sentido, o idioma e o tamanho aproximado.',
  corrigir: 'Corrija ortografia, gramática e pontuação. Não mude o estilo nem o conteúdo.',
  resumir: 'Resuma o texto em poucos tópicos curtos, no mesmo idioma.',
  encurtar: 'Deixe o texto mais curto, cortando o que sobra e mantendo o essencial.',
  prompt: 'O texto é um prompt para uma IA. Reescreva-o para ficar mais claro e eficaz: diga o objetivo, o contexto, o formato da resposta e as restrições. Mantenha os marcadores entre colchetes.',
  checklist: 'Transforme o texto em uma lista de passos práticos, um por linha, sem numeração nem marcadores.',
  titulo: 'Sugira um título curto (até 8 palavras) para o texto. Responda só com o título.',
  livre: '',
};

function callClaude(key, model, system, user) {
  const body = { model, max_tokens: 16000, system, messages: [{ role: 'user', content: user }] };
  const headers = { 'Content-Type': 'application/json', 'x-api-key': key, 'anthropic-version': '2026-10-21' };
  if (model !== 'claude-haiku-5-5') { // se o modelo recusar, a API tenta sozinha num modelo reserva
    body.output_config = { effort: 'medium' };
    body.fallbacks = 'default';
    headers['anthropic-beta'] = 'server-side-fallback-2026-07-01';
  }
  const data = Buffer.from(JSON.stringify(body));
  headers['Content-Length'] = data.length;
  return new Promise((ok, no) => {
    const rq = https.request({ hostname: 'api.anthropic.com', path: '/v1/messages', method: 'POST', headers, timeout: 180000 }, (rs) => {
      const parts = [];
      rs.on('data', (c) => parts.push(c));
      rs.on('end', () => {
        let j = {};
        try { j = JSON.parse(Buffer.concat(parts).toString('utf8')); } catch (_) {}
        const st = rs.statusCode;
        if (st === 401) return no(new Error('A chave da API não foi aceita. Confira nas Configurações.'));
        if (st === 429) return no(new Error('Muitos pedidos ou sem crédito na conta. Tente de novo daqui a pouco.'));
        if (st === 529 || st >= 500) return no(new Error('O Claude está sobrecarregado agora. Tente de novo em instantes.'));
        if (st !== 200) return no(new Error((j.error && j.error.message) || 'Erro ' + st + ' na API.'));
        if (j.stop_reason === 'refusal') return no(new Error('O Claude não pôde atender a esse pedido.'));
        const text = (j.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('').trim();
        if (!text) return no(new Error('A resposta veio vazia.'));
        ok({ texto: text, modelo: j.model, cortado: j.stop_reason === 'max_tokens' });
      });
    });
    rq.on('timeout', () => rq.destroy(new Error('Demorou demais. Tente de novo.')));
    rq.on('error', (e) => no(new Error(e.code === 'ENOTFOUND' ? 'Sem internet.' : e.message)));
    rq.end(data);
  });
}

// ---------- IAs locais: Claude Code e Codex (usam a assinatura já logada no computador, sem chave da API) ----------
// O servidor herda o PATH de quando foi aberto: quem instala o Claude Code ou o Codex depois (ou abre o MyLoot por um atalho)
// pode ficar com um PATH velho. Por isso a busca junta o PATH atual, o PATH gravado no Windows (registro) e as pastas onde
// esses programas costumam ficar, e guarda o caminho completo do comando para usar na hora de chamar.
const IA_NOMES = { claude: 'claude', codex: 'codex', gemini: 'gemini' };
const IAS_LOCAIS = ['claude', 'codex', 'gemini'];
// o Antigravity (editor do Google) não responde pedidos por linha de comando; só detectamos para sugerir o Gemini CLI, que usa a mesma conta Google
function temAntigravity() {
  const H = os.homedir(), E = process.env;
  const L = WIN ? [E.LOCALAPPDATA && path.join(E.LOCALAPPDATA, 'Programs', 'antigravity', 'Antigravity.exe')] : MAC ? ['/Applications/Antigravity.app', path.join(H, 'Applications', 'Antigravity.app')] : [path.join(H, '.local', 'share', 'antigravity'), '/usr/share/antigravity', '/opt/antigravity'];
  return L.filter(Boolean).some((f) => { try { fs.statSync(f); return true; } catch (_) { return false; } });
}
const iaCache = {};
const iaRodando = {};
function pathRegistro() {
  if (!WIN) return '';
  const le = (k) => { try { const o = cp.execSync(`reg query "${k}" /v Path`, { encoding: 'utf8', windowsHide: true, timeout: 5000, stdio: ['ignore', 'pipe', 'ignore'] }); const m = o.match(/Path\s+REG_(?:EXPAND_)?SZ\s+(.*)/i); return m ? m[1].trim().replace(/%([^%]+)%/g, (_, v) => process.env[v] || '') : ''; } catch (_) { return ''; } };
  return [le('HKCU\Environment'), le('HKLM\SYSTEM\CurrentControlSet\Control\Session Manager\Environment')].filter(Boolean).join(';');
}
function pastasExtras() {
  const H = os.homedir(), E = process.env;
  if (WIN) return [E.APPDATA && path.join(E.APPDATA, 'npm'), path.join(H, '.local', 'bin'), E.LOCALAPPDATA && path.join(E.LOCALAPPDATA, 'Programs', 'claude'), E.LOCALAPPDATA && path.join(E.LOCALAPPDATA, 'pnpm'), path.join(H, 'scoop', 'shims'), E.ProgramFiles && path.join(E.ProgramFiles, 'nodejs')].filter(Boolean);
  return [path.join(H, '.local', 'bin'), path.join(H, '.npm-global', 'bin'), path.join(H, '.claude', 'local'), '/opt/homebrew/bin', '/usr/local/bin', path.join(H, '.bun', 'bin'), path.join(H, '.volta', 'bin')];
}
let pathIA = null;
function pathCompleto() {
  if (pathIA) return pathIA;
  const sep = WIN ? ';' : ':', vistos = new Set(), L = [];
  for (const d of [process.env.PATH || process.env.Path || '', pathRegistro(), pastasExtras().join(sep)].join(sep).split(sep)) {
    const k = d.trim(); if (k && !vistos.has(k.toLowerCase())) { vistos.add(k.toLowerCase()); L.push(k); }
  }
  return (pathIA = L.join(sep));
}
const envIA = () => Object.assign({}, process.env, { PATH: pathCompleto(), Path: pathCompleto() });
function acharComando(nome) {
  const exts = WIN ? ['.cmd', '.exe', '.bat', '.ps1', ''] : [''];
  for (const d of pathCompleto().split(WIN ? ';' : ':')) {
    for (const e of exts) {
      const f = path.join(d, nome + e);
      // atalho de app da Microsoft Store (pasta WindowsApps) não abre com stat; lstat basta para saber que existe
      try { if (fs.statSync(f).isFile() && (WIN ? e !== '' : true)) return f; } catch (_) { try { if (WIN && e === '.exe' && fs.lstatSync(f)) return f; } catch (__) {} }
    }
  }
  return dentroDeApp(nome);
}
// O app do ChatGPT/Codex para computador traz o Codex dentro dele (Windows: pacote da Store "OpenAI.Codex", em
// app\resources\codex.exe; Mac: dentro do .app), já logado na conta do ChatGPT. Ele não entra no PATH, então procuramos lá.
let appsCodex = null;
function dentroDeApp(nome) {
  if (nome !== 'codex') return null;
  const L = [];
  if (WIN) {
    if (appsCodex === null) {
      try {
        appsCodex = cp.execSync('powershell -NoProfile -NonInteractive -Command "Get-AppxPackage -Name OpenAI.* | ForEach-Object { $_.InstallLocation }"', { encoding: 'utf8', windowsHide: true, timeout: 15000, stdio: ['ignore', 'pipe', 'ignore'] })
          .split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
      } catch (_) { appsCodex = []; }
    }
    for (const d of appsCodex) L.push(path.join(d, 'app', 'resources', 'codex.exe'));
  } else if (MAC) {
    for (const a of ['/Applications', path.join(os.homedir(), 'Applications')]) for (const n of ['ChatGPT.app', 'Codex.app']) L.push(path.join(a, n, 'Contents', 'Resources', 'codex'));
  }
  for (const f of L) { try { if (fs.statSync(f).isFile()) return f; } catch (_) {} }
  return null;
}
const aspas = (f) => (/\s/.test(f) ? '"' + f + '"' : f);
// sem travar o servidor: a checagem roda em paralelo e o app continua respondendo enquanto isso
function iaInfo(nome, force) {
  if (iaCache[nome] && !force) return Promise.resolve(iaCache[nome]);
  if (iaRodando[nome]) return iaRodando[nome];
  if (force) { pathIA = null; appsCodex = null; }          // "Procurar de novo" relê o PATH do Windows e os apps instalados depois de abrir o MyLoot
  iaRodando[nome] = new Promise((ok) => {
    const cmd = acharComando(IA_NOMES[nome]);
    if (!cmd) { iaCache[nome] = { ok: false, motivo: 'ausente' }; delete iaRodando[nome]; return ok(iaCache[nome]); }
    cp.exec(aspas(cmd) + ' --version', { encoding: 'utf8', timeout: 20000, windowsHide: true, env: envIA() }, (err, out) => {
      out = String(out || '');
      iaCache[nome] = err || !out.trim() ? { ok: false, motivo: 'falhou', caminho: cmd } : { ok: true, versao: (out.match(/\d+\.\d+[\d.]*/) || [''])[0], cmd };
      delete iaRodando[nome];
      ok(iaCache[nome]);
    });
  });
  return iaRodando[nome];
}
const cmdIA = (nome) => aspas((iaCache[nome] && iaCache[nome].cmd) || acharComando(IA_NOMES[nome]) || IA_NOMES[nome]);
const pastaIA = (n) => { const d = path.join(os.tmpdir(), 'myloot-' + n); fs.mkdirSync(d, { recursive: true }); return d; };
// shell: true no Windows: ch.kill() mataria só o cmd.exe e a IA ficaria rodando
function matar(ch) { try { if (WIN && ch.pid) cp.spawn('taskkill', ['/PID', String(ch.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' }).on('error', () => {}); else ch.kill(); } catch (_) {} }
function entrada(ch, txt) { ch.stdin.on('error', () => {}); ch.stdin.end(txt); } // a IA pode sair antes de ler tudo
function callCodex(system, user) {
  return new Promise((ok, no) => {
    // pasta vazia, só leitura, sem histórico: o Codex só escreve a resposta
    // uma pasta por pedido: dois pedidos ao mesmo tempo não trocam as respostas
    const dir = fs.mkdtempSync(path.join(pastaIA('codex'), 'p-')), saida = path.join(dir, 'resposta.txt');
    try { fs.writeFileSync(saida, ''); } catch (_) {}
    const args = ['exec', '--skip-git-repo-check', '--sandbox', 'read-only', '--ephemeral', '--color', 'never', '-C', '"' + dir + '"', '-o', '"' + saida + '"', '-'];
    const ch = cp.spawn(cmdIA('codex'), args, { cwd: dir, shell: true, windowsHide: true, env: envIA() });
    const err = [];
    const t = setTimeout(() => { matar(ch); no(new Error('O Codex demorou demais. Tente de novo.')); }, 240000);
    ch.stdout.on('data', (c) => err.push(c));
    ch.stderr.on('data', (c) => err.push(c));
    ch.on('error', () => { clearTimeout(t); no(new Error('Não achei o Codex neste computador.')); });
    ch.on('close', (code) => {
      clearTimeout(t);
      let txt = ''; try { txt = fs.readFileSync(saida, 'utf8').trim(); } catch (_) {}
      if (code === 0 && txt) return ok({ texto: txt, modelo: 'codex', via: 'codex' });
      const msg = Buffer.concat(err).toString('utf8').trim();
      if (/log ?in|auth|unauthorized/i.test(msg)) return no(new Error('O Codex não está logado. Abra um terminal, rode "codex" e faça o login.'));
      no(new Error('O Codex respondeu com erro: ' + (msg.split(/\r?\n/).slice(-3).join(' ') || 'código ' + code).slice(0, 300)));
    });
    entrada(ch, system + '\n\n' + user);
  });
}
function callClaudeCode(model, system, user) {
  return new Promise((ok, no) => {
    // pasta vazia como diretório de trabalho: o Claude Code não enxerga nenhum projeto
    const dir = pastaIA('claude');
    const args = ['-p', '--output-format', 'json', '--model', model, '--system-prompt', JSON.stringify(system), '--tools', '""', '--no-session-persistence', '--strict-mcp-config'];
    const ch = cp.spawn(cmdIA('claude'), args, { cwd: dir, shell: true, windowsHide: true, env: envIA() });
    const out = [], err = [];
    const t = setTimeout(() => { matar(ch); no(new Error('O Claude Code demorou demais. Tente de novo.')); }, 240000);
    ch.stdout.on('data', (c) => out.push(c));
    ch.stderr.on('data', (c) => err.push(c));
    ch.on('error', () => { clearTimeout(t); no(new Error('Não achei o Claude Code neste computador.')); });
    ch.on('close', (code) => {
      clearTimeout(t);
      const txt = Buffer.concat(out).toString('utf8').trim();
      let j = null; try { j = JSON.parse(txt.slice(txt.indexOf('{'))); } catch (_) {}
      if (j && !j.is_error && j.result) return ok({ texto: String(j.result).trim(), modelo: model, via: 'claude' });
      const msg = (j && j.result) || Buffer.concat(err).toString('utf8').trim() || txt;
      if (/log ?in|auth|login/i.test(msg)) return no(new Error('O Claude Code não está logado. Abra um terminal, rode "claude" e faça o login.'));
      no(new Error('O Claude Code respondeu com erro: ' + (msg || 'código ' + code).slice(0, 300)));
    });
    entrada(ch, user);
  });
}
// Gemini CLI: entra com a conta Google (a mesma do Antigravity), com uso gratuito
function callGeminiCli(system, user) {
  return new Promise((ok, no) => {
    const dir = pastaIA('gemini');
    // o texto vai pela entrada padrão; o -p só fecha o pedido e liga o modo sem conversa
    const args = ['--output-format', 'json', '-p', '"Responda seguindo as instruções acima."'];
    const ch = cp.spawn(cmdIA('gemini'), args, { cwd: dir, shell: true, windowsHide: true, env: envIA() });
    const out = [], err = [];
    const t = setTimeout(() => { matar(ch); no(new Error('O Gemini demorou demais. Tente de novo.')); }, 240000);
    ch.stdout.on('data', (c) => out.push(c));
    ch.stderr.on('data', (c) => err.push(c));
    ch.on('error', () => { clearTimeout(t); no(new Error('Não achei o Gemini CLI neste computador.')); });
    ch.on('close', (code) => {
      clearTimeout(t);
      const txt = Buffer.concat(out).toString('utf8').trim();
      let j = null; try { j = JSON.parse(txt.slice(txt.indexOf('{'))); } catch (_) {}
      const resp = j ? j.response : (code === 0 ? txt : '');
      if (resp && String(resp).trim() && !(j && j.error)) return ok({ texto: String(resp).trim(), modelo: 'gemini', via: 'gemini' });
      const msg = (j && j.error && (j.error.message || JSON.stringify(j.error))) || Buffer.concat(err).toString('utf8').trim() || txt;
      if (/log ?in|auth|credential|GEMINI_API_KEY/i.test(msg)) return no(new Error('O Gemini CLI não está logado. Abra um terminal, rode "gemini" e entre com a sua conta Google.'));
      no(new Error('O Gemini respondeu com erro: ' + (msg.split(/\r?\n/).slice(-3).join(' ') || 'código ' + code).slice(0, 300)));
    });
    entrada(ch, system + '\n\n' + user);
  });
}

// ---------- chaves de API de outras IAs (Gemini e ChatGPT): pela internet, cada uma com a sua chave ----------
function postJSON(hostname, pth, headers, body, nome) {
  const data = Buffer.from(JSON.stringify(body));
  return new Promise((ok, no) => {
    const rq = https.request({ hostname, path: pth, method: 'POST', headers: Object.assign({ 'Content-Type': 'application/json', 'Content-Length': data.length }, headers), timeout: 180000 }, (rs) => {
      const parts = [];
      rs.on('data', (c) => parts.push(c));
      rs.on('end', () => {
        let j = {}; try { j = JSON.parse(Buffer.concat(parts).toString('utf8')); } catch (_) {}
        const st = rs.statusCode, em = (j.error && j.error.message) || '';
        if (st === 400 && /api key/i.test(em) || st === 401 || st === 403) return no(new Error(`A chave do ${nome} não foi aceita. Confira nas Configurações.`));
        if (st === 429) return no(new Error(`Muitos pedidos ou sem crédito na conta do ${nome}. Tente de novo daqui a pouco.`));
        if (st >= 500) return no(new Error(`O ${nome} está sobrecarregado agora. Tente de novo em instantes.`));
        if (st !== 200) return no(new Error(em || 'Erro ' + st + ' na API do ' + nome + '.'));
        ok(j);
      });
    });
    rq.on('timeout', () => rq.destroy(new Error('Demorou demais. Tente de novo.')));
    rq.on('error', (e) => no(new Error(e.code === 'ENOTFOUND' ? 'Sem internet.' : e.message)));
    rq.end(data);
  });
}
async function callGeminiApi(key, system, user) {
  const j = await postJSON('generativelanguage.googleapis.com', '/v1beta/models/gemini-flash-latest:generateContent', { 'x-goog-api-key': key },
    { systemInstruction: { parts: [{ text: system }] }, contents: [{ role: 'user', parts: [{ text: user }] }] }, 'Gemini');
  const c = (j.candidates || [])[0] || {};
  const text = ((c.content && c.content.parts) || []).map((p) => p.text || '').join('').trim();
  if (!text) throw new Error(c.finishReason === 'SAFETY' ? 'O Gemini não pôde atender a esse pedido.' : 'A resposta veio vazia.');
  return { texto: text, modelo: j.modelVersion || 'gemini', cortado: c.finishReason === 'MAX_TOKENS', via: 'api-gemini' };
}
async function callOpenAiApi(key, system, user) {
  const j = await postJSON('api.openai.com', '/v1/chat/completions', { Authorization: 'Bearer ' + key },
    { model: 'gpt-5-mini', messages: [{ role: 'system', content: system }, { role: 'user', content: user }] }, 'ChatGPT');
  const c = (j.choices || [])[0] || {};
  const text = String((c.message && c.message.content) || '').trim();
  if (!text) throw new Error('A resposta veio vazia.');
  return { texto: text, modelo: j.model || 'gpt', cortado: c.finish_reason === 'length', via: 'api-openai' };
}

// ---------- voz com a chave da OpenAI da pessoa (opcional, desligada por padrão): ouvir (wav → texto) e falar (texto → mp3) ----------
function openaiVoz(key, pth, tipo, data, ms) {
  return new Promise((ok, no) => {
    const rq = https.request({ hostname: 'api.openai.com', path: pth, method: 'POST', headers: { Authorization: 'Bearer ' + key, 'Content-Type': tipo, 'Content-Length': data.length }, timeout: ms || 30000 }, (rs) => {
      const parts = []; rs.on('data', (c) => parts.push(c));
      rs.on('end', () => {
        const b = Buffer.concat(parts), st = rs.statusCode;
        if (st === 200) return ok(b);
        let em = ''; try { em = JSON.parse(b.toString('utf8')).error.message; } catch (_) {}
        no(new Error(st === 401 || st === 403 ? 'A chave da OpenAI não foi aceita. Confira nas Configurações.' : st === 429 ? 'Sem crédito ou muitos pedidos na sua conta da OpenAI.' : st >= 500 ? 'A OpenAI está sobrecarregada agora.' : em || 'Erro ' + st + ' na OpenAI.'));
      });
    });
    rq.on('timeout', () => rq.destroy(new Error('A OpenAI demorou demais.')));
    rq.on('error', (e) => no(new Error(e.code === 'ENOTFOUND' ? 'Sem internet.' : e.message)));
    rq.end(data);
  });
}
async function openaiOuvir(key, wav) {
  const lim = '----myloot' + crypto.randomBytes(12).toString('hex');
  const campo = (n, v) => `--${lim}\r\nContent-Disposition: form-data; name="${n}"\r\n\r\n${v}\r\n`;
  const corpo = Buffer.concat([Buffer.from(campo('model', 'gpt-4o-mini-transcribe') + campo('language', 'pt') + campo('response_format', 'json') + `--${lim}\r\nContent-Disposition: form-data; name="file"; filename="fala.wav"\r\nContent-Type: audio/wav\r\n\r\n`), wav, Buffer.from(`\r\n--${lim}--\r\n`)]);
  return String(JSON.parse((await openaiVoz(key, '/v1/audio/transcriptions', 'multipart/form-data; boundary=' + lim, corpo)).toString('utf8')).text || '').trim();
}
const openaiFalar = (key, texto) => openaiVoz(key, '/v1/audio/speech', 'application/json', Buffer.from(JSON.stringify({ model: 'gpt-4o-mini-tts', voice: 'coral', input: texto, instructions: 'Fale em português do Brasil, natural e amigável.', response_format: 'mp3' })));

// ---------- título de um link (a captura rápida guardava só o domínio) ----------
// Só endereços públicos (nada de 127.0.0.1, rede de casa ou roteador), lê no máximo 96 KB e desiste em 5 s.
const dns = require('dns');
// IPv4 escrito dentro de IPv6 (::ffff:7f00:1, ::7f00:1) vira o formato com pontos antes de conferir
const ipNormal = (ip) => { ip = String(ip).replace(/^\[|\]$/g, '').toLowerCase(); const m = /^(?:0{0,4}:){0,5}(?:ffff:)?([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(ip); if (m && ip.includes('::')) { const a = parseInt(m[1], 16), b = parseInt(m[2], 16); return [a >> 8, a & 255, b >> 8, b & 255].join('.'); } return ip.replace(/^(?:0{0,4}:){0,5}(?:ffff:)?(?=\d+\.\d+\.\d+\.\d+$)/, '').replace(/^::(?=\d+\.)/, ''); };
const ipPrivado = (ip) => { ip = ipNormal(ip); return /^(127\.|10\.|192\.168\.|169\.254\.|0\.|172\.(1[6-9]|2\d|3[01])\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.|2(2[4-9]|[3-5]\d)\.)/.test(ip) || /^(::1?$|f[cd]|fe[89ab])/i.test(ip); };
// a conexão usa exatamente o endereço que passou na checagem (sem uma segunda consulta ao DNS que poderia apontar para a rede de casa)
const lookupPublico = (host, opts, cb) => dns.lookup(host, { all: true }, (e, ends) => {
  if (e) return cb(e);
  if (!ends.length || ends.some((x) => ipPrivado(x.address))) return cb(Object.assign(new Error('endereço interno'), { code: 'EPRIVADO' }));
  return opts && opts.all ? cb(null, ends) : cb(null, ends[0].address, ends[0].family);
});
const entidades = (t) => t.replace(/&(#x?[0-9a-f]+|amp|lt|gt|quot|apos|nbsp);/gi, (m, c) => {
  const k = c.toLowerCase(); if (k === 'amp') return '&'; if (k === 'lt') return '<'; if (k === 'gt') return '>'; if (k === 'quot') return '"'; if (k === 'apos') return "'"; if (k === 'nbsp') return ' ';
  const n = k[1] === 'x' ? parseInt(k.slice(2), 16) : parseInt(k.slice(1), 10); return n > 0 && n < 0x110000 ? String.fromCodePoint(n) : m;
});
function tituloDe(url, voltas = 0) {
  return new Promise((ok) => {
    let u; try { u = new URL(url); } catch (_) { return ok(''); }
    if (!/^https?:$/.test(u.protocol) || voltas > 4) return ok('');
    if (require('net').isIP(u.hostname.replace(/^\[|\]$/g, '')) && ipPrivado(u.hostname)) return ok(''); // endereço numérico: confere aqui (não passa pelo DNS)
    {
      const mod = u.protocol === 'https:' ? https : http;
      const rq = mod.get(u, { lookup: lookupPublico, headers: { 'User-Agent': 'Mozilla/5.0 (MyLoot; título do link)', Accept: 'text/html', 'Accept-Language': 'pt-BR,pt;q=0.9,en;q=0.5' }, timeout: 5000 }, (rs) => {
        if ([301, 302, 303, 307, 308].includes(rs.statusCode) && rs.headers.location) { rs.resume(); return ok(tituloDe(new URL(rs.headers.location, u).href, voltas + 1)); }
        if (rs.statusCode !== 200 || !/html/i.test(rs.headers['content-type'] || '')) { rs.resume(); return ok(''); }
        const parts = []; let n = 0;
        const fim = () => {
          const h = Buffer.concat(parts).toString('utf8');
          const og = /<meta[^>]+property=["']og:title["'][^>]*content=["']([^"']+)["']/i.exec(h) || /<meta[^>]+content=["']([^"']+)["'][^>]*property=["']og:title["']/i.exec(h);
          const ti = /<title[^>]*>([\s\S]{1,400}?)<\/title>/i.exec(h);
          ok(entidades(((og && og[1]) || (ti && ti[1]) || '').replace(/\s+/g, ' ').trim()).slice(0, 200));
        };
        rs.on('data', (c) => { parts.push(c); n += c.length; if (n > 96 * 1024) { rs.destroy(); fim(); } });
        rs.on('end', fim); rs.on('error', () => ok(''));
      });
      rq.on('timeout', () => rq.destroy()); rq.on('error', () => ok(''));
    }
  });
}

// ---------- foco (o relógio mora no servidor: continua contando com a aba fechada) ----------
const FOCO = path.join(DATA, 'foco.json');
let foco = { end: 0, min: 25, pendentes: 0 };
let focoT = null;
try { foco = Object.assign(foco, JSON.parse(fs.readFileSync(FOCO, 'utf8'))); } catch (_) {}
function saveFoco(novo) {
  gravarArquivo(FOCO, JSON.stringify(novo));
  foco = novo;
}
const estadoFoco = () => ({ id: foco.end ? foco.id || String(foco.end) : '', end: foco.end, min: foco.min, pendentes: foco.pendentes || 0, agora: Date.now() });

// aviso na área de trabalho: Windows (toast ou balão), Mac (Central de Notificações) ou Linux (notify-send)
function notify(title, text) {
  if (process.env.MYLOOT_SEM_AVISO || process.env.MOCHILA_SEM_AVISO) return;
  if (MAC) {
    const a = (s) => String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"');
    try { cp.spawn('osascript', ['-e', `display notification "${a(text)}" with title "${a(title)}" sound name "Glass"`], { detached: true, stdio: 'ignore' }).unref(); } catch (_) {}
    return;
  }
  if (!WIN) {
    try { const ch = cp.spawn('notify-send', ['-i', path.join(PUB, 'icon.png'), String(title), String(text)], { detached: true, stdio: 'ignore' }); ch.on('error', () => {}); ch.unref(); } catch (_) {}
    return;
  }
  // o título e o texto vão por variável de ambiente: nada do que a pessoa escreveu entra no código do PowerShell
  const ps = `
$t=$env:MYLOOT_AVISO_T; $m=$env:MYLOOT_AVISO_M
try {
  [Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType=WindowsRuntime] | Out-Null
  [Windows.Data.Xml.Dom.XmlDocument, Windows.Data.Xml.Dom.XmlDocument, ContentType=WindowsRuntime] | Out-Null
  $x = New-Object Windows.Data.Xml.Dom.XmlDocument
  $x.LoadXml("<toast><visual><binding template='ToastGeneric'><text>$([Security.SecurityElement]::Escape($t))</text><text>$([Security.SecurityElement]::Escape($m))</text></binding></visual><audio src='ms-winsoundevent:Notification.Reminder'/></toast>")
  $n = [Windows.UI.Notifications.ToastNotification]::new($x)
  [Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier('{1AC14E77-02E7-4E5D-B744-2EB1AE5198B7}\\WindowsPowerShell\\v1.0\\powershell.exe').Show($n)
} catch {
  Add-Type -AssemblyName System.Windows.Forms; Add-Type -AssemblyName System.Drawing
  $i = New-Object System.Windows.Forms.NotifyIcon
  try { $i.Icon = New-Object System.Drawing.Icon($env:MYLOOT_AVISO_ICO) } catch { $i.Icon = [System.Drawing.SystemIcons]::Information }
  $i.Visible = $true; $i.ShowBalloonTip(8000, $t, $m, 'Info'); Start-Sleep 9; $i.Dispose()
}`;
  try {
    const b64 = Buffer.from(ps, 'utf16le').toString('base64');
    const env = Object.assign({}, process.env, { MYLOOT_AVISO_T: String(title), MYLOOT_AVISO_M: String(text), MYLOOT_AVISO_ICO: path.join(ROOT, 'MyLoot.ico') });
    // sem detached: com ele o PowerShell saía sem mostrar nada
    const ch = cp.spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-EncodedCommand', b64], { stdio: 'ignore', windowsHide: true, env });
    ch.on('error', () => {}); ch.unref();
  } catch (_) {}
}

function creditarFoco() {
  const n = foco.pendentes || 0;
  if (!n) return 0;
  if (!foco.lote) saveFoco({ ...foco, lote: uid() });
  const { db } = readDB();
  const g = db.game, recibo = g.reciboFoco;
  const saldo = n - (recibo?.lote === foco.lote ? recibo.n : 0);
  if (saldo > 0) {
    g.log = g.log || {}; g.counters = g.counters || {};
    const hoje = today(), dia = g.log[hoje] || (g.log[hoje] = { xp: 0, by: {} });
    dia.n = dia.n || {}; dia.by = dia.by || {};
    dia.n.focus = (dia.n.focus || 0) + saldo;
    g.counters.focus = (g.counters.focus || 0) + saldo;
    if (db.settings.gamify) {
      const usado = dia.by.focus || 0;
      const xp = Math.max(0, Math.min(20 * saldo, 80 - usado));
      if (xp) {
        if (dia.xp < db.settings.dailyGoal && dia.xp + xp >= db.settings.dailyGoal) g.goalDays++;
        dia.by.focus = usado + xp;
        dia.xp += xp; g.xp += xp;
        if (g.streak.last !== hoje) {
          const ontem = new Date(); ontem.setDate(ontem.getDate() - 1);
          const k = ontem.toLocaleDateString('sv-SE');
          g.streak.count = g.streak.last === k ? g.streak.count + 1 : 1;
          g.streak.last = hoje;
        }
      }
    }
    // Grava o XP e o recibo juntos. Se cair antes de limpar a fila, a repetição não credita de novo.
    g.reciboFoco = { lote: foco.lote, n };
    writeDB(db);
  }
  saveFoco({ ...foco, pendentes: 0, lote: '' });
  return Math.max(0, saldo);
}
function armFoco() {
  clearTimeout(focoT);
  if (!foco.end) return;
  const left = foco.end - Date.now();
  const done = (avisar) => {
    try { saveFoco({ ...foco, end: 0, pendentes: (foco.pendentes || 0) + 1 }); }
    catch (e) { logErro('Não foi possível guardar o fim do foco: ' + e.message); focoT = setTimeout(() => done(avisar), 3000); return; }
    if (avisar) notify('⏱ Foco concluído!', `Você ficou ${foco.min} minutos focado. Abra o MyLoot para pegar seu XP.`);
  };
  if (left <= 0) return done(false); // terminou enquanto o servidor estava desligado
  focoT = setTimeout(() => done(true), left);
}
armFoco();

// ---------- lembretes: tarefa de hoje com horário avisa na área de trabalho (mesmo com a aba fechada) ----------
const AVISOS = path.join(DATA, 'avisos.json');
let avisados = [];
try { avisados = JSON.parse(fs.readFileSync(AVISOS, 'utf8')); } catch (_) {}
const diaDe = (v) => { const m = /^(\d{4}-\d\d-\d\d)(?=$|[T ])/.exec(String(v == null ? '' : v).trim()); return m ? m[1] : ''; };
const horaDe = (v) => { const m = /^(\d{1,2}):(\d\d)(?::\d\d(?:\.\d+)?)?$/.exec(String(v == null ? '' : v).trim()); return m && +m[1] < 24 && +m[2] < 60 ? m[1].padStart(2, '0') + ':' + m[2] : ''; };
function lembretes() {
  let db; try { db = JSON.parse(fs.readFileSync(DB, 'utf8')); } catch (_) { return; }
  const agora = new Date(), pad = (n) => String(n).padStart(2, '0');
  const hoje = `${agora.getFullYear()}-${pad(agora.getMonth() + 1)}-${pad(agora.getDate())}`;
  const min = agora.getHours() * 60 + agora.getMinutes();
  let mudou = false;
  for (const t of db.tasks || []) {
    const hm = horaDe(t.hora);
    if (t.done || diaDe(t.date) !== hoje || !hm) continue;
    const [h, m] = hm.split(':').map(Number), k = `${t.id}|${hoje}|${hm}`;
    if (min < h * 60 + m || min > h * 60 + m + 180 || avisados.includes(k)) continue;
    notify('⏰ ' + t.text, `Lembrete do MyLoot · hoje às ${hm}`);
    avisados.push(k); mudou = true;
  }
  // hábitos da Rotina com lembrete: avisa no horário se o hábito do dia ainda não foi marcado
  const ds = agora.getDay(), valeH = VS.valem(db.habits);
  for (const h of db.habits || []) {
    const hm = horaDe(h.hora);
    if (!valeH.has(h.id)) continue; // outra versão do mesmo hábito: um aviso só
    if (h.pausa || !hm || (h.criado && hoje < (diaDe(h.criado) || h.criado))) continue;
    if (h.freq === 'semana' && !(h.dias || []).includes(ds)) continue;
    if ((Number((h.log || {})[hoje]) || 0) >= Math.max(1, Number(h.alvo) || 1)) continue;
    const [hh, mm] = hm.split(':').map(Number), k = `hab|${h.id}|${hoje}|${hm}`;
    if (min < hh * 60 + mm || min > hh * 60 + mm + 180 || avisados.includes(k)) continue;
    notify(`${h.em || '🎯'} ${h.nome}`, `Hábito da sua Rotina · hoje às ${hm}`);
    avisados.push(k); mudou = true;
  }
  // contas a pagar e a receber que vencem hoje: um aviso só, a partir das 9h
  if (agora.getHours() >= 9) {
    const valem = VS.valem(db.fin), hojeFin = (db.fin || []).filter((f) => valem.has(f.id) && f.data === hoje && FIN_CALC.emAberto(f));
    const k = 'fin|' + hoje;
    if (hojeFin.length && !avisados.includes(k)) {
      const pagar = hojeFin.filter((f) => f.tipo === 'saida'), receber = hojeFin.filter((f) => f.tipo === 'entrada');
      const R = (L) => 'R$ ' + (L.reduce((s, f) => s + FIN_CALC.faltaCentavos(f), 0) / 100).toFixed(2).replace('.', ',');
      notify('💰 Contas de hoje', [pagar.length ? `${pagar.length} a pagar (${R(pagar)})` : '', receber.length ? `${receber.length} a receber (${R(receber)})` : ''].filter(Boolean).join(' · '));
      avisados.push(k); mudou = true;
    }
  }
  if (mudou) { avisados = avisados.slice(-500); try { fs.writeFileSync(AVISOS, JSON.stringify(avisados)); } catch (_) {} }
}
const lembretesSeguro = () => { try { lembretes(); } catch (e) { logErro('lembretes: ' + (e.stack || e.message)); } };
// ---------- pacotes de conteúdo (pasta exemplos/): entram uma vez só, sem duplicar ----------
// pacote já instalado: se um arquivo dele mudou (ex.: PDF refeito), o anexo passa a ser o novo. O arquivo que a pessoa alterou nunca é sobrescrito.
// Só mexe em anexo com o mesmo nome do arquivo do pacote, nos itens que vieram do pacote.
// Arquivo novo num item do pacote (ex.: a videoaula ao lado do PDF) entra uma vez só: db.packFiles guarda o que já foi
// oferecido, então se a pessoa apagar o anexo ele não volta. Quem instalou antes dessa lista existir começa com os anexos
// que já tem e os PDFs (o que vinha no pacote até então).
// impressão digital rápida de um arquivo (tamanho + 64 KB do começo, do meio e do fim): é a de quem instalou até a 2.29 (packH). Só serve para dizer
// "parece igual"; quem decide se a pessoa mexeu no arquivo é packS, o conteúdo inteiro do que o pacote entregou.
function digital(f) {
  const fd = fs.openSync(f, 'r');
  try {
    const n = fs.fstatSync(fd).size, h = crypto.createHash('sha1').update(String(n)), b = Buffer.alloc(65536);
    for (const o of [0, Math.max(0, Math.floor(n / 2) - 32768), Math.max(0, n - 65536)]) h.update(b.subarray(0, fs.readSync(fd, b, 0, 65536, o)));
    return h.digest('hex').slice(0, 20);
  } finally { fs.closeSync(fd); }
}
function hashDoGuia(f) {
  const fd = fs.openSync(f, 'r'), hash = crypto.createHash('sha256'), b = Buffer.alloc(65536);
  try {
    let n;
    while ((n = fs.readSync(fd, b, 0, b.length, null)) > 0) hash.update(b.subarray(0, n));
    return hash.digest('hex');
  } finally { fs.closeSync(fd); }
}
// a cópia no disco é exatamente o começo do original e para no meio (faltou espaço ou energia)? Um arquivo que a pessoa mudou não é
function cortado(dst, src) {
  let a = null, b = null;
  try {
    if (fs.statSync(dst).size >= fs.statSync(src).size) return false;
    a = fs.openSync(dst, 'r'); b = fs.openSync(src, 'r');
    const x = Buffer.alloc(1 << 20), y = Buffer.alloc(1 << 20);
    for (let n; (n = fs.readSync(a, x, 0, x.length, null)) > 0;) { let m = 0, k; while (m < n && (k = fs.readSync(b, y, m, n - m, null)) > 0) m += k; if (m !== n || !x.subarray(0, n).equals(y.subarray(0, n))) return false; }
    return true;
  } catch (_) { return false; } finally { for (const f of [a, b]) if (f != null) try { fs.closeSync(f); } catch (_) {} }
}
function atualizarArquivosDoPacote(db, p, dir) {
  let mudou = false;
  const packV = UPD.local(ROOT).versao;
  db.packFiles = Array.isArray(db.packFiles) ? db.packFiles : [];
  (p.itens || []).forEach((it, i) => {
    const item = db.items.find((x) => x.id === p.id + '-' + i);
    if (!item) return;
    item.attachments = Array.isArray(item.attachments) ? item.attachments : [];
    const chave = (a) => p.id + '-' + i + '|' + a;
    if (!db.packFilesIni && !db.packFiles.some((k) => k.startsWith(p.id + '-' + i + '|'))) { // só na primeira abertura depois de existir a lista
      for (const a of it.arquivos || []) if (/\.pdf$/i.test(a) || item.attachments.some((x) => x.name === a)) db.packFiles.push(chave(a));
      mudou = true;
    }
    for (const a of it.arquivos || []) {
      const src = path.join(dir, path.basename(p.pasta || ''), path.basename(a));
      if (db.packFiles.includes(chave(a)) || !fs.existsSync(src)) continue;
      const file = nomeNovo(safeName(a), db);
      try {
        fs.copyFileSync(src, path.join(ANX, file), fs.constants.COPYFILE_EXCL);
        item.attachments.push({ id: uid(), name: a, file, size: fs.statSync(src).size, mime: MIME[path.extname(a).toLowerCase()] || '', pack: chave(a), packH: digital(src), packSHA: hashDoGuia(src), packV });
        db.packFiles.push(chave(a)); item.updated = Date.now(); mudou = true;
      } catch (_) {}
    }
    for (const a of it.arquivos || []) {
      const src = path.join(dir, path.basename(p.pasta || ''), path.basename(a));
      // só o anexo que veio do pacote (marcado com a chave; os antigos, pelo nome e sem marca de outro lugar)
      let anexo = item.attachments.find((x) => x.pack === chave(a)) || item.attachments.find((x) => x.name === a && !x.pack); // sem marca (instalado antes da 2.28 ou estava na Lixeira na migração): pelo nome, como na 2.27
      if (!anexo || !fs.existsSync(src)) continue;
      let dst = path.join(ANX, path.basename(anexo.file || ''));
      // O arquivo editado pela pessoa pode estar, ou ainda aparecer, fora daqui (regra em juntar.js): aí o pacote não toca neste anexo nem no nome
      // dele. Se não está em lugar nenhum, ou se há versão nova, o original entra AO LADO, com nome próprio, uma vez só.
      try {
        const lado = item.attachments.find((x) => x.pack === chave(a) && x.packLado);
        if (lado) { anexo = lado; dst = path.join(ANX, path.basename(lado.file || '')); if (!fs.existsSync(dst)) continue; } // daí em diante o pacote só cuida do que está ao lado
        let org0; const org = () => (org0 === undefined ? (org0 = lado ? '' : SAIU.origem(path.basename(String(anexo.file || '')))) : org0);
        const aoLado = () => {
          const k = chave(a) + '|original', ext = path.extname(a);
          if (db.packFiles.includes(k)) return; // já entrou uma vez e a pessoa tirou
          const file = nomeNovo(safeName(a), db);
          fs.copyFileSync(src, path.join(ANX, file), fs.constants.COPYFILE_EXCL);
          item.attachments.push({ id: uid(), name: a.slice(0, a.length - ext.length) + ' (original)' + ext, file, size: fs.statSync(src).size, mime: MIME[ext.toLowerCase()] || '', pack: chave(a), packH: digital(src), packSHA: hashDoGuia(src), packV, packLado: true });
          db.packFiles.push(k); item.updated = Date.now(); mudou = true;
        };
        const hs = digital(src);
        const tam = fs.existsSync(dst) ? fs.statSync(dst).size : -1;
        const tamSrc = fs.statSync(src).size;
        if (tam < 0 && org()) { if (org() === 'falta') aoLado(); continue; }
        let shaSrc;
        const sha = () => shaSrc || (shaSrc = hashDoGuia(src));
        const mesmaAmostra = anexo.packH ? anexo.packH === hs : tam >= 0 && digital(dst) === hs;
        const igual = mesmaAmostra && (!anexo.packSHA ||
          (anexo.packV === packV && tam === tamSrc) || anexo.packSHA === sha());
        if (igual) {
          // sumiu ou ficou cortado no disco (é só o começo do original): volta do pacote com o mesmo nome. Arquivo que a pessoa editou fica como está
          const reparado = tam < 0 || cortado(dst, src);
          if (reparado && org()) { if (org() === 'falta') aoLado(); continue; }
          if (reparado) fs.copyFileSync(src, dst);
          const hash = anexo.packSHA || ((reparado || (tam === tamSrc && hashDoGuia(dst) === sha())) ? sha() : undefined);
          if (hash && (anexo.packH !== hs || anexo.pack !== chave(a) || hash !== anexo.packSHA || !anexo.packV || UPD.maior(packV, anexo.packV))) {
            const versaoGuia = UPD.maior(anexo.packV, packV) ? anexo.packV : packV;
            Object.assign(anexo, { pack: chave(a), packH: hs, packSHA: hash, packV: versaoGuia }); mudou = true;
          }
          continue;
        }
        // Só atualiza um original reconhecido e mais antigo. Um hash sem versão
        // pode ter vindo de outro PC e um PDF editado pode ter o mesmo nome.
        if (!anexo.packSHA || !UPD.maior(packV, anexo.packV)) continue;
        if (tam >= 0 && hashDoGuia(dst) !== anexo.packSHA) continue;
        if (org()) { aoLado(); continue; }
        const file = nomeNovo(safeName(a), db);
        fs.copyFileSync(src, path.join(ANX, file), fs.constants.COPYFILE_EXCL);
        Object.assign(anexo, { file, size: tamSrc, pack: chave(a), packH: hs, packSHA: sha(), packV }); item.updated = Date.now(); mudou = true;
      } catch (_) {}
    }
  });
  return mudou;
}

const itemDoPacote = (p, it, i, attachments, now) => ({ id: p.id + '-' + i, type: it.tipo || 'estudo', title: it.titulo || '', desc: it.descricao || '', content: it.conteudo || '', links: it.links || [], attachments,
  checklist: (it.checklist || []).map((t, k) => ({ id: p.id + '-' + i + '-' + k, t, done: false })), modelo: !!it.modelo, client: '',
  cat: p.categoria ? p.categoria.id : '', status: 'ver', tags: it.etiquetas || [], date: '', fav: !!it.favorito, created: now - i * 1000, updated: now - i * 1000 });

function applyPacks(db) {
  const dir = path.join(ROOT, 'exemplos');
  const packV = UPD.local(ROOT).versao;
  let changed = false;
  let packs = [];
  try { packs = fs.readdirSync(dir).filter((f) => f.endsWith('.json')); } catch (_) { return false; }
  db.packs = Array.isArray(db.packs) ? db.packs : [];
  for (const f of packs) {
    let p;
    try { p = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')); } catch (_) { continue; }
    if (p.id && db.packs.includes(p.id)) { if (atualizarArquivosDoPacote(db, p, dir)) changed = true; continue; }
    if (!p.id) continue;
    if (p.categoria && !db.categories.find((c) => c.id === p.categoria.id)) db.categories.push(p.categoria);
    const now = Date.now();
    db.packFiles = Array.isArray(db.packFiles) ? db.packFiles : [];
    (p.itens || []).forEach((it, i) => {
      const ja = db.items.find((x) => x.id === p.id + '-' + i); // já veio do outro computador: não repete nem troca
      if (ja) { for (const a of it.arquivos || []) if ((ja.attachments || []).some((x) => x.pack === p.id + '-' + i + '|' + a || x.name === a)) db.packFiles.push(p.id + '-' + i + '|' + a); return; }
      const attachments = [];
      for (const a of it.arquivos || []) {
        const k = p.id + '-' + i + '|' + a; // marca como entregue só depois de copiar: se falhar, a próxima abertura tenta de novo
        const src = path.join(dir, path.basename(p.pasta || ''), path.basename(a));
        if (!fs.existsSync(src)) continue;
        const file = nomeNovo(safeName(a), db);
        try { fs.copyFileSync(src, path.join(ANX, file), fs.constants.COPYFILE_EXCL); attachments.push({ id: uid(), name: a, file, size: fs.statSync(src).size, mime: MIME[path.extname(a).toLowerCase()] || '', pack: k, packH: digital(src), packSHA: hashDoGuia(src), packV }); db.packFiles.push(k); } catch (_) {}
      }
      db.items.push(itemDoPacote(p, it, i, attachments, now));
    });
    db.packs.push(p.id);
    changed = true;
  }
  if (!db.packFilesIni) { db.packFilesIni = true; changed = true; }
  return changed;
}

// ---------- rotas ----------
// o que só o próprio computador pode fazer (o celular usa e mexe nos dados, mas não desliga, não troca chaves nem abre coisas no PC)
// anexos que o botão Abrir abre direto no programa do computador (a mesma lista está em M.abreDireto, public/core.js). O resto só é mostrado na pasta:
// programas, scripts, instaladores, HTML, SVG, atalhos, imagens de disco, compactados, RTF e Office antigo ou com macro (.doc, .xls, .docm, .xlsm…).
const ABRE_DIRETO = new Set(('pdf png jpg jpeg jfif gif webp bmp tif tiff heic heif avif ico mp3 wav ogg oga opus m4a aac flac aif aiff wma '
  + 'mp4 m4v webm mov mkv avi mpg mpeg 3gp wmv txt md markdown log srt vtt csv tsv docx xlsx pptx ppsx').split(' ').map((x) => '.' + x));
// vale a extensão do arquivo como ele está no disco: nome curto do Windows (ABC~1), ponto no fim ou fluxo escondido (x.exe:y.pdf) não enganam
function abreDireto(full) {
  try {
    if (/[:\x00-\x1f]/.test(path.basename(full))) return false;
    const real = fs.realpathSync.native(full);
    const ext = path.extname(real).toLowerCase();
    return fs.statSync(real).isFile() && ABRE_DIRETO.has(ext) && (!EXP.OFFICE[ext] || EXP.officeLimpo(real, ext));
  } catch (_) { return false; }
}
// Windows: marca "veio da internet" (a mesma que o navegador põe nos downloads), para o SmartScreen e o Modo Protegido do Office valerem.
// Só em anexo que acabou de entrar (enviado, restaurado ou trazido de outro computador); se o disco não aceita a marca, o anexo fica igual.
function marcaInternet(arq) {
  if (!WIN) return;
  try {
    const z = arq + ':Zone.Identifier'; if (fs.existsSync(z)) return;
    const st = fs.statSync(arq);
    fs.writeFileSync(z, '[ZoneTransfer]\r\nZoneId=3\r\n');
    fs.utimesSync(arq, st.atime, st.mtime); // a data do arquivo continua a mesma
  } catch (_) {}
}
const SO_PC = ['/api/shutdown', '/api/open', '/api/reveal', '/api/abrir-pasta', '/api/atualizacao/aplicar', '/api/rede', '/api/rede/trocar', '/api/ai/key', '/api/int/salvar', '/api/restore', '/api/restore/completo', '/api/backups', '/api/backups/restaurar', '/api/drive/sync', '/api/trazer/previa', '/api/trazer/juntar', '/api/trazer/cancelar', '/api/saida-nuvem', '/api/notify-test', '/api/conexoes', '/api/conexoes/mudar', '/api/conexoes/apagar', '/api/int/notion/paginas', '/api/int/trello/listas', '/api/drive/find', '/api/exportar-md'];

async function app(req, res) {
  if (!inicializado) return send(res, 503, { erro: 'O MyLoot está abrindo.' });
  try {
    const host = (req.headers.host || '').split(':')[0].toLowerCase().replace(/^\[|\]$/g, '');
    if (!REDE.hostOk(host)) return send(res, 403, { erro: 'host' });
    const u = new URL(req.url, 'http://x');
    const p = decodeURIComponent(u.pathname);
    const pc = REDE.loopback(req);

    // só o próprio computador usa o MyLoot (nem outro aparelho da rede, nem atrás de proxy)
    if (!REDE.autorizado(req)) return send(res, 401, { erro: 'O MyLoot só abre no computador onde está instalado.' });

    if (u.pathname.startsWith('/api/chat/')) return CHAT.handle(req, res, u); // guardas próprias: origem, cabeçalho e código da sessão
    if (p === '/api/celular' || p.startsWith('/api/celular/')) return MOBILE.local(req, res, u); // gestão dos aparelhos: guardas próprias, só neste computador

    // ----- Conexões: outro programa deste computador manda itens (só acrescenta; exige o código da conexão) -----
    if (p === '/api/entrada' || p === '/api/entrada/ping') {
      if (!pc) return send(res, 403, { erro: 'A entrada de outros apps só funciona no computador onde o MyLoot está instalado.' });
      const cors = { 'Access-Control-Allow-Origin': req.headers.origin || '*', 'Access-Control-Allow-Headers': 'content-type, x-myloot-conexao', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Max-Age': '600', Vary: 'Origin' };
      if (req.method === 'OPTIONS') { res.writeHead(204, cors); return res.end(); }
      const cx = CNX.achar(req.headers['x-myloot-conexao']);
      if (!cx) return send(res, 401, { erro: 'Código de conexão inválido ou desligado. Gere um em Configurações → Conexões.' }); // sem CORS: página nenhuma lê esta resposta
      if (p === '/api/entrada/ping') return send(res, 200, { ok: true, app: 'myloot', versao: UPD.local(ROOT).versao, formato: CNX.FORMATO, conexao: cx.nome }, null, cors);
      if (req.method !== 'POST') return send(res, 405, { erro: 'Use POST.' }, null, cors);
      try {
        const corpo = JSON.parse((await readBody(req, 8e6)).toString('utf8'));
        const { db } = readDB();
        const r = CNX.receber(db, cx, corpo, uid);
        writeDB(db); CNX.usou(cx.id, r.itens.length);
        return send(res, 200, r, null, cors);
      } catch (e) { return send(res, e.status || 400, { erro: e.message }, null, cors); }
    }

    const sfs = req.headers['sec-fetch-site'];
    if ((p.startsWith('/api/') || p.startsWith('/anexos/') || p.startsWith('/miniaturas/')) && (sfs === 'cross-site' || sfs === 'same-site')) return send(res, 403, { erro: 'origem' });
    if (p.startsWith('/api/')) {
      if (req.method !== 'GET' && req.headers['x-myloot'] !== '1' && req.headers['x-mochila'] !== '1') return send(res, 403, { erro: 'cabeçalho' });
      if (!pc && SO_PC.includes(p)) return send(res, 403, { erro: 'Isso só dá para fazer no computador onde o MyLoot está instalado.' });
      if (p.startsWith('/api/video/')) {
        if (!pc) return send(res, 403, { erro: 'Abra a edição de vídeo no computador.' });
        return video(req, res, u);
      }
      if (p === '/api/ping') return send(res, 200, { ok: true, app: 'myloot', versao: UPD.local(ROOT).versao, remoto: !pc, sistema: process.platform, recuperada });
      // o lançador do Windows (MyLoot.ps1) pergunta onde abrir: janela própria ou navegador
      if (p === '/api/janela') return send(res, 200, { modo: readDB().db.settings.janela === 'navegador' ? 'navegador' : 'app' });
      // ----- Conexões (gerenciar os códigos; só no PC) -----
      if (p === '/api/conexoes' && req.method === 'GET') return send(res, 200, { formato: CNX.FORMATO, porta: PORT, conexoes: CNX.listar() });
      if (p === '/api/conexoes' && req.method === 'POST') { const b = JSON.parse((await readBody(req, 4096)).toString('utf8') || '{}'); return send(res, 200, CNX.criar(b.nome)); }
      if (p === '/api/conexoes/mudar' && req.method === 'POST') { const b = JSON.parse((await readBody(req, 4096)).toString('utf8') || '{}'); return send(res, 200, CNX.mudar(b.id, b) || { erro: 'não achei' }); }
      if (p === '/api/conexoes/apagar' && req.method === 'POST') { const b = JSON.parse((await readBody(req, 4096)).toString('utf8') || '{}'); CNX.apagar(b.id); return send(res, 200, { ok: true }); }
      // ----- exportar, backup com senha, pasta do cliente -----
      if (p === '/api/exportar-md') {
        const { db } = readDB();
        const buf = EXP.markdown(db, { itemToMd, mdLink, TYPE_DIR, slug, safeName, idSeg, achar: SAIU.acharTudo, anexos: u.searchParams.get('anexos') !== '0' });
        res.writeHead(200, { 'Content-Type': 'application/zip', 'Content-Length': buf.length, 'Content-Disposition': `attachment; filename="myloot-markdown-${today()}.zip"`, 'Cache-Control': 'no-store' });
        return res.end(buf);
      }
      if (p === '/api/backup/senha' && req.method === 'POST') {
        const { senha } = JSON.parse((await readBody(req)).toString('utf8') || '{}');
        if (!senha || String(senha).length < 6) return send(res, 400, { erro: 'Use uma senha com pelo menos 6 caracteres.' });
        return send(res, 200, EXP.cifrar(JSON.stringify(await registrosComExtras()), senha));
      }
      if (p === '/api/abrir-pasta' && req.method === 'POST') {
        let { pasta } = JSON.parse((await readBody(req)).toString('utf8') || '{}');
        // pasta guardada como endereço file:///C:/…: vira caminho do computador (de rede, file://servidor, não abre)
        if (/^file:/i.test(String(pasta || '').trim())) {
          try { const f = new URL(String(pasta).trim()); if (f.host) throw new Error('rede'); pasta = require('url').fileURLToPath(f); if (/^[\\/]{2}/.test(pasta)) throw new Error('rede'); }
          catch (_) { return send(res, 400, { erro: 'Esse endereço de pasta não abre por aqui. Copie o caminho e abra no explorador de arquivos.' }); }
        }
        let ok = false; try { ok = fs.statSync(String(pasta || '')).isDirectory(); } catch (_) {}
        if (!ok) return send(res, 404, { erro: 'Essa pasta não existe neste computador.' });
        abrirNoSistema(path.resolve(String(pasta)));
        return send(res, 200, { ok: true });
      }
      if (p === '/api/db' && req.method === 'GET') {
        const { db, fresh } = readDB();
        if (fresh) writeDB(db);
        return send(res, 200, db, null, { 'X-Rev': String(REV) });
      }
      if (p === '/api/rev') return send(res, 200, { rev: String(REV) });
      // versões das fichas (item e cliente): as 10 últimas versões salvas, fora do db.json (não pesam na sincronia)
      if (p === '/api/versoes') {
        const b = req.method === 'POST' ? JSON.parse((await readBody(req, 4e6)).toString('utf8') || '{}') : { tipo: u.searchParams.get('tipo'), id: u.searchParams.get('id') };
        const tipo = b.tipo === 'client' ? 'client' : 'item', id = idSeg(b.id);
        if (!b.id) return send(res, 400, { erro: 'falta o id' });
        const dir = path.join(DATA, 'versoes'), f = path.join(dir, tipo + '-' + id + '.json');
        let L = []; try { L = JSON.parse(fs.readFileSync(f, 'utf8')); if (!Array.isArray(L)) L = []; } catch (_) {}
        if (req.method !== 'POST') return send(res, 200, { versoes: L });
        if (!b.dados || typeof b.dados !== 'object' || Array.isArray(b.dados)) return send(res, 400, { erro: 'dados inválidos' });
        const j = JSON.stringify(b.dados); if (j.length > 2e6) return send(res, 413, { erro: 'grande demais' });
        const meu = L.find((v) => v && !v.trazido);
        if (!L.length || (JSON.stringify(L[0].dados) !== j && !(meu && JSON.stringify(meu.dados) === j))) {
          guardarRuim(f);
          let n = 0; L = [{ em: Date.now(), dados: b.dados }, ...L].filter((v) => v && (v.trazido || ++n <= 10)); // as que vieram de um backup não contam no limite
          fs.mkdirSync(dir, { recursive: true }); gravarArquivo(f, JSON.stringify(L));
        }
        return send(res, 200, { ok: true, n: L.length });
      }
      if (p === '/api/recuperado') { const r = RECUPERADO; if (req.method === 'POST' && !pc) return send(res, 403, { erro: 'Só no computador.' }); if (req.method === 'POST') RECUPERADO = null; return send(res, 200, { recuperado: r }); }
      if (p === '/api/db' && req.method === 'PUT') {
        // quem salva manda a REV que leu; se outro aparelho salvou no meio, devolve 409 e o app junta as mudanças
        const rv = req.headers['x-rev'];
        if (rv && String(rv) !== String(REV)) return send(res, 409, { erro: 'conflito', rev: String(REV) });
        const body = JSON.parse((await readBody(req)).toString('utf8'));
        if (!body || typeof body !== 'object' || !Array.isArray(body.items) || !Array.isArray(body.tasks)) return send(res, 400, { erro: 'Dados incompletos: nada foi gravado.' });
        if (rv && String(rv) !== String(REV)) return send(res, 409, { erro: 'conflito', rev: String(REV) }); // outro salvou enquanto este chegava
        const novo = migrate(body);
        if (!pc) { const atual = readDB().db; novo.settings.drive = atual.settings.drive; } // a pasta do Drive só se escolhe no PC
        writeDB(novo);
        return send(res, 200, { ok: true, rev: String(REV) });
      }
      if (p === '/api/attach' && req.method === 'POST') {
        const name = safeName(u.searchParams.get('name'));
        let agora = {}; try { agora = readDB().db; } catch (_) {} // banco ocupado não impede o envio
        const file = nomeNovo(name, agora);
        const dst = path.join(ANX, file);
        const parte = dst + '.part';
        try { await stream.promises.pipeline(req, fs.createWriteStream(parte, { flags: 'wx' })); }
        catch (e) { if (e.code !== 'EEXIST') try { fs.unlinkSync(parte); } catch (_) {} return send(res, 400, { erro: 'O envio do arquivo foi interrompido. Tente de novo.' }); }
        EXP.moverNovo(parte, dst);
        marcaInternet(dst);
        return send(res, 200, { file, name, size: fs.statSync(dst).size, mime: req.headers['content-type'] || '' });
      }
      // miniatura do PDF: o app desenha a 1ª página uma vez e manda o JPG; fica em data/miniaturas/<arquivo>.jpg
      if (p === '/api/miniatura' && req.method === 'POST') {
        const file = path.basename(String(u.searchParams.get('file') || ''));
        if (!file || !/\.pdf$/i.test(file) || !SAIU.acharCitado(file).arq) return send(res, 404, { erro: 'anexo não achado' });
        const buf = await readBody(req, 2e6);
        if (!buf || buf.length < 100 || buf.length > 1.5e6 || buf[0] !== 0xff || buf[1] !== 0xd8) return send(res, 400, { erro: 'imagem inválida' });
        fs.mkdirSync(MINI, { recursive: true });
        fs.writeFileSync(path.join(MINI, file + '.jpg'), buf);
        return send(res, 200, { ok: true });
      }
      if ((p === '/api/open' || p === '/api/reveal') && req.method === 'POST') {
        const { file } = JSON.parse((await readBody(req)).toString('utf8'));
        const full = path.join(ANX, path.basename(String(file || '')));
        if (!inside(ANX, full)) return send(res, 404, { erro: 'arquivo não achado' });
        const veio = await SAIU.trazerUm(path.basename(full)); // falta aqui e está na pasta antiga: copia e abre a cópia daqui
        if (!veio.ok) return send(res, 404, { erro: veio.txt || 'arquivo não achado' });
        const soPasta = !abreDireto(full);
        abrirNoSistema(full, p === '/api/reveal' || soPasta);
        return send(res, 200, { ok: true, naPasta: soPasta && p === '/api/open' });
      }
      if (p === '/api/backup') {
        return send(res, 200, JSON.stringify(await registrosComExtras(), null, 1), 'application/json');
      }
      if (p === '/api/restore' && req.method === 'POST') {
        let body = JSON.parse((await readBody(req)).toString('utf8'));
        if (body && body.cripto) {
          try { body = JSON.parse(EXP.decifrar(body.cripto, body.senha)); } catch (e) { return send(res, 400, { erro: e.message }); }
        }
        if (!body || !Array.isArray(body.items)) return send(res, 400, { erro: 'Esse arquivo não parece um backup do MyLoot.' });
        const ex = JN.tirarExtras(body), lote = JN.loteDe(body), novo = migrate(body), s = await semArquivo(novo, new Set(), ex.versoes, ex.conteudo, lote);
        trocarBanco(novo, () => { s.aplicar(); gravarVersoes(ex.versoes); });
        return send(res, 200, { ok: true, pendentes: s.pendentes, versoesFora: ex.versoesFora });
      }
      // ----- backup completo: um ZIP com o banco e a pasta de anexos, feito em fluxo (pode ter gigabytes) -----
      if (p === '/api/backup/completo' && req.method === 'GET') {
        const info = u.searchParams.get('info') === '1', x = await SAIU.paraBackup(!info || u.searchParams.get('conferir') === '1');
        const b = EXP.backupPlano(comFaltas(x.db), ANX, { ...x, versoes: versoesParaBackup() });
        if (info) return send(res, 200, Object.assign({ bytes: b.total, faltaram: x.faltaram, conferir: x.conferir }, b.etiqueta));
        res.writeHead(200, { 'Content-Type': 'application/zip', 'Content-Length': b.total, 'Content-Disposition': `attachment; filename="myloot-backup-completo-${hojeLocal()}.zip"`, 'Cache-Control': 'no-store' });
        // o tamanho já foi avisado: se um arquivo mudar no meio, o download falha em vez de entregar um ZIP errado
        try { await EXP.zipFluxo(res, b.entradas); res.end(); } catch (_) { res.destroy(); }
        return;
      }
      if (p === '/api/restore/completo' && req.method === 'POST') {
        // o envio vai direto para o disco; o banco e os anexos só mudam depois que o ZIP inteiro foi conferido
        const engole = () => new Promise((ok) => { req.on('end', ok).on('close', ok).on('error', ok); req.resume(); });
        if (restaurando) { await engole(); return send(res, 409, { erro: 'Já tem uma restauração em andamento. Espere ela terminar.' }); }
        const len = Number(req.headers['content-length']) || 0, tem = EXP.livre(DATA);
        if (tem != null && len > tem - 50e6) { await engole(); return send(res, 507, { erro: `Falta espaço no disco para receber o backup: ele tem ${EXP.MB(len)} e há ${EXP.MB(tem)} livres.` }); }
        restaurando = true;
        // sobra de uma restauração interrompida (o servidor foi fechado no meio): a pasta de trabalho antiga sai antes de começar outra
        for (const f of fs.readdirSync(DATA)) if (/^tmp-restaurar-\d+$/.test(f)) { try { fs.rmSync(path.join(DATA, f), { recursive: true, force: true }); } catch (_) {} }
        const tmp = path.join(DATA, 'tmp-restaurar-' + Date.now());
        try {
          fs.mkdirSync(tmp, { recursive: true });
          const zipArq = path.join(tmp, 'envio.zip');
          await stream.promises.pipeline(req, fs.createWriteStream(zipArq));
          const r = await EXP.restaurarCompleto(zipArq, { ANX, tmp, fora: nomesDaqui().tem, citados: (db, versoes) => JN.citados(JN.comVersoes(db, versoes)) });
          const ex = JN.tirarExtras(r.db), lote = JN.loteDe(r.db), novo = migrate(JN.trocarArquivos(r.db, r.trocas));
          for (const [n, v] of ex.conteudo) if (!r.conteudo.has(n)) r.conteudo.set(n, v);
          JN.trocarNasVersoes(r.versoes, r.trocas);
          const s = await semArquivo(novo, r.nomes, r.versoes, r.conteudo, lote);
          let anexos = null;
          trocarBanco(novo, () => {
            s.aplicar();
            anexos = EXP.aplicarAnexos(r);
            for (const x of r.prontos) marcaInternet(x.dst);
            gravarVersoes(r.versoes);
          });
          return send(res, 200, { ok: true, itens: novo.items.length, tarefas: novo.tasks.length, clientes: novo.clients.length, anexos, pendentes: s.pendentes, versoesRuins: r.versoesRuins });
        } catch (e) { return send(res, e.status || 400, { erro: e.message }); }
        finally { restaurando = false; try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (_) {} }
      }
      // ----- cópias automáticas: ver as que existem e voltar para uma -----
      if (p === '/api/backups' && req.method === 'GET') return send(res, 200, { copias: listarCopias() });
      if (p === '/api/backups/restaurar' && req.method === 'POST') {
        const nome = path.basename(String(JSON.parse((await readBody(req, 4096)).toString('utf8') || '{}').arquivo || ''));
        const f = path.join(BAK, nome);
        if (!RE_COPIA.test(nome) || !fs.existsSync(f)) return send(res, 404, { erro: 'Não achei essa cópia.' });
        let body = null;
        try { body = JSON.parse(fs.readFileSync(f, 'utf8')); } catch (_) {}
        if (!body || !Array.isArray(body.items)) return send(res, 400, { erro: 'Essa cópia está danificada. Escolha outra.' });
        trocarBanco(migrate(body));
        return send(res, 200, { ok: true });
      }
      if (p === '/api/drive/find') return send(res, 200, { pastas: findDrive() });
      if (p === '/api/drive/sync' && req.method === 'POST') {
        try {
          const { db } = readDB();
          return send(res, 200, driveSync(db));
        } catch (e) { return send(res, e.status || 400, { erro: e.message }); }
      }
      // ----- trazer do outro computador: prévia (não muda nada) e juntar -----
      if (p === '/api/trazer/previa' && req.method === 'POST') {
        const engole = () => new Promise((ok) => { req.on('end', ok).on('close', ok).on('error', ok); req.resume(); });
        if (restaurando) { await engole(); return send(res, 409, { erro: 'Já tem uma restauração em andamento. Espere ela terminar.' }); }
        const len = Number(req.headers['content-length']) || 0, tem = EXP.livre(DATA);
        if (tem != null && len > tem - 50e6) { await engole(); return send(res, 507, { erro: `Falta espaço no disco para receber o backup: ele tem ${EXP.MB(len)} e há ${EXP.MB(tem)} livres.` }); }
        restaurando = true; limparTrazer();
        let x = null;
        try {
          const tmp = path.join(DATA, 'tmp-trazer-' + Date.now()), arq = path.join(tmp, 'envio');
          fs.mkdirSync(tmp, { recursive: true });
          const senha = await receberEnvio(req, arq);
          x = await lerTrazido(arq, senha);
          const { j } = juntarConferido(x);
          escolherAnexos(x, j.db);
          const pasta = anexosQueFaltam(x, j.db);
          const versoes = gravarVersoes(x.versoes, j.r.lista, true);
          // os que não dá para conferir e que, sem a confirmação, entrariam ao lado agora; e como fica se a pessoa confirmar
          const entra = JN.citados(JN.comVersoes(j.db, x.versoes)), ja = citadosTudo(readDB().db), vistos = [...x.confirma.values()].some((f) => entra.has(f.espera) && !ja.has(f.espera)) ? x.confirma : new Map();
          let mesmos = null;
          if (vistos.size) { const y = x.com(vistos), k = juntarConferido(y).j; escolherAnexos(y, k.db); anexosQueFaltam(y, k.db); mesmos = { nomes: [...vistos.keys()].sort(), r: k.r, muda: k.mudou, anexos: y.anexos, versoes: gravarVersoes(y.versoes, k.r.lista, true) }; }
          TRAZER = { id: crypto.randomBytes(8).toString('hex'), tmp, arq, senha, confirma: vistos };
          return send(res, 200, { id: TRAZER.id, mesmos, r: j.r, versoes, versoesRuins: x.c ? x.c.versoesRuins : 0, versoesFora: x.versoesFora, muda: j.mudou, anexos: x.anexos, semAnexos: x.ctx.semAnexos, aparelho: x.aparelho ? x.aparelho.nome : '', pasta, criado: x.etiqueta ? x.etiqueta.criado : '' });
        } catch (e) { return send(res, e.status || 400, { erro: e.message }); }
        finally { restaurando = false; if (x) x.fechar(); if (!TRAZER) limparTrazer(); }
      }
      if (p === '/api/trazer/juntar' && req.method === 'POST') {
        const b = JSON.parse((await readBody(req, 4096)).toString('utf8') || '{}'), T = TRAZER;
        if (restaurando) return send(res, 409, { erro: 'Já tem uma restauração em andamento. Espere ela terminar.' });
        if (!T || b.id !== T.id) return send(res, 410, { erro: 'A prévia não vale mais. Escolha o arquivo de novo.' });
        restaurando = true;
        let x = null;
        try {
          x = await lerTrazido(T.arq, T.senha, b.mesmos === true ? T.confirma : null);
          const vao = escolherAnexos(x, juntarConferido(x).j.db);
          const precisa = vao.reduce((s, y) => s + y.e.tam, 0), tem = EXP.livre(T.tmp);
          if (tem != null && precisa > tem - 50e6) throw new Error(`Falta espaço no disco: os anexos do backup ocupam ${EXP.MB(precisa)} e há ${EXP.MB(tem)} livres.`);
          for (let i = 0; i < vao.length; i++) await EXP.zipExtrair(x.c.z, vao[i].e, path.join(T.tmp, 'a' + i));
          // daqui até gravar nada espera: o banco não muda no meio
          const { atual, j, novo } = juntarConferido(x);
          if (!confirmadoVale(x, atual) || escolherAnexos(x, novo).some((y) => !vao.includes(y)) || vao.some((y) => fs.existsSync(path.join(ANX, y.nome)))) throw new Error('Algo mudou neste computador durante a junção, então parei antes de mexer em qualquer coisa. Escolha o arquivo de novo.');
          anexosQueFaltam(x, novo);
          const vemJunto = new Set(vao.map((y) => y.nome)), meus = JN.citados(atual);
          SAIU.lembrarReais(x.separados);
          SAIU.marcarDeOutro([...JN.citados(JN.comVersoes(novo, x.versoes))].filter((f) => !meus.has(f) && !x.aqui.tem(f) && !vemJunto.has(f)));
          if (j.mudou && fs.existsSync(DB)) fs.copyFileSync(DB, path.join(BAK, 'antes-de-juntar-' + Date.now() + '.json'));
          vao.forEach((y, i) => { const dst = path.join(ANX, y.nome); EXP.moverNovo(path.join(T.tmp, 'a' + i), dst); marcaInternet(dst); });
          const versoes = gravarVersoes(x.versoes, j.r.lista);
          if (j.mudou || JSON.stringify(j.db.trazidos) !== JSON.stringify(atual.trazidos)) writeDB(novo);
          for (const d of x.pastas) SAIU.lembrarPasta(d); // só lembra: nada é ligado pelo nome até a pessoa confirmar a origem
          return send(res, 200, { ok: true, r: j.r, versoes, anexos: x.anexos, semAnexos: x.ctx.semAnexos });
        } catch (e) { return send(res, e.status || 400, { erro: e.message }); }
        finally { restaurando = false; if (x) x.fechar(); limparTrazer(); }
      }
      if (p === '/api/trazer/cancelar' && req.method === 'POST') { if (!restaurando) limparTrazer(); return send(res, 200, { ok: true }); }
      // quem usava a sincronização entre computadores (até a 2.29): o aviso e os anexos da pasta antiga
      if (p === '/api/saida-nuvem') {
        if (req.method === 'POST') { const b = JSON.parse((await readBody(req, 8e6)).toString('utf8') || '{}'); if (b.visto) SAIU.visto(); if (b.conferi) SAIU.conferi(b.conferi); if (b.confirmarOrigem) { try { return send(res, 200, SAIU.confirmarOrigem(b.confirmarOrigem, b.arquivos)); } catch (e) { return send(res, e.status || 500, { erro: e.message }); } } if (b.trazerTodos) return send(res, 200, SAIU.trazerTodos()); }
        if (u.searchParams.get('andamento') === '1') return send(res, 200, SAIU.andamento() || { rodando: false, total: 0, feitos: 0, resultado: [] });
        return send(res, 200, await SAIU.status());
      }
      if (p === '/api/anexo-estado') { const o = await SAIU.abrir(path.basename(String(u.searchParams.get('file') || ''))); return send(res, 200, { ok: !!o.arq, txt: o.txt || '' }); }
      if (p === '/api/focus' && req.method === 'GET') return send(res, 200, estadoFoco());
      if (p === '/api/focus/start' && req.method === 'POST') {
        const b = JSON.parse((await readBody(req)).toString('utf8') || '{}');
        if (foco.end && foco.end <= Date.now()) armFoco();
        if (foco.end) return send(res, 200, { ...estadoFoco(), iniciou: false });
        const min = Math.max(1, Math.min(180, Number(b.min) || 25));
        const ms = Number(b.ms);
        const duracao = Number.isFinite(ms) && ms > 0 ? Math.min(ms, 180 * 60000) : min * 60000;
        saveFoco({ ...foco, id: uid(), end: Date.now() + duracao, min });
        armFoco();
        return send(res, 200, { ...estadoFoco(), iniciou: true });
      }
      if (p === '/api/focus/stop' && req.method === 'POST') {
        // Uma aba atrasada só para a sessão que o usuário confirmou.
        const b = JSON.parse((await readBody(req, 4096)).toString('utf8') || '{}');
        if (foco.end && foco.end <= Date.now()) armFoco();
        const mesmo = b.id != null ? b.id === estadoFoco().id : b.end == null || b.end === foco.end;
        const parou = !!foco.end && foco.end > Date.now() && mesmo;
        if (parou) { saveFoco({ ...foco, end: 0 }); clearTimeout(focoT); }
        return send(res, 200, { ...estadoFoco(), ok: true, parou });
      }
      if (p === '/api/focus/claim' && req.method === 'POST') {
        const b = JSON.parse((await readBody(req, 4096)).toString('utf8') || '{}');
        const n = creditarFoco();
        return send(res, 200, { n: b.v === 2 ? n : 0 });
      }
      if (p === '/api/notify-test' && req.method === 'POST') { notify('🎁 MyLoot', 'É assim que o aviso do foco aparece.'); return send(res, 200, { ok: true }); }
      if (p === '/api/ai/status') {
        const f = u.searchParams.get('checar') === '1';
        const [claude, codex, gemini] = await Promise.all(IAS_LOCAIS.map((n) => iaInfo(n, f)));
        const so = (x) => ({ ok: x.ok, versao: x.versao, motivo: x.motivo });      // o caminho do programa fica só no servidor
        const sec = readSecrets();
        return send(res, 200, { temChave: !!sec.anthropicKey, temGemini: !!sec.geminiKey, temOpenai: !!sec.openaiKey, modelos: AI_MODELS, code: so(claude), claude: so(claude), codex: so(codex), gemini: so(gemini), antigravity: temAntigravity() });
      }
      if (p === '/api/ai/key' && req.method === 'POST') {
        const { key, qual } = JSON.parse((await readBody(req)).toString('utf8'));
        const campo = { gemini: 'geminiKey', openai: 'openaiKey' }[qual] || 'anthropicKey';
        const s = readSecrets(true);
        const k = String(key || '').trim();
        if (k) s[campo] = k; else delete s[campo];
        writeSecrets(s);
        return send(res, 200, { temChave: !!k });
      }
      if (p === '/api/ai' && req.method === 'POST') {
        const sec = readSecrets(), key = sec.anthropicKey;
        const b = JSON.parse((await readBody(req)).toString('utf8'));
        // qual IA: a escolhida no pedido, ou a das Configurações; "auto" pega a primeira ligada e instalada, depois as chaves
        const st = readDB().db.settings, ligadas = st.aiTools || {};
        let pref = b.via || st.aiVia || 'auto'; if (pref === 'code') pref = 'claude';
        const tem = {};
        for (const n of IAS_LOCAIS) tem[n] = (await iaInfo(n)).ok;
        const pode = (n) => ligadas[n] !== false && tem[n];
        const chaves = { api: key, 'api-gemini': sec.geminiKey, 'api-openai': sec.openaiKey };
        const NOME = { claude: 'O Claude Code', codex: 'O Codex', gemini: 'O Gemini CLI' };
        let via;
        if (pref in chaves) via = pref;
        else if (pref === 'auto') via = IAS_LOCAIS.find(pode) || Object.keys(chaves).find((c) => chaves[c]) || 'api';
        else via = pode(pref) ? pref : null;
        if (!via) return send(res, 400, { erro: (NOME[pref] || 'Essa IA') + ' não está instalado ou está desligado nas Configurações.' });
        if (via in chaves && !chaves[via]) return send(res, 400, { erro: via === 'api' ? 'Nenhuma IA encontrada. Instale o Claude Code, o Codex ou o Gemini CLI, ou coloque uma chave de API nas Configurações.' : 'Coloque a chave dessa IA nas Configurações primeiro.' });
        const texto = String(b.texto || ''), pedido = String(b.pedido || '').trim();
        const inst = b.acao === 'livre' ? pedido : AI_ACTIONS[b.acao];
        if (!inst) return send(res, 400, { erro: 'Escreva o que você quer que a IA faça.' });
        const { db } = readDB();
        const model = AI_MODELS.includes(db.settings.aiModel) ? db.settings.aiModel : AI_MODELS[0];
        const system = 'Você é o assistente de escrita de um app pessoal de notas chamado MyLoot. Responda só com o texto final, pronto para colar: sem introdução, sem explicação, sem aspas em volta e sem cercas de código. Use o idioma do texto (por padrão, português do Brasil).';
        const user = texto.trim() ? `Pedido: ${inst}\n\n<texto>\n${texto}\n</texto>` : `Pedido: ${inst}`;
        try {
          const r = via === 'claude' ? await callClaudeCode(model, system, user) : via === 'codex' ? await callCodex(system, user) : via === 'gemini' ? await callGeminiCli(system, user)
            : via === 'api-gemini' ? await callGeminiApi(sec.geminiKey, system, user) : via === 'api-openai' ? await callOpenAiApi(sec.openaiKey, system, user) : await callClaude(key, model, system, user);
          return send(res, 200, r);
        }
        catch (e) { return send(res, 502, { erro: e.message }); }
      }
      if ((p === '/api/voz/ouvir' || p === '/api/voz/falar') && req.method === 'POST') {
        if (!pc) return send(res, 403, { erro: 'A voz com a sua chave funciona só no computador do MyLoot.' });
        const key = readSecrets().openaiKey;
        if (!key) return send(res, 400, { erro: 'Coloque a chave da OpenAI nas Configurações primeiro.' });
        try {
          if (p === '/api/voz/ouvir') {
            const wav = await readBody(req, 12e6);
            if (wav.length < 44 || wav.toString('latin1', 0, 4) !== 'RIFF') return send(res, 400, { erro: 'Áudio inválido.' });
            return send(res, 200, { texto: await openaiOuvir(key, wav) });
          }
          const texto = String(JSON.parse((await readBody(req, 64e3)).toString('utf8') || '{}').texto || '').trim().slice(0, 2000);
          if (!texto) return send(res, 400, { erro: 'Sem texto para falar.' });
          const mp3 = await openaiFalar(key, texto);
          res.writeHead(200, { 'Content-Type': 'audio/mpeg', 'Content-Length': mp3.length, 'Cache-Control': 'no-store' });
          return res.end(mp3);
        } catch (e) { return send(res, 502, { erro: e.message }); }
      }
      // ----- Notion dentro do MyLoot (o segredo fica aqui no servidor) -----
      if (p.startsWith('/api/notion/')) {
        const tok = (readSecrets().notion || {}).token || '';
        try {
          if (p === '/api/notion/eu' && req.method === 'GET') return send(res, 200, await INT.notionEu(tok));
          if (p === '/api/notion/lista' && req.method === 'GET') return send(res, 200, await INT.notionLista(tok));
          if (p === '/api/notion/base' && req.method === 'GET') return send(res, 200, await INT.notionBase(tok, u.searchParams.get('id'), u.searchParams.get('cursor') || undefined));
          if (p === '/api/notion/blocos' && req.method === 'GET') return send(res, 200, await INT.notionBlocos(tok, u.searchParams.get('id'), u.searchParams.get('cursor') || undefined));
          if (p === '/api/notion/pagina' && req.method === 'GET') return send(res, 200, await INT.notionPagina(tok, u.searchParams.get('id')));
          if (p === '/api/notion/acao' && req.method === 'POST') { const b = JSON.parse((await readBody(req, 2e5)).toString('utf8') || '{}'); return send(res, 200, Object.assign({ ok: true }, await INT.notionAcao(tok, b))); }
          return send(res, 404, { erro: 'rota' });
        } catch (e) { return send(res, 502, { erro: e.message }); }
      }
      // ----- Trello dentro do MyLoot (a chave e o token ficam aqui no servidor; o app só pede o que mostrar ou mudar) -----
      if (p.startsWith('/api/trello/')) {
        const cfg = readSecrets().trello || {};
        try {
          if (p === '/api/trello/eu' && req.method === 'GET') return send(res, 200, await INT.trelloEu(cfg));
          if (p === '/api/trello/quadros' && req.method === 'GET') return send(res, 200, { quadros: await INT.trelloQuadros(cfg) });
          if (p === '/api/trello/quadro' && req.method === 'GET') return send(res, 200, await INT.trelloQuadro(cfg, u.searchParams.get('id')));
          if (p === '/api/trello/capa' && req.method === 'GET') { const r = await INT.trelloCapa(cfg, u.searchParams.get('id')); res.writeHead(200, { 'Content-Type': r.tipo, 'Content-Length': r.buf.length, 'Cache-Control': 'private, no-cache', 'X-Content-Type-Options': 'nosniff' }); return res.end(r.buf); } // o navegador sempre confere: depois de trocar de conta, nada fica guardado nele
          if (p === '/api/trello/cartao' && req.method === 'GET') return send(res, 200, await INT.trelloCartao(cfg, u.searchParams.get('id')));
          if (p === '/api/trello/acao' && req.method === 'POST') { const b = JSON.parse((await readBody(req, 2e5)).toString('utf8') || '{}'); const r = await INT.trelloAcao(cfg, b); return send(res, 200, { ok: true, id: (r && r.id) || '' }); }
          return send(res, 404, { erro: 'rota' });
        } catch (e) { return send(res, 502, { erro: e.message }); }
      }
      // ----- integrações (Notion e Trello) -----
      if (p === '/api/int/status') {
        const x = readSecrets(), n = x.notion || {}, t = x.trello || {};
        return send(res, 200, { notion: { ok: !!(n.token && n.alvo), temToken: !!n.token, alvoNome: n.alvoNome || '' }, trello: { ok: !!(t.key && t.token && t.alvo), temChave: !!(t.key && t.token), alvoNome: t.alvoNome || '' } });
      }
      if (p.startsWith('/api/int/') && req.method === 'POST') {
        const b = JSON.parse((await readBody(req)).toString('utf8') || '{}');
        const x = readSecrets();
        try {
          if (p === '/api/int/notion/paginas') return send(res, 200, { paginas: await INT.notionPaginas(b.token || (x.notion || {}).token || '') });
          if (p === '/api/int/trello/listas') {
            const o = x.trello || {};
            return send(res, 200, { listas: await INT.trelloListas(b.key || o.key || '', b.token || o.token || '') });
          }
          if (p === '/api/int/salvar') {
            const muda = {}, antes = readSecrets(true);
            for (const k of ['notion', 'trello']) {
              if (!(k in b)) continue;
              if (b[k] === null) { muda[k] = { velho: antes[k] || {}, novo: null }; continue; }
              const velho = antes[k] || {}, novo = Object.assign({}, velho);
              for (const [kk, v] of Object.entries(b[k] || {})) if (v) novo[kk] = String(v);
              // chave nova só é guardada se funcionar (uma chave errada não derruba a que já estava ligada);
              // trocou de conta: o destino antigo (lista ou página da outra conta) sai, a menos que venha um novo junto
              const trocou = k === 'trello' ? (novo.key !== velho.key || novo.token !== velho.token) : novo.token !== velho.token;
              if (trocou) {
                try {
                  if (k === 'trello') { await INT.trelloEu(novo); if ((b[k] || {}).alvo) await INT.trelloListaOk(novo, b[k].alvo); }
                  else { await INT.notionEu(novo.token); if ((b[k] || {}).alvo) await INT.notionPaginaOk(novo.token, b[k].alvo); }
                }
                catch (e) { return send(res, 400, { erro: (k === 'trello' ? 'O Trello' : 'O Notion') + ' recusou a chave nova (nada foi trocado): ' + e.message }); }
                // sem destino novo: o antigo fica se a credencial nova também enxerga ele (mesma conta renovada); senão sai
                if (!(b[k] || {}).alvo && novo.alvo) {
                  try { if (k === 'trello') await INT.trelloListaOk(novo, novo.alvo); else await INT.notionPaginaOk(novo.token, novo.alvo); }
                  catch (e) { if (/Não achei|not.?found|object_not_found|unauthorized|restricted|\b40[134]\b|sem acesso|não tem acesso/i.test(e.message || '')) { delete novo.alvo; delete novo.alvoNome; } } // só tira se a conta nova de fato não enxerga (falha de rede mantém)
                }
              }
              muda[k] = { velho, novo };
            }
            // a validação leva alguns segundos: grava em cima do arquivo lido AGORA, e só se a conta não mudou nesse meio tempo
            const atual = readSecrets(true);
            for (const [k, v] of Object.entries(muda)) {
              if (JSON.stringify(atual[k] || {}) !== JSON.stringify(v.velho)) return send(res, 409, { erro: 'As chaves mudaram enquanto eu conferia. Tente de novo.' });
              if (v.novo === null) delete atual[k]; else atual[k] = v.novo;
            }
            writeSecrets(atual);
            return send(res, 200, { ok: true });
          }
          const m = p.match(/^\/api\/int\/(notion|trello)\/enviar$/);
          if (m) {
            const dbx = readDB().db;
            let it = dbx.items.find((i) => i.id === b.id);
            const cli = b.cliente && dbx.clients.find((c) => c.id === b.cliente);
            if (cli) { // cliente vira um cartão/página: contatos + anotações + tarefas abertas
              const contatos = [['Empresa', cli.empresa], ['WhatsApp', cli.whats], ['E-mail', cli.email], ['Instagram', cli.insta], ['Site', cli.site], ['Pasta', cli.pasta]].filter((x) => x[1]).map((x) => x[0] + ': ' + x[1]).join('\n');
              it = { id: cli.id, type: 'nota', title: '👤 ' + (cli.nome || 'Cliente'), desc: contatos, content: cli.notas || '', tags: cli.tags || [], attachments: [],
                links: [cli.site, cli.trello].filter((u) => /^https?:/i.test(u || '')).map((u) => ({ url: u, label: u })),
                checklist: dbx.tasks.filter((t) => t.client === cli.id && !t.done).map((t) => ({ t: t.text + (t.date ? ' (' + (diaDe(t.date) || String(t.date)).split('-').reverse().join('/') + ')' : ''), done: false })) };
            }
            if (!it) return send(res, 404, { erro: 'Item não encontrado.' });
            const cfg = x[m[1]] || {};
            if (!cfg.alvo) return send(res, 400, { erro: 'Conecte nas Configurações primeiro.' });
            return send(res, 200, m[1] === 'notion' ? await INT.notionEnviar(cfg, it) : await INT.trelloEnviar(cfg, it));
          }
        } catch (e) { return send(res, 502, { erro: e.message }); }
      }
      // ----- atualização pelo GitHub -----
      if (p === '/api/titulo') return send(res, 200, { titulo: await tituloDe(String(u.searchParams.get('url') || '')) });
      if (p === '/api/versao') return send(res, 200, { ...UPD.local(ROOT), podeVoltar: UPD.podeVoltar(INSTALACAO), pastasGuardadas: UPD.pastasGuardadas(INSTALACAO) });
      if (p === '/api/musicas') {
        let faixas = [];
        try { faixas = fs.readdirSync(path.join(PUB, 'musica')).filter((f) => /\.(mp3|ogg|m4a|wav)$/i.test(f)).sort(); } catch (_) {}
        return send(res, 200, { faixas });
      }
      if (p === '/api/atualizacao') return send(res, 200, await UPD.checar(ROOT, u.searchParams.get('forcar') === '1', INSTALACAO));
      if (p === '/api/atualizacao/aplicar' && req.method === 'POST') {
        if (!CHAT.bloquearAtualizacao()) return send(res, 409, { erro: 'Há uma operação do chat ou uma atualização em andamento. Espere terminar e tente de novo.' });
        let chat = null;
        const antesDeAtivar = async () => { chat = await fecharChat(); };
        try {
          const v = u.searchParams.get('voltar') === '1'
            ? await UPD.voltar(INSTALACAO, ROOT, DB_VERSION, antesDeAtivar)
            : await UPD.aplicar(INSTALACAO, ROOT, u.searchParams.get('revisao'), DB_VERSION, antesDeAtivar);
          // com um programa da IA ainda aberto, não reabre por cima: avisa e deixa a pessoa fechar
          if (chat && !chat.ok) return send(res, 200, { ok: true, versao: v, aviso: 'A versão nova está pronta, mas um programa da IA não confirmou que fechou. Feche o MyLoot pelo baú perto do relógio e abra de novo.' });
          send(res, 200, { ok: true, versao: v }); UPD.reiniciar(INSTALACAO); return;
        } catch (e) { return send(res, 500, { erro: e.message + (chat ? ' Feche o MyLoot e abra de novo para o chat voltar.' : '') }); }
        finally { CHAT.liberarAtualizacao(); }
      }
      if (p === '/api/shutdown' && req.method === 'POST') {
        const f = await fecharChat();
        const sair = () => {
          res.off('finish', sair); res.off('close', sair);
          setTimeout(() => process.exit(0), 250);
        };
        if (res.destroyed) { sair(); return; }
        res.once('finish', sair); res.once('close', sair);
        const aviso = !f.ok ? 'Um programa da IA não confirmou que fechou. Confira no Gerenciador de Tarefas.' : f.semVerificacao ?
          'A consulta do Windows não conseguiu confirmar se algum programa iniciado pela IA ficou aberto. Confira no Gerenciador de Tarefas.' : undefined;
        send(res, 200, { ok: f.ok, aviso });
        return;
      }
      return send(res, 404, { erro: 'rota' });
    }

    if (p.startsWith('/miniaturas/')) {
      const full = path.join(MINI, path.basename(p));
      if (!/\.jpg$/i.test(full) || !inside(MINI, full)) return send(res, 404, { erro: 'não achado' });
      return serveFile(req, res, full, { 'X-Content-Type-Options': 'nosniff' }, u.searchParams.get('opcional') === '1');
    }
    if (p.startsWith('/anexos/')) {
      const full = path.join(ANX, path.basename(p));
      const h = { 'X-Content-Type-Options': 'nosniff' }; // html, svg e afins nunca abrem como página: sempre baixam
      const ext = path.extname(full).toLowerCase();
      if (u.searchParams.get('baixar') || !ANEXO_NA_TELA.has(ext)) Object.assign(h, { 'Content-Disposition': 'attachment', 'Content-Type': 'application/octet-stream' });
      const o = await SAIU.abrir(path.basename(full)); // o daqui ou, se faltar, o da pasta da antiga sincronização (só leitura)
      if (!o.arq) return send(res, 404, { erro: o.txt });
      return serveFile(req, res, o.arq, h);
    }

    let rel = p === '/' ? '/index.html' : p;
    const full = path.join(PUB, rel);
    if (!inside(PUB, full)) return send(res, 403, { erro: 'caminho' });
    return serveFile(req, res, full, { 'X-Frame-Options': 'SAMEORIGIN', 'X-Content-Type-Options': 'nosniff' });
  } catch (e) {
    send(res, e.status || 500, { erro: String(e.message || e) });
  }
}

// escuta só no próprio PC (127.0.0.1): ninguém da rede alcança o MyLoot
let inicializado = false;
let recuperada = false;

function falhaDoProcesso(tipo, e) {
  const erro = tipo + ': ' + (e && e.stack || e);
  if (!inicializado || SMOKE_ATUALIZACAO) {
    console.error(erro);
    process.exit(1);
  }
  logErro(erro);
}

process.on('uncaughtException', (e) => falhaDoProcesso('uncaughtException', e));
process.on('unhandledRejection', (e) => falhaDoProcesso('unhandledRejection', e));
// desligar o Mac ou o Linux, Ctrl+C ou fechar o console: sai por process.exit, e o acesso pelo celular grava que foi encerrado por completo
for (const s of ['SIGTERM', 'SIGINT', 'SIGHUP']) process.on(s, () => process.exit(0));

function conferirAbertura(server, host) {
  const req = http.get({ hostname: host, port: server.address().port, path: '/api/ping', timeout: 3000, agent: false }, (res) => {
    let corpo = '';
    res.setEncoding('utf8').on('data', (parte) => { corpo += parte; });
    res.on('end', () => {
      const versao = UPD.local(ROOT).versao;
      const ping = JSON.parse(corpo);
      if (res.statusCode !== 200 || ping.app !== 'myloot' || ping.versao !== versao) {
        throw new Error('O MyLoot não respondeu corretamente ao teste de abertura.');
      }
      server.close(() => console.log(JSON.stringify({
        app: 'myloot', abriu: true, versao, atualizador: UPD.FORMATO_ATUALIZADOR, banco: DB_VERSION,
      })));
    });
  });
  req.on('timeout', () => req.destroy(new Error('O MyLoot não respondeu ao teste de abertura.')));
  req.on('error', (e) => falhaDoProcesso('Teste de abertura', e));
}

// Escuta só no endereço local. Libera as rotas depois de carregar o banco e os pacotes.
function ouvir() {
  const host = REDE.host();
  const server = http.createServer(app);
  server.requestTimeout = 0; // backups completos e anexos podem levar mais que o limite padrão
  const ate = Date.now() + 5000;
  server.on('error', (e) => {
    if (e.code !== 'EADDRINUSE' || SMOKE_ATUALIZACAO || inicializado) {
      console.error(e);
      process.exit(1);
    }
    if (REINICIANDO && Date.now() < ate) {
      setTimeout(() => server.listen(PORT, host), 300);
      return;
    }
    console.error('A porta ' + PORT + ' já está ocupada.');
    process.exit(REVISAO_SUPERVISIONADA ? UPD.PORTA_OCUPADA : (REINICIANDO ? 1 : 0));
  });

  server.once('listening', () => {
    // Recusa o downgrade antes de criar pastas ou iniciar qualquer gravação.
    verificarBancoEm(DB);
    for (const d of [DATA, BAK, ANX]) fs.mkdirSync(d, { recursive: true });
    const { db, fresh } = readDB();
    const novos = applyPacks(db);
    if (fresh || novos) writeDB(db); else dailyBackup();
    if (!SMOKE_ATUALIZACAO) limparTrazer();

    function publicar() {
      inicializado = true;
      if (SMOKE_ATUALIZACAO) {
        conferirAbertura(server, host);
        return;
      }
      MOBILE.iniciar(); // só abre a segunda porta se a pessoa ligou
      console.log('MyLoot rodando em http://127.0.0.1:' + PORT + '  (feche esta janela para desligar)');
      setInterval(lembretesSeguro, 30000);
      setTimeout(lembretesSeguro, 5000);
    }

    if (REVISAO_SUPERVISIONADA) {
      process.once('message', (msg) => {
        if (msg?.tipo !== 'myloot-publicar') return;
        recuperada = msg.recuperada;
        publicar();
      });
      process.send('myloot-pronto');
    } else publicar();
  });
  server.listen(PORT, host);
}

ouvir();
