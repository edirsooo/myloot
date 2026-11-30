// Financeiro: fluxo de caixa do mês (entradas e saídas, recebido/pago e a receber/a pagar),
// contas que se repetem e parcelas, ligação com clientes, calculadora de preço e exportar CSV.
(function () {
  const { esc, $, $$ } = M;
  M.pages = M.pages || {};
  // categorias (M.FIN_CAT) e formas de pagamento (M.FORMAS) agora são da pessoa: db.finCats e db.finFormas (opcoes.js).
  // O lançamento continua guardando o NOME (f.cat, f.forma); renomear muda os lançamentos junto.
  const fin = () => M.db.fin || (M.db.fin = []);
  M.reais = (v) => (Number(v) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  const soModerno = (text) => '<span class="fin-moderno" hidden>' + text + '</span>';
  const reaisSinal = (v) => {
    const n = Number(v) || 0;
    if (n < 0) return M.reais(n);
    return (n > 0 ? soModerno('+ ') : '') + M.reais(n);
  };
  const sinalRotulo = (v) => (v > 0 ? 'positivo' : v < 0 ? 'negativo' : 'zerado');
  M.lerValor = (s) => { s = String(s || '').replace(/[^\d,.-]/g, ''); if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.'); else if (/^-?\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, ''); /* "10.000" é dez mil, não dez */ const n = parseFloat(s); return isFinite(n) ? Math.round(n * 100) / 100 : 0; };
  const mesDe = (ymd) => ymd.slice(0, 7);
  const nomeMes = (ym) => new Date(ym + '-15T12:00:00').toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
  const somaMes = (ym, n) => { const [y, m] = ym.split('-').map(Number); const d = new Date(y, m - 1 + n, 1); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'); };
  const diaNoMes = (ym, dia) => { const [y, m] = ym.split('-').map(Number); const fim = new Date(y, m, 0).getDate(); return ym + '-' + String(Math.min(dia, fim)).padStart(2, '0'); };
  let mes = null;
  const finValidos = () => {
    const ids = M.valem('fin');
    return fin().filter((f) => ids.has(f.id));
  };
  const FILTROS_FIN = [
    ['tipo', 'Tipo', () => [['entrada', 'Entradas'], ['saida', 'Saídas']]],
    ['situacao', 'Situação', () => [['pend', 'Pendentes'], ['atras', 'Atrasados'], ['pago', 'Quitados']]],
    ['cat', 'Categoria', () => valores('cat')],
    ['forma', 'Forma', () => valores('forma')],
    ['client', 'Cliente', () => [...new Set(fin().map((f) => f.client).filter(Boolean))].map((id) => [id, M.client(id)?.nome || 'Cliente indisponível'])],
  ];
  const valores = (k) => [...new Set(fin().map((f) => f[k]).filter(Boolean))].sort().map((v) => [v, v]);
  const filtrosSalvos = () => Array.isArray(M.db.settings.finFiltros) ? M.db.settings.finFiltros : [];
  const toque = 'min-height:44px;min-width:44px;max-width:100%;white-space:normal;overflow-wrap:anywhere';
  const opcoes = (L, atual) => L.map(([id, label]) => `<option value="${esc(id)}" ${id === atual ? 'selected' : ''}>${esc(label)}</option>`).join('');
  let selecao = {}, modoFin = 'mes', todoCliente = false;

  function passaFiltro(f, hoje) {
    const { tipo, situacao, cat, forma, client } = selecao;
    return (!tipo || f.tipo === tipo) && (!cat || f.cat === cat) && (!forma || f.forma === forma) &&
      (!client || f.client === client) && (!situacao || (
        situacao === 'pago' ? f.pago : !f.pago && (situacao !== 'atras' || f.data < hoje)
      ));
  }

  function filtrosHTML() {
    return `<div class="toolbar" style="flex-wrap:wrap">${FILTROS_FIN.map(([k, nome, lista]) => {
      const atual = selecao[k] || '';
      const valores = lista();
      if (atual && !valores.some(([id]) => id === atual)) valores.push([atual, k === 'client' ? 'Cliente indisponível' : atual]);
      return `<label style="min-width:0;max-width:100%">${nome}<br><select data-fin-filtro="${k}" style="${toque}">${opcoes([['', 'Todos'], ...valores], atual)}</select></label>`;
    }).join('')}
      <button class="btn ghost" id="fSalvarFiltro" style="${toque}">${M.uiIc('filtro', '💾', { size: 16 })} Salvar filtro</button>
      <button class="btn ghost" data-limpa="1" style="${toque}">Limpar filtros</button></div>
      <div class="toolbar fin-fsalvos" style="flex-wrap:wrap">${filtrosSalvos().map((f) => `<span style="display:inline-flex;max-width:100%">
        <button class="btn ghost" data-aplicar-filtro="${esc(f.id)}" style="${toque}">${esc(f.nome)}</button>
        <button class="btn ghost" data-remover-filtro="${esc(f.id)}" style="${toque}" aria-label="Remover filtro ${esc(f.nome)}">✕</button>
      </span>`).join('')}</div>`;
  }

  function painelVencimentos(L, hoje, linha) {
    const dia = (s) => Date.parse(s) / 86400000;
    const grupos = [
      ['🔥 Atrasados', []], ['📌 Vence hoje', []], ['📆 Próximos 7 dias', []],
      ['🗓️ Próximos 30 dias (8 a 30)', []], ['🔮 Depois', []], ['✅ Quitados', []],
    ];
    for (const f of L) {
      const d = dia(f.data) - dia(hoje);
      const pos = f.pago ? 5 : d < 0 ? 0 : d === 0 ? 1 : d <= 7 ? 2 : d <= 30 ? 3 : 4;
      grupos[pos][1].push(f);
    }
    grupos[5][1].sort((a, b) => (b.pagoEm || b.data).localeCompare(a.pagoEm || a.data));
    return grupos.filter(([, itens]) => itens.length).map(([nome, itens]) =>
      `<section class="fin-venc-grp"><h4>${nome}</h4>${itens.map(linha).join('')}</section>`).join('');
  }

  function salvarFiltro() {
    const m = M.modal(`<div class="modal-h"><h2>Salvar filtro</h2><button class="icon-btn" id="fFiltroX" style="${toque}" aria-label="Fechar">✕</button></div>
      <form id="fFiltroForm" class="modal-b"><div class="fld"><label for="fFiltroNome">Nome do filtro</label><input id="fFiltroNome" maxlength="50" required></div><button class="btn" style="${toque}">Salvar</button></form>`, { small: true });
    $('#fFiltroX', m).onclick = M.closeModal;
    $('#fFiltroForm', m).onsubmit = (e) => {
      e.preventDefault();
      const nome = $('#fFiltroNome', m).value.trim();
      if (!nome) return M.falta($('#fFiltroNome', m), 'Dê um nome ao filtro');
      const filtro = Object.fromEntries(FILTROS_FIN.map(([k]) => [k, selecao[k] || '']));
      M.db.settings.finFiltros = [...filtrosSalvos(), { ...filtro, id: M.uid(), nome, modo: modoFin, todoCliente }];
      M.save(); M.closeModal(); M.render();
    };
  }

  // ----- séries: a conta fixa (todo mês) e as parcelas guardam o mesmo `serie` em cada lançamento -----
  const serieDe = (f) => { const v = M.valem('fin'); return f.serie && v.has(f.id) ? fin().filter((x) => x.serie === f.serie && v.has(x.id)).sort((a, b) => a.data.localeCompare(b.data)) : []; }; // só as versões que valem
  const proximos = (f) => serieDe(f).filter((x) => x.id !== f.id && x.data >= f.data); // os que vêm depois deste
  const mmAAAA = (ymd) => esc(ymd.slice(5, 7) + '/' + ymd.slice(0, 4));
  const eProx = (n) => (n > 1 ? `os próximos ${n}` : 'o próximo');
  // `oc` (mês da série): a qual mês da conta este lançamento pertence, mesmo que o vencimento mude. Junto com `serie`, é a referência que diz que o
  // lançamento de um computador e o do outro são o mesmo (juntar.js). O de antes dela vale pelo mês do vencimento.
  const ocDe = (x) => (/^\d{4}-\d\d$/.test(x.oc || '') ? x.oc : mesDe(x.data));
  // cria mais n meses depois do último da conta fixa, iguais a ele e ainda não pagos; devolve a data do novo último
  M.finRenovar = (f, n) => {
    const S = serieDe(f), ult = S[S.length - 1]; if (!ult) return '';
    // dia do vencimento: o mais comum da série (mês curto encolhe o dia 31, e um lançamento movido à mão não muda a regra)
    const vezes = {}; S.forEach((x) => { const d = +x.data.slice(8); vezes[d] = (vezes[d] || 0) + 1; });
    const dia = +Object.keys(vezes).sort((a, b) => vezes[b] - vezes[a] || b - a)[0], ym = S.map(ocDe).sort().pop();
    let fim = ult.data;
    for (let i = 1; i <= (n || 12); i++) { const oc = somaMes(ym, i); fim = diaNoMes(oc, dia); fin().push(Object.assign(VERSOES.tira(Object.assign({}, ult)), { id: M.uid(), data: fim, oc, pago: false, pagoEm: '', parc: '' })); }
    return fim;
  };

  // lançamento em duas versões (veio de outro computador com conteúdo diferente): as duas aparecem, e só a que vale soma
  M.finResumo = (T) => {
    const vale = M.valem('fin'), L = T.filter((f) => vale.has(f.id));
    const r = { rec: 0, pag: 0, aRec: 0, aPag: 0 };
    L.forEach((f) => {
      const k = f.tipo === 'entrada' ? (f.pago ? 'rec' : 'aRec') : (f.pago ? 'pag' : 'aPag');
      r[k] += Math.round(f.valor * 100);
    });
    r.saldo = r.rec - r.pag; r.prev = r.rec + r.aRec - r.pag - r.aPag;
    return Object.fromEntries(Object.entries(r).map(([k, cents]) => [k, cents / 100]));
  };
  M.finHoje = () => { const h = M.today(), v = M.valem('fin'); return fin().filter((f) => !f.pago && v.has(f.id) && f.data <= h); };

  M.pages.fin = () => {
    if (!mes) mes = mesDe(M.today());
    const v = $('#view'), hoje = M.today();
    const venc = modoFin === 'venc', cliF = M.client(selecao.client);
    const idsValidos = new Set(finValidos().map((f) => f.id));
    const ordenar = (a, b) => a.data.localeCompare(b.data) || a.tipo.localeCompare(b.tipo);
    const doMes = fin().filter((f) => mesDe(f.data) === mes && idsValidos.has(f.id)).sort(ordenar);
    const base = venc || todoCliente ? fin().slice().sort(ordenar) : fin().filter((f) => mesDe(f.data) === mes).sort(ordenar);
    const L = base.filter((f) => passaFiltro(f, hoje));
    const validos = L.filter((f) => idsValidos.has(f.id));
    const R = M.finResumo(venc ? validos : doMes);
    const atras = finValidos().filter((f) => !f.pago && f.data < hoje && mesDe(f.data) < mes);
    const atrasado = M.finResumo(validos.filter((f) => !f.pago && f.data < hoje));
    // 6 meses para o gráfico: em cada mês, o que já aconteceu (cor cheia) e o que ainda é previsão (riscado)
    const meses = Array.from({ length: 6 }, (_, i) => somaMes(mes, i - 5));
    const graf = meses.map((m) => Object.assign({ m }, M.finResumo(finValidos().filter((f) => mesDe(f.data) === m))));
    const max = Math.max(1, ...graf.map((g) => Math.max(g.rec + g.aRec, g.pag + g.aPag)));
    const curto = (n) => n >= 1000 ? (n / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + ' mil' : String(Math.round(n));
    const col = (cls, feito, prev) => { const t = Math.max(0, feito + prev); return `<span class="fc ${cls}" style="height:${(t / max) * 100}%"><i class="p" style="flex:${t ? (prev / t) * 100 : 0} 1 0"></i><i class="r" style="flex:${t ? (feito / t) * 100 : 0} 1 0"></i></span>`; };
    // saídas por categoria: as pagas mostram para onde o dinheiro foi; as pendentes ficam à parte, como previsão
    const porCat = (pago) => { const o = {}; doMes.filter((f) => f.tipo === 'saida' && idsValidos.has(f.id) && !!f.pago === pago).forEach((f) => { o[f.cat || 'Outros'] = (o[f.cat || 'Outros'] || 0) + f.valor; }); return Object.entries(o).sort((a, b) => b[1] - a[1]); };
    const barras = (cs, cls) => { const tot = cs.reduce((s, c) => s + c[1], 0) || 1; return cs.map(([c, val]) => `<div class="quest"><span>${esc(c)}</span><div class="bar"><i class="${cls}" style="width:${(val / tot) * 100}%"></i></div><small style="width:auto">${M.reais(val)}</small></div>`).join(''); };
    const catsP = porCat(true), catsA = porCat(false);
    const vazio = '<div class="empty" style="padding:30px"><h3>Nenhum lançamento neste recorte</h3></div>';
    const linha = (f) => {
      const cli = f.client ? M.client(f.client) : null, late = !f.pago && f.data < hoje && idsValidos.has(f.id), pg = f.tipo === 'entrada' ? 'Recebido' : 'Pago', nome = f.desc || (f.tipo === 'entrada' ? 'Entrada' : 'Saída');
      return `<div class="fin-row ${f.pago ? 'ok' : ''} ${late ? 'late' : ''}" data-f="${esc(f.id)}"><label class="fin-alvo-pago"><input type="checkbox" ${f.pago ? 'checked' : ''} title="${pg}" aria-label="${pg}: ${esc(nome)}"></label>
              <span class="fd">${esc(f.data.slice(8) + '/' + f.data.slice(5, 7) + (venc || todoCliente ? '/' + f.data.slice(2, 4) : ''))}</span><span class="fx"><b>${esc(nome)}</b><small>${idsValidos.has(f.id) ? '' : '🔀 Não entra nos totais · '}${esc(f.cat || '')}${f.forma ? ' · ' + esc(f.forma) : ''}${cli ? ` · ${M.uiIc('cliente', '👤', { size: 13 })} ${esc(cli.nome)}` : ''}${f.parc ? ' · parcela ' + esc(f.parc) : ''}${f.serie && !f.parc ? ` · ${M.uiIc('repetir', '🔁', { size: 13 })} conta fixa` : ''}${late ? ' · <i>atrasado</i>' : ''}</small>${venc && cli && (cli.whats || cli.proxAcao) ? `<button class="btn ghost" data-fin-cliente="${esc(cli.id)}" style="${toque};align-self:flex-start">Abrir cliente</button>` : ''}</span>
              <span class="fv ${f.tipo === 'entrada' ? 'pos' : 'neg'}">${f.tipo === 'entrada' ? '+' : '−'} ${M.reais(f.valor)}</span></div>`;
    };
    const totAtras = atras.reduce((s, f) => s + (f.tipo === 'entrada' ? f.valor : -f.valor), 0);
    v.innerHTML = `
      <div class="cal-h fin-h" style="flex-wrap:wrap"><button class="btn ghost" id="fModo" style="${toque}" aria-pressed="${venc}">${venc ? M.uiIc('cal', '📅', { size: 16 }) + ' Por mês' : M.uiIc('relogio', '⏰', { size: 16 }) + ' Por vencimento'}</button><button class="icon-btn" id="fp" ${venc ? "hidden" : ""} aria-label="Mês anterior">${M.uiIc('seta-esq', '‹', { size: 16 })}</button><h3>${venc ? "Por vencimento" : nomeMes(mes)}</h3><button class="icon-btn" id="fn" ${venc ? "hidden" : ""} aria-label="Próximo mês">${M.uiIc('seta-dir', '›', { size: 16 })}</button><button class="btn ghost sm" id="fh" ${venc ? "hidden" : ""}>Hoje</button>
        <button class="btn sm fin-e" id="fAddE">${M.uiIc('entrada', '＋', { size: 15 })} Entrada</button><button class="btn sm fin-s" id="fAddS">${M.uiIc('saida', '−', { size: 15 })} Saída</button>
        <span class="grow" style="flex:1"></span>
        ${M.opcBtn('finCats', 'Categorias')}${M.opcBtn('finFormas', 'Formas')}<button class="btn ghost sm" id="fCalc">${M.uiIc('calculadora', '🧮', { size: 15 })} Calcular preço</button><button class="btn ghost" id="fCsvImp" style="${toque}">${M.uiIc('subir', '⬆️', { size: 16 })} Importar CSV</button><input type="file" accept=".csv,text/csv" id="fCsvArq" hidden><a class="btn ghost sm" id="fCsv" href="#">${M.uiIc('baixar', '⬇️', { size: 15 })} Planilha (CSV)</a></div>
      ${!venc && atras.length ? `<div class="fin-alerta">${M.uiIc('alerta', '⚠️', { size: 16 })} ${atras.length} conta${atras.length > 1 ? 's' : ''} de meses anteriores ainda em aberto (${reaisSinal(totAtras)}). <a data-atras="1">ver</a></div>` : ''}
      ${venc ? `<div class="fin-resumo">${[["A receber em atraso", atrasado.aRec], ["A pagar em atraso", atrasado.aPag], ["A receber pendente", R.aRec], ["A pagar pendente", R.aPag], ["Saldo previsto", R.prev]].map(([nome, total]) => `<div class="stat"><span class="fr-t">${nome}</span><b>${M.reais(total)}</b></div>`).join("")}</div>` : `<div class="fin-resumo">
        <div class="stat fr-saldo"><span class="fr-t">${M.uiIc('fin', '💰', { size: 15 })} Saldo do mês ${M.hint('Recebido menos pago, só o que já aconteceu.')}</span><b class="${R.saldo >= 0 ? 'pos' : 'neg'}">${reaisSinal(R.saldo)}</b><small>recebido menos pago${soModerno(' · ' + sinalRotulo(R.saldo))}</small></div>
        <div class="stat fr-grupo"><span class="fr-t">${M.uiIc('entrada', '⬇️', { size: 15 })} Entradas</span><div class="fr-par"><div><small>Recebido</small><b class="pos">${soModerno('+ ')}${M.reais(R.rec)}</b></div><div><small>A receber</small><b>${M.reais(R.aRec)}</b></div></div></div>
        <div class="stat fr-grupo"><span class="fr-t">${M.uiIc('saida', '⬆️', { size: 15 })} Saídas</span><div class="fr-par"><div><small>Pago</small><b class="neg">${soModerno('− ')}${M.reais(R.pag)}</b></div><div><small>A pagar</small><b>${M.reais(R.aPag)}</b></div></div></div>
        <div class="stat fr-prev"><span class="fr-t">${M.uiIc('cal', '📅', { size: 15 })} Previsão do mês ${M.hint('Como o mês fecha se tudo o que está previsto for recebido e pago.')}</span><b class="${R.prev >= 0 ? 'pos' : 'neg'}">${reaisSinal(R.prev)}</b>${soModerno('<small>saldo previsto ' + sinalRotulo(R.prev) + '</small>')}</div>
      </div>`}
      <div class="fin-grid" style="${venc ? 'grid-template-columns:minmax(0,1fr)' : ''}">
        <div class="panel ${todoCliente && !venc ? 'fin-ano' : ''}" style="min-width:0"><h4>${M.uiIc('lista', '📒', { size: 16 })} Lançamentos</h4>
          ${todoCliente && cliF && !venc ? `<div class="fin-filtro">Todos os meses de ${esc(cliF.nome)}</div>` : ''}
          ${filtrosHTML()}
          ${!L.length ? vazio : venc ? painelVencimentos(L, hoje, linha) : L.map(linha).join('')}
        </div>
        ${venc ? '' : `        <div style="display:flex;flex-direction:column;gap:16px">
          <div class="panel"><h4>${M.uiIc('tabela', '📊', { size: 16 })} Últimos 6 meses ${M.hint('Cor cheia: o que já foi recebido ou pago. Riscado: o que ainda é previsão (a receber ou a pagar).')}</h4><div class="fin-gw"><div class="fin-eixo"><span>${curto(max)}</span><span>${curto(max / 2)}</span><span>0</span></div><div class="fin-graf">${graf.map((g) => `<div class="fg" title="${nomeMes(g.m)}: recebido ${M.reais(g.rec)} · a receber ${M.reais(g.aRec)} · pago ${M.reais(g.pag)} · a pagar ${M.reais(g.aPag)}"><div class="fb">${col('e', g.rec, g.aRec)}${col('s', g.pag, g.aPag)}</div><small>${new Date(g.m + '-15T12:00:00').toLocaleDateString('pt-BR', { month: 'short' }).replace('.', '')}</small></div>`).join('')}</div></div>
            <div class="g-leg" style="margin-top:8px"><span><i style="background:var(--green)"></i>Recebido</span><span><i class="fin-prev-e"></i>A receber (previsto)</span><span><i style="background:var(--red)"></i>Pago</span><span><i class="fin-prev-s"></i>A pagar (previsto)</span></div></div>
          <div class="panel"><h4>${M.uiIc('fin', '🧾', { size: 16 })} Para onde foi o dinheiro ${M.hint('Só as saídas já pagas neste mês. O que ainda não foi pago aparece separado, como previsão.')}</h4>${catsP.length ? barras(catsP, 'fq-pago') : '<small style="color:var(--faint)">Nenhuma saída paga neste mês ainda.</small>'}
            ${catsA.length ? `<h4 class="fin-sub">${M.uiIc('cal', '📅', { size: 15 })} Ainda a pagar (previsto)</h4>${barras(catsA, 'fq-prev')}` : ''}</div>
        </div>`}
      </div>`;
    const go = (n) => { mes = somaMes(mes, n); M.render(); };
    $('#fp').onclick = () => go(-1); $('#fn').onclick = () => go(1); $('#fh').onclick = () => { mes = mesDe(M.today()); M.render(); };
    $('#fAddE').onclick = () => M.finEditar({ tipo: 'entrada', data: venc || mes === mesDe(hoje) ? hoje : mes + '-01' });
    $('#fAddS').onclick = () => M.finEditar({ tipo: 'saida', data: venc || mes === mesDe(hoje) ? hoje : mes + '-01' });
    $('#fCalc').onclick = () => M.calcPreco();
    $('#fCsv').onclick = (e) => { e.preventDefault(); csv(); };
    $('#fModo').onclick = () => { modoFin = venc ? 'mes' : 'venc'; M.render(); };
    $('#fSalvarFiltro').onclick = salvarFiltro;
    $('#fCsvImp').onclick = () => $('#fCsvArq').click();
    $('#fCsvArq').onchange = (e) => {
      const arq = e.target.files[0];
      e.target.value = '';
      if (arq) importarCSV(arq);
    };
    $$('[data-fin-filtro]', v).forEach((i) => {
      i.onchange = () => {
        selecao[i.dataset.finFiltro] = i.value;
        if (i.dataset.finFiltro === 'client') todoCliente = false;
        M.render();
      };
    });
    v.onclick = (e) => {
      if (e.target.closest('[data-limpa]')) { selecao = {}; todoCliente = false; return M.render(); }
      if (e.target.closest('[data-atras]')) { modoFin = 'venc'; selecao = { situacao: 'atras' }; todoCliente = false; return M.render(); }
      const aplicar = e.target.closest('[data-aplicar-filtro]');
      const remover = e.target.closest('[data-remover-filtro]');
      if (aplicar) {
        const f = filtrosSalvos().find((x) => x.id === aplicar.dataset.aplicarFiltro);
        if (!f) return;
        selecao = Object.fromEntries(FILTROS_FIN.map(([k]) => [k, f[k] || '']));
        modoFin = f.modo === 'venc' ? 'venc' : 'mes';
        todoCliente = !!f.todoCliente;
        return M.render();
      }
      if (remover) {
        M.db.settings.finFiltros = filtrosSalvos().filter((x) => x.id !== remover.dataset.removerFiltro);
        M.save(); return M.render();
      }
      const cliente = e.target.closest('[data-fin-cliente]');
      if (cliente) return M.openClient(cliente.dataset.finCliente);
      const row = e.target.closest('.fin-row'); if (!row) return;
      const f = fin().find((x) => x.id === row.dataset.f); if (!f) return;
      if (e.target.type === 'checkbox') return M.finPago(f, e.target.checked);
      if (!e.target.closest('.fin-alvo-pago')) M.finEditar(f);
    };
  };

  M.finPago = (f, on) => {
    f.pago = on; f.pagoEm = on ? M.today() : '';
    M.save(); SFX.play(on ? (f.tipo === 'entrada' ? 'coin' : 'click') : 'undo');
    if (on && f.tipo === 'entrada') FX.burst(null, null, 24, 5);
    M.render();
  };

  // ----- lançar / editar -----
  // A janela mexe numa cópia: o lançamento guardado só muda no Salvar (fechar sem salvar não altera nada).
  // `volta` devolve o que estava digitado quando a pessoa cancela uma pergunta (apagar ou mudar a série) e a janela reabre.
  const SERIE_CAMPOS = ['tipo', 'desc', 'valor', 'cat', 'forma', 'client', 'obs']; // o que pode valer também para os próximos da série
  M.finEditar = (o, volta) => {
    const novo = !o.id, orig = o;
    const f = Object.assign({ id: M.uid(), tipo: 'entrada', desc: '', valor: 0, data: M.today(), pago: false, pagoEm: '', cat: '', client: '', forma: '', serie: '', parc: '', obs: '' }, o, volta && volta.f);
    const C = M.db.clients || [];
    const rot = () => (f.tipo === 'entrada' ? ['Data / vencimento', 'Já recebi'] : ['Vencimento', 'Já paguei']);
    // linha que explica a série: até quando a conta fixa está prevista (com o botão de renovar) ou qual parcela é esta
    const serieHTML = () => {
      const S = novo ? [] : serieDe(orig); if (!S.length) return '';
      const ult = S[S.length - 1].data;
      if (orig.parc) { const [a, b] = String(orig.parc).split('/'); return `<div class="fin-serie" id="fse"><span>${M.uiIc('fin', '💳', { size: 15 })} <b>Parcela ${esc(a)} de ${esc(b || a)}</b> · a última vence em ${mmAAAA(ult)}</span></div>`; }
      return `<div class="fin-serie" id="fse"><span>${M.uiIc('repetir', '🔁', { size: 15 })} <b>Conta fixa: prevista até ${mmAAAA(ult)}</b></span><button type="button" class="btn ghost sm" id="fren" style="flex:none">${M.uiIc('novo', '＋', { size: 14 })} Renovar por mais 12 meses</button><small>Para pular um mês, apague só o lançamento daquele mês (Apagar e depois “Apagar só este”).</small></div>`;
    };
    // em duas versões: diz se esta é a que conta e deixa trocar. A outra continua guardada e aparece na lista com 🔀
    const versaoHTML = () => {
      if (novo) return '';
      const V = VERSOES.grupo(fin(), orig), conta = M.conta('fin', orig);
      if (V.length < 2 && conta) return '';
      const outras = V.filter((x) => x.id !== orig.id).map((x) => `${M.reais(x.valor)} em ${esc(x.data.split('-').reverse().join('/'))}, ${x.pago ? (x.tipo === 'entrada' ? 'recebido' : 'pago') : 'em aberto'}`).join('; ');
      return `<div class="fin-serie" id="fTrz"><span>${conta ? '🔀 <b>Este lançamento tem outra versão.</b> Esta é a que conta; a outra fica guardada e não entra nas contas, para não somar duas vezes.' : V.length < 2 ? '🔀 <b>Veio do outro computador</b>, e o daqui está na Lixeira. Não entra nas contas.' : '🔀 <b>Esta é a outra versão do mesmo lançamento.</b> Ela não entra nas contas, para não somar duas vezes.'}${outras ? ' A outra: ' + outras + '.' : ''}</span>${conta && !V.some((x) => x.trazido) ? '' : `<button type="button" class="btn ghost sm" id="fTrzOk">${conta ? 'Manter esta' : V.length < 2 ? 'Passar a contar' : 'Contar esta no lugar da outra'}</button>`}</div>`;
    };
    const m = M.modal(`<div class="modal-h"><h2>${novo ? 'Novo lançamento' : 'Editar lançamento'}</h2><button class="icon-btn" id="x" title="Fechar (Esc)" aria-label="Fechar">${M.uiIc('fechar', '✕', { size: 16 })}</button></div><div class="modal-b">
      <div class="seg fin-tipo" id="ft"><button data-t="entrada" class="${f.tipo === 'entrada' ? 'on' : ''}">${M.uiIc('entrada', '＋', { size: 15 })} Entrada</button><button data-t="saida" class="${f.tipo === 'saida' ? 'on' : ''}">${M.uiIc('saida', '−', { size: 15 })} Saída</button></div>
      ${serieHTML()}
      ${versaoHTML()}
      <div class="com-mic"><input type="text" id="fd" placeholder="Descrição (ex.: Mensalidade Padaria, Adobe, DAS do MEI)" value="${esc(f.desc)}">${M.micBtn('#fd')}</div>
      <div class="row"><div class="fld"><label>Valor (R$)</label><input type="text" id="fv" inputmode="decimal" placeholder="0,00" value="${f.valor ? String(Number(f.valor).toFixed(2)).replace('.', ',') : ''}"></div>
        <div class="fld"><label id="fdtL">${rot()[0]}</label><input type="date" id="fdt" value="${M.dia(f.data)}"></div></div>
      <div class="row"><div class="fld"><label>Categoria</label><select id="fc"></select></div><div class="fld"><label>Forma</label><select id="ffo"><option value="">—</option>${(f.forma && !M.FORMAS.includes(f.forma) ? [f.forma].concat(M.FORMAS) : M.FORMAS).map((x) => `<option ${x === f.forma ? 'selected' : ''}>${esc(x)}</option>`).join('')}</select></div></div>
      ${C.length ? `<div class="fld"><label>Cliente</label><select id="fcl"><option value="">— nenhum —</option>${C.map((c) => `<option value="${esc(c.id)}" ${c.id === f.client ? 'selected' : ''}>${esc(c.nome || 'Sem nome')}</option>`).join('')}</select></div>` : ''}
      ${novo ? `<div class="row"><div class="fld"><label>Repetir ${M.hint('Todo mês: cria os próximos 12 meses (bom para mensalidades e contas fixas); depois dá para renovar por mais 12 abrindo qualquer um deles. Para pular um mês, apague só o lançamento daquele mês. Parcelado: você coloca o valor total e ele divide em parcelas mensais.')}</label><select id="fr"><option value="">Não repete</option><option value="mes">Todo mês (12 meses)</option><option value="parc">Parcelado</option></select></div><div class="fld" id="fnp" hidden><label>Nº de parcelas</label><input type="number" id="fpn" min="2" max="48" value="3"></div></div>` : ''}
      <div class="cfg-row" style="border:0;padding:0"><span class="l" id="fpgL">${rot()[1]}</span>${M.sw('fpg', f.pago)}</div>
      <textarea id="fo" placeholder="Observação (opcional)" style="min-height:50px;font-family:var(--f)">${esc(f.obs || '')}</textarea>
      <div class="row" style="justify-content:space-between">${novo ? '<span></span>' : `<button class="btn danger" id="fdel" style="flex:none">${M.uiIc('apagar', '🗑️', { size: 15 })} Apagar</button>`}<button class="btn" id="fok" style="flex:none">${novo ? M.uiIc('novo', '＋', { size: 15 }) + ' Adicionar' : M.uiIc('check', '✔', { size: 15 }) + ' Salvar'}</button></div></div>`, { small: true, onClose: volta?.onClose });
    const catDe = { [f.tipo]: f.cat }; // categoria escolhida em cada tipo: trocar Entrada/Saída e destrocar não perde a escolha
    const cats = () => { const sel = catDe[f.tipo] || '', L = M.FIN_CAT[f.tipo]; $('#fc', m).innerHTML = (sel && !L.includes(sel) ? [sel].concat(L) : L).map((c) => `<option ${c === sel ? 'selected' : ''}>${esc(c)}</option>`).join(''); };
    cats();
    // o que está na janela agora (sem conferir nada)
    const le = () => { const x = { tipo: f.tipo, desc: $('#fd', m).value.trim(), valor: M.lerValor($('#fv', m).value), data: $('#fdt', m).value || M.today(), cat: $('#fc', m).value, forma: $('#ffo', m).value, pago: $('#fpg', m).checked, obs: $('#fo', m).value.trim() }; if ($('#fcl', m)) x.client = $('#fcl', m).value; return x; };
    const ini = (volta && volta.ini) || le(); // como a janela abriu: é a referência para saber o que a pessoa mudou
    const mexeu = () => $('#fd', m).dispatchEvent(new Event('change', { bubbles: true })); // conta como alteração para o aviso de "você não salvou"
    if (volta?.f) { const a = le(); if (Object.keys(ini).some((k) => a[k] !== ini[k])) mexeu(); }
    $('#x', m).onclick = () => { M.closeModal(); if (!volta?.onClose && M.cliAberto) M.openClient(M.cliAberto); };
    $('#fd', m).focus();
    $('#ft', m).onclick = (e) => {
      const b = e.target.closest('[data-t]'); if (!b || b.dataset.t === f.tipo) return;
      catDe[f.tipo] = $('#fc', m).value; f.tipo = b.dataset.t; // só na cópia: vale de verdade ao salvar
      $$('#ft button', m).forEach((x) => x.classList.toggle('on', x === b)); cats();
      $('#fdtL', m).textContent = rot()[0]; $('#fpgL', m).textContent = rot()[1]; mexeu();
    };
    if ($('#fr', m)) $('#fr', m).onchange = (e) => { $('#fnp', m).hidden = e.target.value !== 'parc'; };
    const ligaSerie = () => {
      const b = $('#fren', m); if (!b) return;
      b.onclick = () => { const ate = M.finRenovar(orig, 12); if (!ate) return; M.save(); SFX.play('pop'); M.render(); $('#fse', m).outerHTML = serieHTML(); ligaSerie(); M.toast(`🔁 Conta fixa renovada até ${mmAAAA(ate)}`); };
    };
    ligaSerie();
    const fecha = () => { M.closeModal(); M.render(); if (!volta?.onClose && M.cliAberto) M.openClient(M.cliAberto); };
    const ok = async () => {
      const x = le();
      if (!(x.valor > 0)) return M.falta($('#fv', m), $('#fv', m).value.trim() ? '💰 O valor precisa ser maior que zero' : '💰 Coloque o valor primeiro');
      if (novo) {
        Object.assign(f, x); f.pagoEm = f.pago ? (f.pagoEm || M.today()) : '';
        const rep = $('#fr', m) ? $('#fr', m).value : '';
        const n = rep === 'mes' ? 12 : rep === 'parc' ? Math.max(2, Math.min(48, Math.trunc(+$('#fpn', m).value) || 2)) : 1;
        const serie = n > 1 ? M.uid() : '', dia = +f.data.slice(8), ym = mesDe(f.data);
        const total = Math.round(f.valor * 100), cadaCentavos = rep === 'parc' ? Math.floor(total / n) : total;
        const cada = cadaCentavos / 100;
        if (!(cada > 0)) return M.falta($('#fpn', m), '💳 O valor é pequeno demais para tantas parcelas');
        let fim = f.data;
        for (let i = 0; i < n; i++) {
          fim = i ? diaNoMes(somaMes(ym, i), dia) : f.data;
          fin().push(Object.assign({}, f, { valor: rep === 'parc' && i === n - 1 ? (total - cadaCentavos * (n - 1)) / 100 : cada, id: i ? M.uid() : f.id, serie, oc: somaMes(mesDe(f.data), i), data: fim, pago: i ? false : f.pago, pagoEm: i ? '' : f.pagoEm, parc: rep === 'parc' ? `${i + 1}/${n}` : '' }));
        }
        M.save(); SFX.play('pop'); fecha();
        if (n > 1) M.toast(rep === 'mes' ? `🔁 Conta fixa lançada até ${mmAAAA(fim)}` : `💳 ${n} parcelas de ${M.reais(cada)}`);
        return;
      }
      // lançamento de série que tem próximos: o que mudou vale só para este ou também para os que vêm depois?
      const px = proximos(orig), mud = SERIE_CAMPOS.filter((k) => k in x && x[k] !== ini[k]);
      let todos = false;
      if (px.length && mud.length) {
        const r = await M.escolha(`Este lançamento faz parte de ${orig.parc ? 'um parcelamento' : 'uma conta fixa'}. A mudança vale só para este ou também para ${eProx(px.length)}?`, [{ k: 'um', t: '✔ Mudar só este' }, { k: 'todos', t: `✔ Mudar este e ${eProx(px.length)}` }], 'Mudar a série?');
        if (!r) return M.finEditar(orig, { ...volta, f: x, ini }); // Cancelar: volta para a janela com o que estava digitado, sem gravar nada
        todos = r === 'todos';
      }
      const real = fin().find((y) => y.id === orig.id) || orig; // o lançamento como está no banco agora (a sincronia pode ter trocado o objeto)
      if (real.serie && !real.parc && !real.oc && x.data !== real.data) real.oc = mesDe(real.data); // o vencimento muda; o mês da série, não
      Object.assign(real, x); real.pagoEm = x.pago ? (real.pagoEm || M.today()) : '';
      if (todos) px.forEach((p) => mud.forEach((k) => { p[k] = x[k]; }));
      M.save(); SFX.play('pop'); fecha();
      if (todos) M.toast(`✔ Mudou este e ${eProx(px.length)}`);
    };
    if ($('#fTrzOk', m)) $('#fTrzOk', m).onclick = () => { M.closeModal(); M.versaoVale('fin', fin().find((y) => y.id === orig.id) || orig); };
    $('#fok', m).onclick = ok; $('#fv', m).onkeydown = (e) => { if (e.key === 'Enter') ok(); };
    if ($('#fdel', m)) $('#fdel', m).onclick = async () => {
      const px = proximos(orig); let alvo = [orig];
      if (px.length) {
        const x = le();
        const r = await M.escolha(`Este lançamento faz parte de ${orig.parc ? 'um parcelamento' : 'uma conta fixa'}. ${orig.parc ? '' : 'Para pular só este mês, apague só este. '}O que for apagado vai para a Lixeira.`, [{ k: 'um', t: '🗑️ Apagar só este', perigo: true }, { k: 'todos', t: `🗑️ Apagar este e ${eProx(px.length)}`, perigo: true }], 'Apagar da série?');
        if (!r) return M.finEditar(orig, { ...volta, f: x, ini }); // Cancelar não apaga nada
        if (r === 'todos') alvo = [orig].concat(px);
      }
      alvo.forEach((x) => M.paraLixeira('fin', x));
      M.save(); SFX.play('trash'); M.closeModal(); M.render();
      M.toast(`🗑️ ${alvo.length > 1 ? alvo.length + ' lançamentos' : 'Lançamento'} para a lixeira`);
    };
  };

  // ----- calculadora de preço (valor da hora e do projeto) -----
  M.calcPreco = () => {
    const s = M.db.settings, c = Object.assign({ pro: 3000, custos: 500, imp: 6, res: 10, h: 6, d: 5, f: 4, horas: 10 }, s.calc || {});
    const m = M.modal(`<div class="modal-h"><h2>${M.uiIc('calculadora', '🧮')} Quanto cobrar</h2><button class="icon-btn" id="x" aria-label="Fechar">${M.uiIc('fechar', '✕', { size: 16 })}</button></div><div class="modal-b">
      <div class="row"><div class="fld"><label>Quanto quer ganhar por mês (R$)</label><input type="text" inputmode="decimal" data-k="pro" value="${esc(c.pro)}"></div><div class="fld"><label>Custos fixos do trabalho (R$/mês) ${M.hint('Ferramentas, internet, luz, equipamento dividido por mês, contador…')}</label><input type="text" inputmode="decimal" data-k="custos" value="${esc(c.custos)}"></div></div>
      <div class="row"><div class="fld"><label>Horas de trabalho por dia</label><input type="number" data-k="h" value="${esc(c.h)}" min="1" max="16"></div><div class="fld"><label>Dias por semana</label><input type="number" data-k="d" value="${esc(c.d)}" min="1" max="7"></div><div class="fld"><label>Semanas de folga por ano</label><input type="number" data-k="f" value="${esc(c.f)}" min="0" max="20"></div></div>
      <div class="row"><div class="fld"><label>Impostos e taxas (%) ${M.hint('Ex.: MEI paga um valor fixo (coloque 0 e some o DAS nos custos); Simples começa perto de 6%; maquininha/plataforma 3 a 5%.')}</label><input type="number" data-k="imp" value="${esc(c.imp)}" min="0" max="60"></div><div class="fld"><label>Reserva para imprevistos (%)</label><input type="number" data-k="res" value="${esc(c.res)}" min="0" max="100"></div></div>
      <div class="calc-res" id="cr"></div>
      <div class="row" style="align-items:flex-end"><div class="fld"><label>Horas estimadas de um projeto</label><input type="number" data-k="horas" value="${esc(c.horas)}" min="1"></div><div class="calc-proj" id="cp"></div></div>
      <small style="color:var(--dim)">Conte tudo: reuniões, criação, ajustes, mensagens e entrega. Na dúvida, some 20%.</small></div>`, { small: true });
    $('#x', m).onclick = M.closeModal;
    const calc = () => {
      $$('[data-k]', m).forEach((i) => { c[i.dataset.k] = i.type === 'number' ? +i.value || 0 : M.lerValor(i.value); });
      s.calc = c; M.save();
      const horasMes = (c.h * c.d * Math.max(1, 52 - c.f)) / 12;
      const hora = ((c.pro + c.custos) / Math.max(1, horasMes)) / Math.max(0.05, 1 - c.imp / 100) * (1 + c.res / 100);
      $('#cr', m).innerHTML = `<div><small>Você trabalha</small><b>${Math.round(horasMes)} h/mês</b></div><div><small>Sua hora vale</small><b class="pos">${M.reais(hora)}</b></div><div><small>Dia de trabalho</small><b>${M.reais(hora * c.h)}</b></div>`;
      $('#cp', m).innerHTML = `<small>Preço do projeto</small><b class="pos">${M.reais(hora * c.horas)}</b>`;
    };
    m.oninput = calc; calc();
  };

  async function importarCSV(arq) {
    try {
      if (arq.size > 5 * 1024 * 1024) throw new Error('Escolha um CSV de até 5 MB.');
      const csv = await import('/fin_csv.mjs');
      const bytes = await arq.arrayBuffer();
      let texto;
      try { texto = new TextDecoder('utf-8', { fatal: true }).decode(bytes); }
      catch (_) { texto = new TextDecoder('windows-1252').decode(bytes); }
      previaCSV(csv, texto);
    } catch (e) { M.toast('⚠️ ' + e.message); }
  }

  function previaCSV(csv, texto) {
    let map, rows, headers;
    const separador = csv.detectarSeparador(texto.replace(/^\uFEFF/, ''));
    const campos = [['data', 'Data'], ['desc', 'Descrição'], ['valor', 'Valor'], ['tipo', 'Tipo'],
      ['cat', 'Categoria'], ['forma', 'Forma'], ['pago', 'Situação'], ['pagoEm', 'Pago em']];
    const m = M.modal(`<div class="modal-h"><h2>Prévia da importação CSV</h2><button id="csvX" class="icon-btn" style="${toque}" aria-label="Fechar">✕</button></div>
      <div class="modal-b fin-csv-prev">
        <label>Separador <select id="csvSep" style="${toque}">${opcoes(csv.SEPARADORES, separador)}</select></label>
        <details id="csvMap"><summary style="padding:12px 0;cursor:pointer">Mapear colunas</summary><div id="csvCampos" class="toolbar" style="flex-wrap:wrap"></div></details>
        <p id="csvResumo" aria-live="polite"></p>
        <div id="csvLinhas" style="max-height:44vh;overflow:auto;overflow-wrap:anywhere"></div>
        <button class="btn" id="csvAplicar" style="${toque};margin-top:12px">✔ Aplicar importação</button>
      </div>`);
    const rotulos = { novo: 'Novo', conciliar: 'Conciliação sugerida', duplicado: 'Duplicado' };
    let itens = [], ignoradas = 0;
    const resumir = () => {
      const contar = (a) => itens.filter((it) => it.acao === a).length;
      $('#csvResumo', m).textContent = `${contar('criar')} novos · ${contar('baixar')} para dar baixa · ${itens.filter((it) => it.classificacao === 'duplicado' && it.acao === 'pular').length} duplicados pulados · ${ignoradas} ignoradas`;
      $('#csvAplicar', m).disabled = !contar('criar') && !contar('baixar');
    };
    function atualizar() {
      ({ itens, ignoradas } = csv.prepararImportacao(rows, map, fin(), new Set(finValidos().map((f) => f.id)), M.norm, headers.length));
      const mapeado = map.data >= 0 && map.valor >= 0;
      $('#csvMap', m).open ||= !mapeado;
      $('#csvLinhas', m).innerHTML = (mapeado ? '' : '<p>Escolha as colunas de data e valor para continuar.</p>') + itens.map((it, i) => {
        if (it.erro) return `<div class="panel" style="margin-bottom:6px">
          <b>Linha ${it.linha} · ${esc(it.erro)}</b><div>${esc(it.campos.join(' · '))}</div></div>`;
        const op = [['pular', 'Pular'], ['criar', 'Criar lançamento']];
        for (const f of it.candidatos) op.push(['baixar:' + f.id, 'Dar baixa · ' + f.data + ' · ' + (f.desc || 'Sem descrição')]);
        return `<div class="panel" style="margin-bottom:6px">
          <div><b>${esc(it.desc || 'Sem descrição')}</b> · ${M.reais(it.valor)} · ${it.tipo === 'saida' ? 'Saída' : 'Entrada'}</div>
          <small>Linha ${it.linha} · ${esc(it.data)} · ${rotulos[it.classificacao]}</small>
          <div><select data-csv-item="${i}" aria-label="Ação para a linha ${it.linha}" style="${toque}">
            ${opcoes(op, it.acao === 'baixar' ? 'baixar:' + it.alvoId : it.acao)}</select></div>
        </div>`;
      }).join('');
      resumir();
    }
    $('#csvX', m).onclick = M.closeModal;
    const escolherSeparador = () => {
      $('#csvCampos', m).innerHTML = '';
      try {
        [headers, ...rows] = csv.parseCSV(texto, $('#csvSep', m).value);
        if (!headers || !rows.length) throw new Error('O CSV precisa ter cabeçalho e pelo menos uma linha.');
      } catch (e) {
        itens = []; ignoradas = 0; resumir();
        $('#csvLinhas', m).textContent = e.message;
        return;
      }
      map = csv.mapearColunas(headers);
      const lista = headers.map((s, i) => [String(i), s || 'Coluna ' + (i + 1)]);
      $('#csvCampos', m).innerHTML = campos.map(([k, nome]) =>
        `<label style="max-width:100%">${nome}<br><select data-csv-map="${k}" style="${toque}">
          ${opcoes([['-1', 'Sem coluna'], ...lista], String(map[k]))}</select></label>`).join('');
      $$('[data-csv-map]', m).forEach((i) => { i.onchange = () => { map[i.dataset.csvMap] = +i.value; atualizar(); }; });
      atualizar();
    };
    $('#csvSep', m).onchange = escolherSeparador;
    $('#csvLinhas', m).onchange = (e) => {
      const s = e.target.closest('[data-csv-item]');
      if (!s) return;
      const it = itens[+s.dataset.csvItem];
      const [acao, id] = s.value.split(':');
      it.acao = acao; it.alvoId = id || '';
      resumir();
    };
    $('#csvAplicar', m).onclick = () => {
      const validos = new Map(finValidos().map((f) => [f.id, f]));
      const baixar = itens.filter((it) => it.acao === 'baixar');
      const criar = itens.filter((it) => it.acao === 'criar');
      const usados = new Set();
      for (const it of baixar) {
        const f = validos.get(it.alvoId);
        if (!f || f.pago || f.tipo !== it.tipo || Math.round(f.valor * 100) !== Math.round(it.valor * 100)
          || Math.abs(Date.parse(f.data) - Date.parse(it.data)) > 3 * 86400000) {
          return M.toast('⚠️ Um lançamento mudou. Confira a prévia novamente.');
        }
        if (usados.has(f.id)) return M.toast('⚠️ Duas linhas apontam para o mesmo lançamento. Confira as ações.');
        usados.add(f.id);
      }
      if (!criar.length && !baixar.length) return;
      for (const it of criar) {
        const { data, tipo, valor, desc, cat, forma, pago, pagoEm } = it;
        fin().push({ id: M.uid(), data, tipo, valor, desc, cat, forma, pago, pagoEm, client: '', serie: '', parc: '', obs: '' });
      }
      for (const it of baixar) {
        const f = validos.get(it.alvoId);
        f.pago = true; f.pagoEm = it.pagoEm;
      }
      M.save(); M.closeModal(); M.render();
      M.toast(`✅ ${criar.length} lançamentos criados · ${baixar.length} baixas`);
    };
    escolherSeparador();
  }

  // ----- planilha (CSV abre no Excel e no Google Planilhas) -----
  function csv() {
    const L = fin().filter((f) => mesDe(f.data) === mes).sort((a, b) => a.data.localeCompare(b.data));
    const q = (s) => '"' + String(s == null ? '' : s).replace(/"/g, '""') + '"', vale = M.valem('fin');
    const linhas = [['Data', 'Tipo', 'Descrição', 'Categoria', 'Cliente', 'Forma', 'Valor', 'Situação', 'Pago em', 'Parcela', 'Observação'].map(q).join(';')];
    // a versão que não vale sai na planilha com a coluna Valor vazia (o valor dela vai na Situação): a soma da coluna bate com a tela
    const val = (f) => (f.tipo === 'entrada' ? f.valor : -f.valor).toFixed(2).replace('.', ',');
    L.forEach((f) => linhas.push([f.data.split('-').reverse().join('/'), f.tipo === 'entrada' ? 'Entrada' : 'Saída', f.desc, f.cat, f.client && M.client(f.client) ? M.client(f.client).nome : '', f.forma,
      vale.has(f.id) ? val(f) : '', vale.has(f.id) ? (f.pago ? (f.tipo === 'entrada' ? 'Recebido' : 'Pago') : 'Pendente') : 'Outra versão (não conta): ' + val(f), f.pagoEm ? M.diaOrd(f.pagoEm).split('-').reverse().join('/') : '', f.parc, f.obs].map(q).join(';')));
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['﻿' + linhas.join('\r\n')], { type: 'text/csv;charset=utf-8' }));
    a.download = `myloot-financeiro-${mes}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    M.toast('⬇️ Planilha baixada');
  }

  // ----- dentro da ficha do cliente -----
  // mostra o que está pendente (o mais antigo em cima) e os 2 últimos já pagos, para dar para desmarcar um engano ali mesmo
  M.finDoCliente = (c) => {
    const L = fin().filter((f) => f.client === c.id), hoje = M.today(), vale = M.valem('fin');
    const rec = L.filter((f) => f.tipo === 'entrada' && f.pago && vale.has(f.id)).reduce((s, f) => s + f.valor, 0);
    const aRec = L.filter((f) => f.tipo === 'entrada' && !f.pago && vale.has(f.id)).reduce((s, f) => s + f.valor, 0);
    const pend = L.filter((f) => !f.pago).sort((a, b) => a.data.localeCompare(b.data));
    const pagos = L.filter((f) => f.pago).sort((a, b) => String(b.pagoEm || b.data).localeCompare(String(a.pagoEm || a.data)));
    const linha = (f) => {
      const ent = f.tipo === 'entrada', late = !f.pago && f.data < hoje && vale.has(f.id), nome = f.desc || (ent ? 'Entrada' : 'Saída'), marca = ent ? 'Marcar como recebido' : 'Marcar como pago';
      return `<div class="fin-row mini-row cli-fin ${f.pago ? 'ok' : ''} ${late ? 'late' : ''}" data-fin="${esc(f.id)}" title="Abrir este lançamento"><input type="checkbox" ${f.pago ? 'checked' : ''} title="${marca}" aria-label="${marca}: ${esc(nome)}">
        <span class="fd">${esc(f.data.slice(8) + '/' + f.data.slice(5, 7) + '/' + f.data.slice(2, 4))}</span><span class="fx"><b>${esc(nome)}</b><small>${f.pago ? (ent ? 'recebido' : 'pago') : late ? '<i>atrasado</i>' : ent ? 'a receber' : 'a pagar'}${vale.has(f.id) ? '' : ' · 🔀 outra versão, não conta'}${f.parc ? ' · parcela ' + esc(f.parc) : ''}${f.serie && !f.parc ? ` · ${M.uiIc('repetir', '🔁', { size: 13 })} conta fixa` : ''}</small></span><span class="fv ${ent ? 'pos' : 'neg'}">${soModerno(ent ? '+ ' : '− ')}${M.reais(f.valor)}</span></div>`;
    };
    return `<div class="fld fin-ano"><label>${M.uiIc('fin', '💰', { size: 15 })} Financeiro do cliente ${M.hint('Clique num lançamento para abrir e corrigir. Marque a caixinha quando receber ou pagar.')}</label>
      <div class="mini" style="margin-bottom:8px"><div class="pos">${soModerno('+ ')}${M.reais(rec)}<small>já recebido</small></div><div>${M.reais(aRec)}<small>a receber</small></div></div>
      ${pend.slice(0, 4).concat(pagos.slice(0, 2)).map(linha).join('') || '<small style="color:var(--faint)">Nenhum lançamento ainda.</small>'}
      <div class="row" style="margin-top:8px;gap:8px"><button class="btn sm ghost" id="cFin" style="flex:none">${M.uiIc('novo', '＋', { size: 14 })} Adicionar recebimento</button>${L.length ? `<button class="btn sm ghost" id="cFinTodos" style="flex:none">${M.uiIc('lista', '📒', { size: 14 })} Ver todos os lançamentos deste cliente (${L.length})</button>` : ''}</div></div>`;
  };
  // liga os cliques dessa parte da ficha; o clientes.js chama a cada vez que redesenha a ficha
  M.finClienteLiga = (m, c, redesenha) => {
    // recebimento pela ficha: já como recebido hoje e com descrição e valor da última entrada desse cliente
    if ($('#cFin', m)) $('#cFin', m).onclick = () => {
      const ult = (M.db.fin || []).filter((f) => f.client === c.id && f.tipo === 'entrada').sort((x, y) => (y.data || '').localeCompare(x.data || ''))[0];
      M.finEditar({ tipo: 'entrada', client: c.id, desc: ult ? ult.desc : 'Pagamento ' + (c.nome || ''), cat: ult ? ult.cat : 'Serviço / cliente', valor: ult ? ult.valor : 0, forma: ult ? ult.forma : '', pago: true, pagoEm: M.today(), data: M.today() });
    };
    if ($('#cFinTodos', m)) $('#cFinTodos', m).onclick = () => M.finVerCliente(c.id);
    $$('[data-fin]', m).forEach((row) => {
      row.onclick = (e) => {
        const f = fin().find((x) => x.id === row.dataset.fin); if (!f) return;
        if (e.target.type !== 'checkbox') return M.finEditar(f); // fechar a janela do lançamento volta para a ficha
        M.finPago(f, e.target.checked); redesenha();
      };
    });
  };
  // abre o Financeiro mostrando só os lançamentos de um cliente, de todos os meses
  M.finVerCliente = (id) => { selecao = { client: id }; todoCliente = true; modoFin = 'mes'; M.go('fin'); };
})();
