const normalizar = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim().replace(/\s+/g, ' ');

function lerLinhas(txt, sep, soCabecalho = false) {
  const linhas = [];
  let linha = [], campo = '', aspas = false, fechou = false;
  for (let i = 0; i < txt.length; i++) {
    const ch = txt[i];
    if (aspas) {
      if (ch !== '"') campo += ch;
      else if (txt[i + 1] === '"') { campo += ch; i++; }
      else { aspas = false; fechou = true; }
    } else if (ch === sep || ch === '\r' || ch === '\n') {
      linha.push(campo);
      campo = '';
      if (ch !== sep) {
        if (ch === '\r' && txt[i + 1] === '\n') i++;
        if (linhas.length || linha.length > 1 || linha[0].trim() || fechou) linhas.push(linha);
        if (soCabecalho && linhas.length) return linhas;
        linha = [];
      }
      fechou = false;
    } else if (ch === '"' && !campo.trim() && !fechou) { campo = ''; aspas = true; }
    else if (!fechou || ch.trim()) campo += ch;
  }
  if (aspas) throw new Error('Há um campo com aspas abertas no CSV.');
  linha.push(campo);
  if (linha.length > 1 || linha[0].trim() || fechou) linhas.push(linha);
  return linhas;
}

export const SEPARADORES = [[';', 'Ponto e vírgula (;)'], [',', 'Vírgula (,)'], ['\t', 'Tabulação']];

export function detectarSeparador(fonte) {
  let melhor = SEPARADORES[0][0], reconhecidas = -1, largura = 0;
  for (const [sep] of SEPARADORES) {
    try {
      const [cabecalho = []] = lerLinhas(fonte, sep, true);
      const n = Object.values(mapearColunas(cabecalho)).filter((i) => i >= 0).length;
      if (n > reconhecidas || (n === reconhecidas && cabecalho.length > largura)) {
        melhor = sep; reconhecidas = n; largura = cabecalho.length;
      }
    } catch (_) {}
  }
  return melhor;
}

export function parseCSV(txt, sep) {
  const fonte = String(txt).replace(/^\uFEFF/, '');
  return lerLinhas(fonte, sep || detectarSeparador(fonte));
}

const ALIASES = {
  escopo: ['escopo', 'scope', 'area', 'vida', 'perfil'],
  data: ['data', 'data do lancamento', 'data de lancamento', 'data da transacao', 'data movimento', 'vencimento', 'date', 'posting date', 'transaction date'],
  desc: ['descricao', 'historico', 'detalhe', 'descricao da transacao', 'memo', 'description', 'titulo', 'title', 'nome'],
  valor: ['valor', 'valor (r$)', 'valor da transacao', 'amount', 'montante', 'value'],
  tipo: ['tipo', 'tipo de lancamento', 'tipo de transacao', 'type', 'credit/debit'],
  cat: ['categoria', 'category'],
  client: ['cliente', 'client', 'cli'],
  forma: ['forma', 'forma de pagamento', 'payment method'],
  realizado: ['realizado', 'pago parcial', 'valor pago'],
  pago: ['situacao', 'status', 'pago', 'paid'],
  pagoEm: ['pago em', 'data de pagamento', 'paid at'],
  parc: ['parcela', 'parcelas', 'parc', 'installment'],
  obs: ['observacao', 'observacoes', 'obs', 'notas', 'notes'],
};

export function mapearColunas(headers) {
  const nomes = headers.map(normalizar);
  return Object.fromEntries(Object.entries(ALIASES).map(([k, aliases]) => [k, nomes.findIndex((h) => aliases.includes(h))]));
}

function dataISO(campo) {
  let s = String(campo ?? '').trim();
  const local = s.match(/^(\d{2})([/\-])(\d{2})\2(\d{4})$/);
  if (local) s = [local[4], local[3], local[1]].join('-');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return '';
  const d = new Date(s + 'T00:00:00Z');
  return Number.isFinite(+d) && d.toISOString().slice(0, 10) === s ? s : '';
}

function centavos(campo) {
  let s = String(campo ?? '').replace(/\s+/g, '');
  if (/^\(.*\)$/.test(s)) s = '-' + s.slice(1, -1);
  s = s.replace(/^([+-]?)(?:R\$|US\$|\$)/i, '$1');
  if (/^[+-]?\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(s)) s = s.replace(/\./g, '');
  else if (/^[+-]?\d{1,3}(,\d{3})+(\.\d{1,2})?$/.test(s)) s = s.replace(/,/g, '');
  s = s.replace(',', '.');
  const partes = /^([+-]?)(\d+)(?:\.(\d{1,2}))?$/.exec(s);
  if (!partes) return NaN;
  const n = Number(partes[2]) * 100 + Number((partes[3] || '').padEnd(2, '0'));
  return Number.isSafeInteger(n) ? (partes[1] === '-' ? -n : n) : NaN;
}

function tipoDe(v, cents) {
  const tipo = normalizar(v);
  if (['saida', 'debito', 'debit', 'd', 'despesa'].includes(tipo)) return 'saida';
  if (['entrada', 'credito', 'credit', 'c', 'receita'].includes(tipo)) return 'entrada';
  return cents < 0 ? 'saida' : 'entrada';
}

export function lerEscopo(v, padrao = 'empresa') {
  const n = normalizar(v);
  if (!n) return padrao === 'pessoal' ? 'pessoal' : 'empresa';
  if (['empresa', 'pj', 'trabalho', 'freela', 'negocio'].includes(n)) return 'empresa';
  if (['pessoal', 'casa', 'pf', 'particular'].includes(n)) return 'pessoal';
  return '';
}

const escopoF = (f) => (f && f.escopo === 'pessoal' ? 'pessoal' : 'empresa');

function realizadoCents(f) {
  if (!f || f.dispensado) return 0;
  if (Array.isArray(f.baixas)) return f.baixas.reduce((s, b) => s + Math.max(0, Math.round(Number(b?.centavos) || 0)), 0);
  return f.pago ? Math.max(0, Math.round((Number(f.valor) || 0) * 100)) : 0;
}

function faltaCents(f) {
  if (!f || f.dispensado || (f.cartaoId && !f.faturaCartaoId)) return 0;
  return Math.max(0, Math.round((Number(f.valor) || 0) * 100) - realizadoCents(f));
}

function quitadoF(f) {
  if (!f || f.dispensado || (f.cartaoId && !f.faturaCartaoId)) return false;
  const prev = Math.max(0, Math.round((Number(f.valor) || 0) * 100));
  if (Array.isArray(f.baixas)) return prev > 0 && realizadoCents(f) >= prev;
  return !!f.pago;
}

function resolverCliente(campo, clientes) {
  const bruto = String(campo ?? '').trim();
  if (!bruto || !Array.isArray(clientes) || !clientes.length) return '';
  const porId = clientes.find((c) => c && c.id === bruto);
  if (porId) return porId.id;
  const n = normalizar(bruto);
  const matches = clientes.filter((c) => c && normalizar(c.nome) === n);
  return matches.length === 1 ? matches[0].id : '';
}

const assinatura = (f, norm, comExtra = false) => {
  const base = [escopoF(f), f.data, f.tipo, Math.round(f.valor * 100), normalizar(norm(f.desc))];
  if (comExtra) { base.push(f.client || '', normalizar(f.parc || '')); }
  return JSON.stringify(base);
};

export function prepararImportacao(rows, map, existentes, valemSet, norm = normalizar, largura = Infinity, opts = {}) {
  const escopoPadrao = opts.escopoPadrao === 'pessoal' ? 'pessoal' : 'empresa';
  const clientes = Array.isArray(opts.clientes) ? opts.clientes : [];
  const validos = (Array.isArray(existentes) ? existentes : []).filter((f) => f && (!valemSet || valemSet.has(f.id)));
  const usaExtra = (map.client != null && map.client >= 0) || (map.parc != null && map.parc >= 0);

  const chaveDuplicado = (f, comExtra) => assinatura(f, norm, comExtra) + ':' + Boolean(f.pago) + ':' + Boolean(f.dispensado) + ':' + (f.realizadoCents ?? realizadoCents(f));
  const duplicados = new Map(), usados = new Set();
  for (const f of validos) {
    const ch = chaveDuplicado({ ...f, realizadoCents: realizadoCents(f) }, usaExtra);
    if (!duplicados.has(ch)) duplicados.set(ch, []);
    duplicados.get(ch).push(f);
  }
  const abertosPorEscopo = new Map();
  for (const f of validos) {
    if (quitadoF(f) || f.dispensado || (f.cartaoId && !f.faturaCartaoId) || !dataISO(f.data)) continue;
    const falta = faltaCents(f);
    if (falta <= 0) continue;
    const ch = escopoF(f) + ':' + f.tipo;
    if (!abertosPorEscopo.has(ch)) abertosPorEscopo.set(ch, []);
    abertosPorEscopo.get(ch).push(f);
  }

  const clienteBate = (it, f) => {
    if (!it.clientRaw) return true;
    if (!f.client) return true;
    return !!it.client && f.client === it.client;
  };

  let ignoradas = 0;
  const itens = rows.map((row, i) => {
    const le = (k) => (map[k] != null && map[k] >= 0 ? String(row[map[k]] ?? '').trim() : '');
    const escopo = lerEscopo(le('escopo'), escopoPadrao);
    const data = dataISO(le('data')), cents = centavos(le('valor'));
    if (row.length > largura || !escopo || !data || !Number.isSafeInteger(cents)) {
      ignoradas++;
      const erro = row.length > largura ? 'Mais colunas que no cabeçalho'
        : !escopo ? 'Escopo desconhecido'
        : !data ? 'Data inválida'
        : 'Valor inválido';
      return { linha: i + 2, classificacao: 'invalida', acao: 'pular', erro, campos: row };
    }
    const tipo = tipoDe(le('tipo'), cents);
    const situacao = normalizar(le('pago'));
    const dispensado = situacao === 'dispensado';
    const pago = !dispensado && (['recebido', 'pago', 'sim', 'true', '1', 'quitado', 'paid'].includes(situacao) || (map.pago < 0 || map.pago == null));
    const realLido = map.realizado != null && map.realizado >= 0 ? centavos(le('realizado')) : NaN;
    const realizadoCentsVal = dispensado ? 0
      : pago ? Math.abs(cents)
      : (Number.isSafeInteger(realLido) && realLido > 0 ? Math.abs(realLido) : 0);
    if (situacao.startsWith('outra versao')) {
      ignoradas++;
      return { linha: i + 2, classificacao: 'invalida', acao: 'pular', erro: 'Linha de versão alternativa exportada', campos: row };
    }
    const clientRaw = le('client');
    const client = resolverCliente(clientRaw, clientes);
    const pagoEmData = dataISO(le('pagoEm'));
    const f = {
      escopo,
      data,
      tipo,
      valor: Math.abs(cents) / 100,
      desc: le('desc'),
      cat: le('cat'),
      forma: le('forma'),
      client,
      clientRaw,
      parc: le('parc'),
      obs: le('obs'),
      dispensado,
      pago,
      realizadoCents: realizadoCentsVal,
      pagoEm: pago ? (pagoEmData || data) : (realizadoCentsVal > 0 ? (pagoEmData || data) : ''),
    };
    const identico = duplicados.get(chaveDuplicado(f, usaExtra))?.pop();
    const baixaDup = !identico && pago ? validos.find((x) =>
      !usados.has(x.id) && escopoF(x) === escopo && x.tipo === tipo && clienteBate(f, x) &&
      Array.isArray(x.baixas) && x.baixas.some((b) => b.data === (f.pagoEm || f.data) && b.centavos === Math.abs(cents)) &&
      normalizar(norm(x.desc)) === normalizar(norm(f.desc))
    ) : null;
    const dup = identico || baixaDup;
    if (dup) usados.add(dup.id);
    return { ...f, linha: i + 2, classificacao: dup ? 'duplicado' : 'novo', acao: dup ? 'pular' : 'criar', alvoId: '', candidatos: [] };
  });

  // Reserva primeiro as correspondências exatas dentro do mesmo escopo, inclusive baixas parciais.
  for (const it of itens) {
    if (!it.pago || it.dispensado || it.classificacao === 'duplicado') continue;
    const cents = Math.round(it.valor * 100);
    if (cents <= 0) continue;
    const chave = assinatura(it, norm, false);
    it.candidatos = (abertosPorEscopo.get(it.escopo + ':' + it.tipo) || [])
      .filter((f) => clienteBate(it, f))
      .map((f) => {
        const falta = faltaCents(f);
        const dias = Math.abs(Date.parse(f.data) - Date.parse(it.data)) / 86400000;
        const exatoSaldo = falta === cents;
        const igualDesc = normalizar(norm(f.desc)) === normalizar(norm(it.desc));
        const igualAssin = assinatura(f, norm, false) === chave;
        return { f, dias, falta, exatoSaldo, igualDesc, igualAssin };
      })
      .filter(({ dias, falta }) => dias <= 3 && cents <= falta)
      .sort((a, b) =>
        Number(b.igualAssin) - Number(a.igualAssin)
        || Number(b.exatoSaldo) - Number(a.exatoSaldo)
        || Number(b.igualDesc) - Number(a.igualDesc)
        || a.dias - b.dias
      )
      .map(({ f }) => f);
  }

  const pagosNovos = itens.filter((it) => it.candidatos?.length);
  for (const exato of [true, false]) {
    for (const it of pagosNovos) {
      if (it.alvoId) continue;
      const cents = Math.round(it.valor * 100);
      const livres = it.candidatos.filter((f) => !usados.has(f.id));
      if (!livres.length) continue;
      const alvo = exato
        ? livres.find((f) => assinatura(f, norm, false) === assinatura(it, norm, false) || (faltaCents(f) === cents && normalizar(norm(f.desc)) === normalizar(norm(it.desc))))
        : (livres.length === 1 || faltaCents(livres[0]) === cents ? livres[0] : null);
      if (!alvo) continue;
      usados.add(alvo.id);
      Object.assign(it, { classificacao: 'conciliar', acao: 'baixar', alvoId: alvo.id });
    }
  }
  return { itens, ignoradas };
}
