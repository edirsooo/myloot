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
  data: ['data', 'data do lancamento', 'data de lancamento', 'data da transacao', 'data movimento', 'vencimento', 'date', 'posting date', 'transaction date'],
  desc: ['descricao', 'historico', 'detalhe', 'descricao da transacao', 'memo', 'description', 'titulo', 'title', 'nome'],
  valor: ['valor', 'valor (r$)', 'valor da transacao', 'amount', 'montante', 'value'],
  tipo: ['tipo', 'tipo de lancamento', 'tipo de transacao', 'type', 'credit/debit'],
  cat: ['categoria', 'category'],
  forma: ['forma', 'forma de pagamento', 'payment method'],
  pago: ['situacao', 'status', 'pago', 'paid'],
  pagoEm: ['pago em', 'data de pagamento', 'paid at'],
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

const assinatura = (f, norm) => JSON.stringify([f.data, f.tipo, Math.round(f.valor * 100), normalizar(norm(f.desc))]);

export function prepararImportacao(rows, map, existentes, valemSet, norm = normalizar, largura = Infinity) {
  const chaveDuplicado = (f) => assinatura(f, norm) + ':' + Boolean(f.pago);
  const duplicados = new Map(), usados = new Set();
  for (const f of existentes) {
    const chave = chaveDuplicado(f);
    if (!duplicados.has(chave)) duplicados.set(chave, []);
    duplicados.get(chave).push(f);
  }
  const abertos = new Map();
  for (const f of existentes) {
    if (f.pago || !valemSet.has(f.id) || !dataISO(f.data)) continue;
    const chave = f.tipo + ':' + Math.round(f.valor * 100);
    if (!abertos.has(chave)) abertos.set(chave, []);
    abertos.get(chave).push(f);
  }
  let ignoradas = 0;
  const itens = rows.map((row, i) => {
    const le = (k) => String(row[map[k]] ?? '').trim();
    const data = dataISO(le('data')), cents = centavos(le('valor'));
    if (row.length > largura || !data || !Number.isSafeInteger(cents)) {
      ignoradas++;
      const erro = row.length > largura ? 'Mais colunas que no cabeçalho' : !data ? 'Data inválida' : 'Valor inválido';
      return { linha: i + 2, classificacao: 'invalida', acao: 'pular', erro, campos: row };
    }
    const tipo = tipoDe(le('tipo'), cents);
    const situacao = normalizar(le('pago'));
    const pago = ['recebido', 'pago', 'sim', 'true', '1', 'quitado', 'paid'].includes(situacao) || (map.pago < 0 || map.pago == null);
    const f = { data, tipo, valor: Math.abs(cents) / 100, desc: le('desc'), cat: le('cat'), forma: le('forma'), pago, pagoEm: pago ? dataISO(le('pagoEm')) || data : '' };
    const identico = duplicados.get(chaveDuplicado(f))?.pop();
    if (identico) usados.add(identico.id);
    return { ...f, linha: i + 2, classificacao: identico ? 'duplicado' : 'novo', acao: identico ? 'pular' : 'criar', alvoId: '', candidatos: [] };
  });

  // Reserva primeiro as correspondências exatas, inclusive as contas ainda em aberto da própria planilha.
  for (const it of itens) {
    if (!it.pago || it.classificacao === 'duplicado') continue;
    const chave = assinatura(it, norm);
    it.candidatos = (abertos.get(it.tipo + ':' + Math.round(it.valor * 100)) || [])
      .map((f) => ({ f, dias: Math.abs(Date.parse(f.data) - Date.parse(it.data)) / 86400000,
        igual: assinatura(f, norm) === chave }))
      .filter(({ dias }) => dias <= 3)
      .sort((a, b) => Number(b.igual) - Number(a.igual) || a.dias - b.dias)
      .map(({ f }) => f);
  }
  const pagosNovos = itens.filter((it) => it.candidatos?.length);
  // Uma sugestão aproximada não pode tomar a conta que bate com outra linha.
  for (const exato of [true, false]) {
    for (const it of pagosNovos) {
      if (it.alvoId) continue;
      const alvo = it.candidatos.find((f) => !usados.has(f.id) && (!exato || assinatura(f, norm) === assinatura(it, norm)));
      if (!alvo) continue;
      usados.add(alvo.id);
      Object.assign(it, { classificacao: 'conciliar', acao: 'baixar', alvoId: alvo.id });
    }
  }
  return { itens, ignoradas };
}
