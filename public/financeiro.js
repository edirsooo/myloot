// Financeiro: fluxo de caixa por escopo (Empresa, Pessoal e Visão Geral), baixas parciais,
// retiradas Empresa -> Pessoal, cartões com fatura derivada, séries/parcelas, ligação com clientes e CSV.
(function () {
  const { esc, $, $$ } = M;
  M.pages = M.pages || {};
  const FC = FIN_CALC;
  const fin = () => M.db.fin || (M.db.fin = []);
  const cartoes = () => M.db.cartoes || (M.db.cartoes = []);
  M.reais = (v) => (Number(v) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  const soModerno = (text) => '<span class="fin-moderno" hidden>' + text + '</span>';
  const reaisSinal = (v) => {
    const n = Number(v) || 0;
    if (n < 0) return M.reais(n);
    return (n > 0 ? soModerno('+ ') : '') + M.reais(n);
  };
  const sinalRotulo = (v) => (v > 0 ? 'positivo' : v < 0 ? 'negativo' : 'zerado');
  M.lerValor = (s) => { s = String(s || '').replace(/[^\d,.-]/g, ''); if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.'); else if (/^-?\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, ''); const n = parseFloat(s); return isFinite(n) ? Math.round(n * 100) / 100 : 0; };
  const { mesDe, somaMes, diaNoMes } = FC;
  const nomeMes = (ym) => new Date(ym + '-15T12:00:00').toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
  const fmtDM = (ymd) => (ymd && ymd.length >= 10 ? ymd.slice(8, 10) + '/' + ymd.slice(5, 7) + '/' + ymd.slice(0, 4) : String(ymd || ''));
  let mes = null;
  const finValidos = () => {
    const ids = M.valem('fin');
    return fin().filter((f) => ids.has(f.id));
  };

  let selecao = {}, modoFin = 'mes', todoCliente = false, visao = 'empresa', filtrosAbertos = false;
  const ehMod = () => typeof document !== 'undefined' && document.documentElement?.dataset?.visual === 'modern';
  const escopoNovoPadrao = () => (visao === 'pessoal' ? 'pessoal' : 'empresa');

  const valores = (k, listaBase) => [...new Set((listaBase || fin()).map((f) => f[k]).filter(Boolean))].sort().map((v) => [v, v]);
  const FILTROS_FIN = [
    ['tipo', 'Tipo', () => [['entrada', 'Entradas'], ['saida', 'Saídas']]],
    ['situacao', 'Situação', () => [['pend', 'Em aberto / Parcial'], ['parcial', 'Só parciais'], ['atras', 'Atrasados'], ['pago', 'Quitados'], ['na_fatura', 'Na fatura'], ['dispensado', 'Dispensados']]],
    ['cat', 'Categoria', (L) => valores('cat', L)],
    ['forma', 'Forma', (L) => valores('forma', L)],
    ['client', 'Cliente', (L) => [...new Set((L || fin()).map((f) => f.client).filter(Boolean))].map((id) => [id, M.client(id)?.nome || 'Cliente indisponível'])],
  ];
  const filtrosSalvos = () => Array.isArray(M.db.settings.finFiltros) ? M.db.settings.finFiltros : [];
  const toque = 'min-height:44px;min-width:44px;max-width:100%';
  const toqueQuebra = 'min-height:44px;min-width:44px;max-width:100%;white-space:normal;overflow-wrap:break-word';
  const capMes = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : '');
  const opcoes = (L, atual) => L.map(([id, label]) => `<option value="${esc(id)}" ${id === atual ? 'selected' : ''}>${esc(label)}</option>`).join('');

  M.finEscopo = (f) => FC.escopoDe(f);
  M.finRealizado = (f) => FC.realizadoCentavos(f) / 100;
  M.finFalta = (f) => FC.faltaCentavos(f) / 100;
  M.finVisao = (v) => { if (['empresa', 'pessoal', 'geral'].includes(v)) visao = v; };

  function sincronizarFaturas() {
    const ids = M.valem('fin');
    const validos = fin().filter((f) => ids.has(f.id));
    const grupos = new Map();
    for (const f of validos) {
      if (FC.ehCompraCartao(f) && !f.dispensado && f.faturaMes) {
        const ch = f.cartaoId + '|' + f.faturaMes;
        if (!grupos.has(ch)) grupos.set(ch, []);
        grupos.get(ch).push(f);
      }
    }
    const faturas = new Map();
    for (const f of validos) {
      if (FC.ehFaturaCartao(f) && f.faturaMes) {
        const ch = f.faturaCartaoId + '|' + f.faturaMes;
        if (!faturas.has(ch)) faturas.set(ch, []);
        faturas.get(ch).push(f);
      }
    }
    const chaves = new Set([...grupos.keys(), ...faturas.keys()]);
    for (const ch of chaves) {
      const [cartaoId, faturaMes] = ch.split('|');
      const compras = grupos.get(ch) || [];
      const card = cartoes().find((c) => c.id === cartaoId);
      const listaInv = faturas.get(ch) || [];
      // Se dois aparelhos criaram faturas automáticas separadas para o mesmo cartão/mês, consolida em uma só.
      let inv = listaInv.find((x) => !x.autoFatura) || listaInv[0] || null;
      if (listaInv.length > 1 && inv) {
        for (const extra of listaInv) {
          if (extra === inv || !extra.autoFatura) continue;
          if (Array.isArray(extra.baixas) && extra.baixas.length) {
            for (const b of extra.baixas) {
              if (!Array.isArray(inv.baixas) || !inv.baixas.some((x) => x.id === b.id)) {
                FC.registrarBaixa(inv, b, M.uid);
              }
            }
          } else if (!Array.isArray(extra.baixas) && extra.pago) {
            FC.definirQuitacao(inv, true, extra.pagoEm || extra.data, M.uid);
          }
          const idx = fin().indexOf(extra);
          if (idx >= 0) fin().splice(idx, 1);
        }
      }
      if (compras.length > 0) {
        const somaCents = compras.reduce((s, x) => s + FC.previstoCentavos(x), 0);
        const valor = somaCents / 100;
        const data = diaNoMes(faturaMes, card ? card.vencimento : 10);
        const escopo = card ? (card.escopo === 'empresa' ? 'empresa' : 'pessoal') : FC.escopoDe(compras[0]);
        if (!inv) {
          const detId = ('fat-' + cartaoId + '-' + faturaMes).replace(/[^\w.:-]/g, '_').slice(0, 100);
          const idNovo = fin().some((x) => x.id === detId) ? M.uid() : detId;
          fin().push({
            id: idNovo,
            escopo,
            tipo: 'saida',
            desc: `Fatura ${card ? card.nome : 'Cartão'} (${faturaMes.slice(5)}/${faturaMes.slice(0, 4)})`,
            valor,
            data,
            pago: false,
            pagoEm: '',
            cat: 'Cartão de crédito',
            client: '',
            forma: 'Cartão',
            serie: '',
            parc: '',
            obs: '',
            faturaCartaoId: cartaoId,
            faturaMes,
            autoFatura: true,
          });
        } else {
          inv.valor = valor;
          if (card) {
            inv.escopo = escopo;
            inv.desc = `Fatura ${card.nome} (${faturaMes.slice(5)}/${faturaMes.slice(0, 4)})`;
          }
          if (Array.isArray(inv.baixas)) FC.recalcularPago(inv);
        }
      } else if (inv && inv.autoFatura && FC.realizadoCentavos(inv) === 0) {
        const idx = fin().indexOf(inv);
        if (idx >= 0) fin().splice(idx, 1);
      }
    }
  }

  function passaFiltro(f, hoje, vis = visao) {
    const { tipo, situacao, cat, forma, client } = selecao;
    const tp = FC.tipoNaVisao(f, vis);
    const est = FC.estadoDe(f, hoje, vis);
    return (!tipo || tp === tipo)
      && (!cat || f.cat === cat)
      && (!forma || f.forma === forma)
      && (!client || f.client === client)
      && (!situacao || (
        situacao === 'pago' ? est.codigo === 'quitado'
        : situacao === 'parcial' ? est.codigo === 'parcial'
        : situacao === 'atras' ? est.atrasado
        : situacao === 'dispensado' ? est.codigo === 'dispensado'
        : situacao === 'na_fatura' ? est.codigo === 'na_fatura'
        : (est.codigo === 'aberto' || est.codigo === 'parcial' || est.codigo === 'atrasado')
      ));
  }

  function filtrosHTML(listaBase) {
    const salvos = filtrosSalvos();
    return `<div class="fin-filtros-wrap">
      <div class="fin-filtros-grid">${FILTROS_FIN.map(([k, nome, lista]) => {
        const atual = selecao[k] || '';
        const vals = lista(listaBase);
        if (atual && !vals.some(([id]) => id === atual)) vals.push([atual, k === 'client' ? 'Cliente indisponível' : atual]);
        return `<label class="fin-flt-campo"><span>${nome}</span><select data-fin-filtro="${k}">${opcoes([['', 'Todos'], ...vals], atual)}</select></label>`;
      }).join('')}</div>
      <div class="fin-filtros-acoes">
        <button type="button" class="btn ghost sm" id="fSalvarFiltro">${M.uiIc('filtro', '💾', { size: 15 })} Salvar filtro</button>
        <button type="button" class="btn ghost sm" data-limpa="1">Limpar filtros</button>
      </div>
    </div>
    ${salvos.length ? `<div class="toolbar fin-fsalvos">${salvos.map((f) => `<span class="fin-fsalvo">
      <button type="button" class="btn ghost sm" data-aplicar-filtro="${esc(f.id)}">${esc(f.nome)}</button>
      <button type="button" class="btn ghost sm" data-remover-filtro="${esc(f.id)}" aria-label="Remover filtro ${esc(f.nome)}">✕</button>
    </span>`).join('')}</div>` : ''}`;
  }

  function painelVencimentos(L, hoje, linha) {
    const dia = (s) => Date.parse(s) / 86400000;
    const grupos = [
      ['🔥 Atrasados', []], ['📌 Vence hoje', []], ['📆 Próximos 7 dias', []],
      ['🗓️ Próximos 30 dias (8 a 30)', []], ['🔮 Depois', []], ['✅ Quitados', []], ['💳 Na fatura / Dispensados', []],
    ];
    for (const f of L) {
      const est = FC.estadoDe(f, hoje, visao);
      if (est.codigo === 'na_fatura' || est.codigo === 'dispensado') { grupos[6][1].push(f); continue; }
      const d = dia(f.data) - dia(hoje);
      const pos = est.codigo === 'quitado' ? 5 : d < 0 ? 0 : d === 0 ? 1 : d <= 7 ? 2 : d <= 30 ? 3 : 4;
      grupos[pos][1].push(f);
    }
    grupos[5][1].sort((a, b) => (b.pagoEm || b.data).localeCompare(a.pagoEm || a.data));
    return grupos.filter(([, itens]) => itens.length).map(([nome, itens]) =>
      `<section class="fin-venc-grp"><h4>${nome}</h4>${itens.map(linha).join('')}</section>`).join('');
  }

  function salvarFiltro() {
    const m = M.modal(`<div class="modal-h"><h2>Salvar filtro</h2><button class="icon-btn" id="fFiltroX" style="${toque}" aria-label="Fechar">✕</button></div>
      <form id="fFiltroForm" class="modal-b"><div class="fld"><label for="fFiltroNome">Nome do filtro</label><input type="text" id="fFiltroNome" maxlength="50" required></div><button class="btn" style="${toque}">Salvar</button></form>`, { small: true });
    $('#fFiltroX', m).onclick = M.closeModal;
    $('#fFiltroForm', m).onsubmit = (e) => {
      e.preventDefault();
      const nome = $('#fFiltroNome', m).value.trim();
      if (!nome) return M.falta($('#fFiltroNome', m), 'Dê um nome ao filtro');
      const filtro = Object.fromEntries(FILTROS_FIN.map(([k]) => [k, selecao[k] || '']));
      M.db.settings.finFiltros = [...filtrosSalvos(), { ...filtro, id: M.uid(), nome, modo: modoFin, todoCliente, visao }];
      M.save(); M.closeModal(); M.render();
    };
  }

  // ----- séries: a conta fixa (todo mês) e as parcelas guardam o mesmo `serie` em cada lançamento -----
  const serieDe = (f) => { const v = M.valem('fin'); return f.serie && v.has(f.id) ? fin().filter((x) => x.serie === f.serie && FC.escopoDe(x) === FC.escopoDe(f) && v.has(x.id)).sort((a, b) => a.data.localeCompare(b.data)) : []; };
  const proximos = (f) => serieDe(f).filter((x) => x.id !== f.id && x.data >= f.data);
  const mmAAAA = (ymd) => esc(ymd.slice(5, 7) + '/' + ymd.slice(0, 4));
  const eProx = (n) => (n > 1 ? `os próximos ${n}` : 'o próximo');
  const ocDe = (x) => (/^\d{4}-\d\d$/.test(x.oc || '') ? x.oc : mesDe(x.data));

  M.finRenovar = (f, n) => {
    const S = serieDe(f), ult = S[S.length - 1]; if (!ult) return '';
    const vezes = {}; S.forEach((x) => { const d = +x.data.slice(8); vezes[d] = (vezes[d] || 0) + 1; });
    const dia = +Object.keys(vezes).sort((a, b) => vezes[b] - vezes[a] || b - a)[0], ym = S.map(ocDe).sort().pop();
    const card = ult.cartaoId ? cartoes().find((c) => c.id === ult.cartaoId) : null;
    const fatBase = ult.faturaMes || (card ? FC.faturaMesDe(ult.data, card.fechamento, card.vencimento) : '');
    let fim = ult.data;
    for (let i = 1; i <= (n || 12); i++) {
      const oc = somaMes(ym, i);
      fim = diaNoMes(oc, dia);
      const copia = Object.assign(VERSOES.tira(Object.assign({}, ult)), { id: M.uid(), data: fim, oc, pago: false, pagoEm: '', parc: '' });
      delete copia.baixas; delete copia.baixasDel; delete copia.dispensado;
      if (ult.cartaoId && fatBase) copia.faturaMes = somaMes(fatBase, i);
      fin().push(copia);
    }
    if (ult.cartaoId) sincronizarFaturas();
    return fim;
  };

  // Mantém assinatura de 6 chaves de M.finResumo para compatibilidade total com código e testes antigos.
  M.finResumo = (T, opts) => {
    const r = FC.resumo(T, { visao: (opts && opts.visao) || 'geral', valemSet: M.valem('fin') });
    return { rec: r.rec, pag: r.pag, aRec: r.aRec, aPag: r.aPag, saldo: r.saldo, prev: r.prev };
  };
  M.finResumoDetalhado = (T, opts) => FC.resumo(T, { visao: (opts && opts.visao) || visao, valemSet: M.valem('fin') });
  M.finHoje = () => { const h = M.today(); return finValidos().filter((f) => FC.emAberto(f) && f.data <= h); };

  M.pages.fin = () => {
    if (!mes) mes = mesDe(M.today());
    sincronizarFaturas();
    const v = $('#view'), hoje = M.today();
    const venc = modoFin === 'venc', cliF = M.client(selecao.client);
    const idsValidos = new Set(finValidos().map((f) => f.id));
    const ordenar = (a, b) => a.data.localeCompare(b.data) || a.tipo.localeCompare(b.tipo);
    const noEscopo = fin().filter((f) => FC.visivelNoEscopo(f, visao));
    const noEscopoValidos = noEscopo.filter((f) => idsValidos.has(f.id));
    const doMes = noEscopoValidos.filter((f) => mesDe(f.data) === mes).sort(ordenar);
    const base = venc || todoCliente ? noEscopo.slice().sort(ordenar) : noEscopo.filter((f) => mesDe(f.data) === mes).sort(ordenar);
    const L = base.filter((f) => passaFiltro(f, hoje, visao));
    const validos = L.filter((f) => idsValidos.has(f.id));
    const R = M.finResumoDetalhado(venc ? validos : doMes, { visao });
    const atras = noEscopoValidos.filter((f) => FC.emAberto(f) && f.data < hoje && mesDe(f.data) < mes);
    const atrasado = M.finResumoDetalhado(validos.filter((f) => FC.emAberto(f) && f.data < hoje), { visao });

    // Cobertura da casa (Empresa -> Pessoal)
    const retMes = finValidos().filter((f) => mesDe(f.data) === mes && FC.ehRetirada(f) && !f.dispensado);
    const retRealMes = retMes.reduce((s, f) => s + FC.realizadoCentavos(f), 0) / 100;
    const retPrevMes = retMes.reduce((s, f) => s + FC.previstoCentavos(f), 0) / 100;
    const entPropriasPessoalPrev = finValidos()
      .filter((f) => mesDe(f.data) === mes && FC.escopoDe(f) === 'pessoal' && !FC.ehRetirada(f) && f.tipo === 'entrada' && FC.movimentaCaixa(f))
      .reduce((s, f) => s + FC.previstoCentavos(f), 0) / 100;
    const pessoalMesR = M.finResumoDetalhado(finValidos().filter((f) => mesDe(f.data) === mes && FC.visivelNoEscopo(f, 'pessoal')), { visao: 'pessoal' });
    const paraCobrir = Math.max(0, Math.round((pessoalMesR.prevSai - entPropriasPessoalPrev) * 100)) / 100;
    const difCobertura = Math.round((paraCobrir - retRealMes) * 100) / 100;

    // 6 meses para o gráfico
    const meses = Array.from({ length: 6 }, (_, i) => somaMes(mes, i - 5));
    const graf = meses.map((m) => Object.assign({ m }, M.finResumoDetalhado(noEscopoValidos.filter((f) => mesDe(f.data) === m), { visao })));
    const max = Math.max(1, ...graf.map((g) => Math.max(g.rec + g.aRec, g.pag + g.aPag)));
    const curto = (n) => n >= 1000 ? (n / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + ' mil' : String(Math.round(n));
    const col = (cls, feito, prev) => { const t = Math.max(0, feito + prev); return `<span class="fc ${cls}" style="height:${(t / max) * 100}%"><i class="p" style="flex:${t ? (prev / t) * 100 : 0} 1 0"></i><i class="r" style="flex:${t ? (feito / t) * 100 : 0} 1 0"></i></span>`; };

    // Categorias de saída (compras no cartão classificam no mês da fatura; lançamento da fatura não duplica na categoria)
    const faturasPorChave = new Map();
    for (const f of noEscopoValidos) if (FC.ehFaturaCartao(f) && f.faturaMes) faturasPorChave.set(f.faturaCartaoId + '|' + f.faturaMes, f);
    const porCat = (pago) => {
      const o = {};
      for (const f of noEscopoValidos) {
        if (f.dispensado || FC.ehFaturaCartao(f)) continue;
        if (FC.tipoNaVisao(f, visao) !== 'saida') continue;
        if (visao === 'geral' && FC.ehRetirada(f)) continue;
        if (FC.ehCompraCartao(f)) {
          if (f.faturaMes !== mes) continue;
          const inv = faturasPorChave.get(f.cartaoId + '|' + f.faturaMes);
          const invPago = !!(inv && FC.quitado(inv));
          if (invPago !== pago) continue;
          const val = FC.previstoCentavos(f) / 100;
          if (val > 0) o[f.cat || 'Outros'] = (o[f.cat || 'Outros'] || 0) + val;
          continue;
        }
        if (mesDe(f.data) !== mes) continue;
        const val = (pago ? FC.realizadoCentavos(f) : FC.faltaCentavos(f)) / 100;
        if (val > 0) o[f.cat || 'Outros'] = (o[f.cat || 'Outros'] || 0) + val;
      }
      return Object.entries(o).sort((a, b) => b[1] - a[1]);
    };
    const barras = (cs, cls) => { const tot = cs.reduce((s, c) => s + c[1], 0) || 1; return cs.map(([c, val]) => `<div class="quest"><span>${esc(c)}</span><div class="bar"><i class="${cls}" style="width:${(val / tot) * 100}%"></i></div><small style="width:auto">${M.reais(val)}</small></div>`).join(''); };
    const catsP = porCat(true), catsA = porCat(false);

    // Cartões no escopo atual
    const cartoesVis = cartoes().filter((c) => visao === 'geral' || (c.escopo === 'empresa' ? visao === 'empresa' : visao === 'pessoal'));
    const painelCartoes = () => {
      if (!cartoesVis.length && visao === 'empresa') return '';
      const cardsHTML = cartoesVis.map((c) => {
        const compras = finValidos().filter((f) => FC.ehCompraCartao(f) && f.cartaoId === c.id && f.faturaMes === mes && !f.dispensado);
        const inv = finValidos().find((f) => FC.ehFaturaCartao(f) && f.faturaCartaoId === c.id && f.faturaMes === mes);
        const totCompras = compras.reduce((s, f) => s + FC.previstoCentavos(f), 0) / 100;
        const totPrev = inv ? FC.previstoCentavos(inv) / 100 : totCompras;
        const totPago = inv ? FC.realizadoCentavos(inv) / 100 : 0;
        const totFalta = inv ? FC.faltaCentavos(inv) / 100 : totCompras;
        return `<div class="fin-card-item" data-card-box="${esc(c.id)}">
          <div class="fin-card-topo"><b>💳 ${esc(c.nome || 'Cartão')}</b><span class="fin-badge">${c.escopo === 'empresa' ? 'Empresa' : 'Pessoal'}</span></div>
          <small>Fecha dia ${c.fechamento} · Vence dia ${c.vencimento} · ${compras.length} compra${compras.length === 1 ? '' : 's'} em ${mmAAAA(mes + '-01')}</small>
          <div class="fin-card-vals"><span>Fatura: <b>${M.reais(totPrev)}</b></span><span>Pago: <b>${M.reais(totPago)}</b></span><span>Em aberto: <b>${M.reais(totFalta)}</b></span></div>
          <div class="row" style="gap:6px;margin-top:6px">
            <button type="button" class="btn ghost sm" data-card-compra="${esc(c.id)}" style="${toque}">＋ Compra no cartão</button>
            ${inv ? `<button type="button" class="btn ghost sm" data-card-fatura="${esc(inv.id)}" style="${toque}">Baixar / ver fatura</button>` : ''}
          </div>
        </div>`;
      }).join('');
      return `<div class="panel fin-cartoes-panel"><div class="fin-card-head"><h4>${M.uiIc('fin', '💳', { size: 16 })} Cartões e faturas (${nomeMes(mes)})</h4><button type="button" class="btn ghost sm" id="fGerCartoes" style="${toque}">Gerenciar cartões</button></div>
        ${cartoesVis.length ? `<div class="fin-cards-grid">${cardsHTML}</div>` : '<small style="color:var(--faint)">Nenhum cartão cadastrado neste escopo. Clique em “Gerenciar cartões” para cadastrar fechamento e vencimento.</small>'}</div>`;
    };

    const vazio = '<div class="empty" style="padding:30px"><h3>Nenhum lançamento neste recorte</h3></div>';
    const linha = (f) => {
      const cli = f.client ? M.client(f.client) : null;
      const tp = FC.tipoNaVisao(f, visao);
      const est = FC.estadoDe(f, hoje, visao);
      const val = idsValidos.has(f.id);
      const late = est.atrasado && val;
      const prevC = FC.previstoCentavos(f), realC = FC.realizadoCentavos(f), faltaC = FC.faltaCentavos(f), excC = FC.excedenteCentavos(f);
      const pg = tp === 'entrada' ? 'Recebido' : 'Pago';
      const nome = f.desc || (tp === 'entrada' ? 'Entrada' : 'Saída');
      const cardObj = f.cartaoId ? cartoes().find((c) => c.id === f.cartaoId) : null;
      const ehCard = FC.ehCompraCartao(f), ehDisp = !!f.dispensado;
      const semCheck = ehCard || ehDisp;
      const pct = prevC > 0 ? Math.min(100, Math.round((realC / prevC) * 100)) : 0;
      const detParcial = est.codigo === 'parcial'
        ? `<span class="fin-parcial">Previsto ${M.reais(prevC / 100)} · ${pg} ${M.reais(realC / 100)} · Falta ${M.reais(faltaC / 100)}</span><span class="fin-pbar" aria-hidden="true"><i style="width:${pct}%"></i></span>`
        : excC > 0
        ? `<span class="fin-parcial">Previsto ${M.reais(prevC / 100)} · ${pg} +${M.reais(excC / 100)}</span>`
        : '';
      const escTag = visao === 'geral' && !FC.ehRetirada(f) ? `<span class="fin-badge">${FC.escopoDe(f) === 'pessoal' ? 'Pessoal' : 'Empresa'}</span>` : '';
      const retTag = FC.ehRetirada(f) ? `<span class="fin-badge ret">${f.natureza === 'distribuicao' ? 'Distribuição' : 'Pró-labore'} · Empresa → Pessoal</span>` : '';
      const cardTag = cardObj ? `<span class="fin-badge card">💳 ${esc(cardObj.nome)} (${mmAAAA((f.faturaMes || mesDe(f.data)) + '-01')})</span>` : '';
      const valorTexto = ehDisp ? 'R$ 0,00' : (tp === 'entrada' ? '+ ' : '− ') + M.reais(f.valor);
      return `<div class="fin-row ${est.codigo === 'quitado' ? 'ok' : ''} ${est.codigo === 'parcial' ? 'parcial' : ''} ${ehDisp ? 'disp' : ''} ${late ? 'late' : ''}" data-f="${esc(f.id)}">
        <label class="fin-alvo-pago ${semCheck ? 'desl' : ''}"><input type="checkbox" ${est.codigo === 'quitado' ? 'checked' : ''} ${semCheck ? 'disabled' : ''} title="${ehCard ? 'Pago pela fatura do cartão' : ehDisp ? 'Dispensado' : pg}" aria-label="${ehCard ? 'Na fatura' : ehDisp ? 'Dispensado' : pg}: ${esc(nome)}"></label>
        <button type="button" class="fin-abrir" data-fin-abrir="${esc(f.id)}">
          <span class="fd">${esc(f.data.slice(8) + '/' + f.data.slice(5, 7) + (venc || todoCliente ? '/' + f.data.slice(2, 4) : ''))}</span>
          <span class="fx">
            <span class="fin-tit"><b>${esc(nome)}</b><span class="fin-tags"><span class="fin-st st-${est.codigo}">${esc(est.rotulo)}</span>${est.atrasado && est.codigo !== 'atrasado' ? '<span class="fin-st st-atrasado">Atrasado</span>' : ''}${escTag}${retTag}${cardTag}</span></span>
            <small>${val ? '' : '🔀 Não entra nos totais · '}${esc(f.cat || '')}${f.forma ? ' · ' + esc(f.forma) : ''}${cli ? ` · ${M.uiIc('cliente', '👤', { size: 13 })} ${esc(cli.nome)}` : ''}${f.parc ? ' · parcela ' + esc(f.parc) : ''}${f.serie && !f.parc ? ` · ${M.uiIc('repetir', '🔁', { size: 13 })} conta fixa` : ''}</small>
            ${detParcial}
          </span>
          <span class="fv ${ehDisp ? '' : tp === 'entrada' ? 'pos' : 'neg'}">${valorTexto}</span>
        </button>
        ${venc && cli && (cli.whats || cli.proxAcao) ? `<button type="button" class="btn ghost" data-fin-cliente="${esc(cli.id)}" style="${toque};align-self:center;flex:none">Abrir cliente</button>` : ''}
      </div>`;
    };

    const totAtras = atras.reduce((s, f) => s + (FC.tipoNaVisao(f, visao) === 'entrada' ? FC.faltaCentavos(f) : -FC.faltaCentavos(f)), 0) / 100;
    const mod = ehMod();

    if (mod) {
      const catCores = new Map();
      const lapCats = ['var(--cor-cat-1)', 'var(--cor-cat-2)', 'var(--cor-cat-3)', 'var(--cor-cat-4)', 'var(--cor-cat-5)', 'var(--cor-cat-6)', 'var(--cor-cat-7)', 'var(--cor-cat-8)'];
      const corCat = (nome) => {
        const nm = nome || 'Outros';
        if (nm === 'Outros') return 'var(--neutro-9)';
        if (!catCores.has(nm)) catCores.set(nm, lapCats[catCores.size % lapCats.length]);
        return catCores.get(nm);
      };
      const catsTotMap = {};
      for (const [k, val] of [...catsP, ...catsA]) catsTotMap[k] = (catsTotMap[k] || 0) + val;
      const catsTotal = Object.entries(catsTotMap).sort((a, b) => b[1] - a[1]);

      const reaisHero = (num) => {
        const n = Number(num) || 0;
        const abs = Math.abs(n);
        const [intPart, decPart] = abs.toFixed(2).split('.');
        const intFmt = Number(intPart).toLocaleString('pt-BR');
        const sig = n < 0 ? '− ' : n > 0 ? '+ ' : '';
        return `${sig}R$ ${intFmt}<span class="lap-apagado">,${decPart}</span>`;
      };
      const reaisMod = (num) => {
        const n = Number(num) || 0;
        return (n < 0 ? '− ' : n > 0 ? '+ ' : '') + M.reais(Math.abs(n));
      };
      const catTagDot = (f) => `<span class="lap-bolinha" style="--lap-cor:${corCat(f.cat)}" aria-hidden="true"></span>`;
      const linhaMod = (f) => {
        const cli = f.client ? M.client(f.client) : null;
        const tp = FC.tipoNaVisao(f, visao);
        const est = FC.estadoDe(f, hoje, visao);
        const val = idsValidos.has(f.id);
        const late = est.atrasado && val;
        const prevC = FC.previstoCentavos(f), realC = FC.realizadoCentavos(f), faltaC = FC.faltaCentavos(f), excC = FC.excedenteCentavos(f);
        const pg = tp === 'entrada' ? 'Recebido' : 'Pago';
        const nome = f.desc || (tp === 'entrada' ? 'Entrada' : 'Saída');
        const cardObj = f.cartaoId ? cartoes().find((c) => c.id === f.cartaoId) : null;
        const ehCard = FC.ehCompraCartao(f), ehDisp = !!f.dispensado;
        const semCheck = ehCard || ehDisp;
        const pct = prevC > 0 ? Math.min(100, Math.round((realC / prevC) * 100)) : 0;
        const detParcial = est.codigo === 'parcial'
          ? `<span class="fin-parcial"><span>Previsto ${M.reais(prevC / 100)}</span> <span>${pg} ${M.reais(realC / 100)}</span> <span>Falta ${M.reais(faltaC / 100)}</span></span><span class="fin-pbar" aria-hidden="true"><i style="width:${pct}%"></i></span>`
          : excC > 0
          ? `<span class="fin-parcial">Previsto ${M.reais(prevC / 100)} · ${pg} +${M.reais(excC / 100)}</span>`
          : '';
        const escTag = visao === 'geral' && !FC.ehRetirada(f) ? `<span class="fin-badge">${FC.escopoDe(f) === 'pessoal' ? 'Pessoal' : 'Empresa'}</span>` : '';
        const retTag = FC.ehRetirada(f) ? `<span class="fin-badge ret">${f.natureza === 'distribuicao' ? 'Distribuição' : 'Pró-labore'} · Empresa → Pessoal</span>` : '';
        const cardTag = cardObj ? `<span class="fin-badge card">${esc(cardObj.nome)} (${mmAAAA((f.faturaMes || mesDe(f.data)) + '-01')})</span>` : '';
        const valorTexto = ehDisp ? 'R$ 0,00' : (tp === 'entrada' ? '+ ' : '− ') + M.reais(f.valor);
        return `<div class="fin-row ${est.codigo === 'quitado' ? 'ok' : ''} ${est.codigo === 'parcial' ? 'parcial' : ''} ${ehDisp ? 'disp' : ''} ${late ? 'late' : ''}" data-f="${esc(f.id)}">
          <label class="fin-alvo-pago ${semCheck ? 'desl' : ''}"><input type="checkbox" ${est.codigo === 'quitado' ? 'checked' : ''} ${semCheck ? 'disabled' : ''} title="${ehCard ? 'Pago pela fatura do cartão' : ehDisp ? 'Dispensado' : pg}" aria-label="${ehCard ? 'Na fatura' : ehDisp ? 'Dispensado' : pg}: ${esc(nome)}"></label>
          <button type="button" class="fin-abrir" data-fin-abrir="${esc(f.id)}">
            <span class="fd">${esc(f.data.slice(8) + '/' + f.data.slice(5, 7) + (venc || todoCliente ? '/' + f.data.slice(2, 4) : ''))}</span>
            <span class="fx">
              <span class="fin-tit">${catTagDot(f)}<b>${esc(nome)}</b><span class="fin-tags"><span class="fin-st st-${est.codigo}">${esc(est.rotulo)}</span>${est.atrasado && est.codigo !== 'atrasado' ? '<span class="fin-st st-atrasado">Atrasado</span>' : ''}${escTag}${retTag}${cardTag}</span></span>
              <small>${val ? '' : 'Outra versão · '}${esc(f.cat || 'Sem categoria')}${f.forma ? ' · ' + esc(f.forma) : ''}${cli ? ` · ${esc(cli.nome)}` : ''}${f.parc ? ' · parcela ' + esc(f.parc) : ''}${f.serie && !f.parc ? ' · recorrente' : ''}</small>
              ${detParcial}
            </span>
            <span class="fv ${ehDisp ? '' : tp === 'entrada' ? 'pos' : 'neg'}">${valorTexto}</span>
          </button>
          ${venc && cli && (cli.whats || cli.proxAcao) ? `<button type="button" class="lap-botao-fantasma" data-fin-cliente="${esc(cli.id)}" style="flex:none">Cliente</button>` : ''}
        </div>`;
      };

      const valHeroi = visao === 'pessoal' ? R.prev : R.saldo;
      const rotHeroi = visao === 'pessoal' ? 'Situação do mês' : visao === 'geral' ? 'Resultado consolidado' : 'Caixa da empresa';
      const subHeroi = visao === 'pessoal'
        ? `<span class="fin-sit-pill ${R.prev >= 0 ? 'pos' : 'neg'}">${R.prev >= 0 ? 'Mês fechando no azul' : 'Mês fechando no vermelho'}</span>`
        : visao === 'geral'
        ? `<span class="fin-sit-pill ${R.prev >= 0 ? 'pos' : 'neg'}">Previsão ${reaisMod(R.prev)}</span>`
        : `<span class="fin-sit-pill ${R.prev >= 0 ? 'pos' : 'neg'}">Previsão ${reaisMod(R.prev)}</span>`;

      const stripCol2 = visao === 'pessoal'
        ? `<div class="fin-strip-col">
            <div class="fin-strip-head"><span>${M.uiIc('home')} Contas da casa</span><span class="fin-strip-meta">Falta pagar: <b>${M.reais(R.aPag)}</b></span></div>
            <div class="fin-kpi-pares"><div><small>Previsto</small><b>${M.reais(R.prevSai)}</b></div><div><small>Pago</small><b class="pos">${M.reais(R.pag)}</b></div></div>
            <div id="finLapCasaBar"></div>
          </div>`
        : `<div class="fin-strip-col">
            <div class="fin-strip-head"><span>${M.uiIc('entrada')} ${visao === 'geral' ? 'Entradas de fora' : 'Entradas'}</span></div>
            <div class="fin-kpi-pares"><div><small>Recebido</small><b class="pos">${R.rec > 0 ? '+ ' : ''}${M.reais(R.rec)}</b></div><div><small>A receber</small><b>${M.reais(R.aRec)}</b></div></div>
            <div id="finLapEntBar"></div>
          </div>`;

      const stripCol3 = visao === 'pessoal'
        ? `<div class="fin-strip-col">
            <div class="fin-strip-head"><span>${M.uiIc('entrada')} Entradas e cobertura</span><span class="fin-strip-meta">${difCobertura > 0 ? `Falta transferir: ${M.reais(difCobertura)}` : difCobertura < 0 ? `Acima: ${M.reais(-difCobertura)}` : 'Em dia'}</span></div>
            <div class="fin-kpi-pares"><div><small>Recebido</small><b class="pos">${M.reais(R.rec)}</b></div><div><small>Cobertura</small><b>${M.reais(paraCobrir)}</b></div></div>
            <div class="fin-strip-note">Transferido da Empresa: ${M.reais(retRealMes)}</div>
          </div>`
        : `<div class="fin-strip-col">
            <div class="fin-strip-head"><span>${M.uiIc('saida')} ${visao === 'geral' ? 'Saídas de fora' : 'Saídas'}</span>${visao === 'geral' ? `<span class="fin-strip-meta">Retiradas: ${M.reais(R.retReal)}</span>` : ''}</div>
            <div class="fin-kpi-pares"><div><small>Pago</small><b class="neg">${R.pag > 0 ? '− ' : ''}${M.reais(R.pag)}</b></div><div><small>A pagar</small><b>${M.reais(R.aPag)}</b></div></div>
            <div id="finLapSaiBar"></div>
          </div>`;

      const resumoModHTML = venc
        ? `<div class="fin-resumo fin-strip fin-strip--5">${[['Receber em atraso', atrasado.aRec], ['Pagar em atraso', atrasado.aPag], ['Receber pendente', R.aRec], ['Pagar pendente', R.aPag], ['Saldo previsto', R.prev]].map(([nome, total]) => `<div class="fin-strip-col"><div class="fin-strip-head"><span>${nome}</span></div><b class="fin-strip-num">${M.reais(total)}</b></div>`).join('')}</div>`
        : `<div class="fin-resumo fin-strip">
            <div class="fin-strip-col fin-strip-main">
              <div class="fin-strip-head"><span>${M.uiIc('carteira')} ${rotHeroi}</span></div>
              <div class="fin-strip-valor ${Math.abs(valHeroi) >= 1000000 ? 'fin-valor-longo' : ''} ${valHeroi >= 0 ? 'pos' : 'neg'}">${reaisHero(valHeroi)}</div>
              <div class="fin-strip-sub">${subHeroi}<span class="fin-strip-note">${visao === 'pessoal' ? 'entradas − despesas' : 'recebido menos pago'}</span></div>
            </div>
            ${stripCol2}
            ${stripCol3}
          </div>`;

      const filtrosAtivosCount = Object.values(selecao).filter(Boolean).length;
      const qp = selecao.tipo ? selecao.tipo : selecao.situacao === 'pend' ? 'pend' : selecao.situacao === 'atras' ? 'atras' : 'todos';
      const totCatsVal = catsTotal.reduce((s, [, v]) => s + v, 0) || 1;
      const picoGraf = graf.reduce((best, g, idx) => ((g.rec + g.aRec + g.pag + g.aPag) >= (best.soma) ? { idx, soma: g.rec + g.aRec + g.pag + g.aPag, m: g.m } : best), { idx: graf.length - 1, soma: -1, m: mes });
      const picoLabel = picoGraf.m ? capMes(new Date(picoGraf.m + '-15T12:00:00').toLocaleDateString('pt-BR', { month: 'short' }).replace('.', '')) : '';

      const painelCartoesMod = () => {
        if (!cartoesVis.length && visao === 'empresa') return '';
        return `<div class="lap-cartao fin-lap-panel fin-cartoes-panel">
          <div class="fin-panel-head"><h4>Cartões e faturas</h4><button type="button" class="lap-botao-2" id="fGerCartoes">Gerenciar</button></div>
          ${cartoesVis.length ? `<div class="fin-cards-grid">${cartoesVis.map((c) => {
            const compras = finValidos().filter((f) => FC.ehCompraCartao(f) && f.cartaoId === c.id && f.faturaMes === mes && !f.dispensado);
            const inv = finValidos().find((f) => FC.ehFaturaCartao(f) && f.faturaCartaoId === c.id && f.faturaMes === mes);
            const totCompras = compras.reduce((s, f) => s + FC.previstoCentavos(f), 0) / 100;
            const totPrev = inv ? FC.previstoCentavos(inv) / 100 : totCompras;
            const totPago = inv ? FC.realizadoCentavos(inv) / 100 : 0;
            const totFalta = inv ? FC.faltaCentavos(inv) / 100 : totCompras;
            const corCard = c.cor || 'var(--cor-marca)';
            return `<div class="fin-card-item" data-card-box="${esc(c.id)}" style="--fin-card-cor:${esc(corCard)}">
              <div class="fin-card-topo"><b>${esc(c.nome || 'Cartão')}</b><span class="lap-selo">${c.escopo === 'empresa' ? 'Empresa' : 'Pessoal'}</span></div>
              <small class="fin-card-meta">Fecha dia ${c.fechamento} · Vence dia ${c.vencimento} · ${compras.length} compra${compras.length === 1 ? '' : 's'}</small>
              <div class="fin-card-vals"><span>Fatura <b>${M.reais(totPrev)}</b></span><span>Pago <b>${M.reais(totPago)}</b></span><span>Aberto <b>${M.reais(totFalta)}</b></span></div>
              <div class="fin-card-acoes">
                <button type="button" class="lap-botao-2" data-card-compra="${esc(c.id)}">+ Compra</button>
                ${inv ? `<button type="button" class="lap-botao-fantasma" data-card-fatura="${esc(inv.id)}">Ver fatura</button>` : ''}
              </div>
            </div>`;
          }).join('')}</div>` : '<small style="color:var(--cor-texto-3)">Nenhum cartão neste escopo. Clique em Gerenciar para cadastrar.</small>'}
        </div>`;
      };

      v.innerHTML = `<div class="fin-mod-page">
        <div class="fin-topo fin-mod-topo">
          <div class="fin-mod-head">
            <div class="fin-mes-nav">
              <button type="button" class="lap-botao-fantasma lap-botao--icone" id="fp" ${venc ? 'hidden' : ''} aria-label="Mês anterior">${M.uiIc('seta-esq', '‹', { size: 16 })}</button>
              <h3>${venc ? 'Por vencimento' : capMes(nomeMes(mes))}</h3>
              <button type="button" class="lap-botao-fantasma lap-botao--icone" id="fn" ${venc ? 'hidden' : ''} aria-label="Próximo mês">${M.uiIc('seta-dir', '›', { size: 16 })}</button>
              <button type="button" class="lap-botao-fantasma" id="fh" ${venc || mes === mesDe(hoje) ? 'hidden' : ''}>Hoje</button>
            </div>
          </div>
          <div class="fin-mod-barra">
            <div class="lap-abas" id="finVisao" role="tablist" aria-label="Escopo financeiro">
              ${[['empresa', 'empresa', 'Empresa'], ['pessoal', 'home', 'Pessoal'], ['geral', 'globo', 'Visão Geral']].map(([k, ic, t]) =>
                `<button type="button" role="tab" aria-selected="${visao === k}" data-visao="${k}" class="lap-aba ${visao === k ? 'on' : ''}">${M.uiIc(ic, '', { size: 14 })} ${t}</button>`).join('')}
            </div>
            <div class="fin-mod-acoes">
              <button type="button" class="lap-botao" id="fNovoBtn">${M.uiIc('novo', '+', { size: 14 })} Novo lançamento</button>
              <div class="fin-mais-wrap">
                <button type="button" class="lap-botao-2" id="fMaisBtn" aria-expanded="false" aria-haspopup="menu">${M.uiIc('mais', '⋯', { size: 15 })} Mais</button>
                <div class="fin-mais-pop" id="fMaisPop" role="menu" hidden>
                  <button type="button" class="lap-botao-fantasma" id="fAddE" role="menuitem">${M.uiIc('entrada', '+', { size: 15 })} Nova entrada</button>
                  <button type="button" class="lap-botao-fantasma" id="fAddS" role="menuitem">${M.uiIc('saida', '−', { size: 15 })} Nova saída</button>
                  <hr class="fin-mais-sep">
                  <button type="button" class="lap-botao-fantasma" id="fModo" role="menuitem" aria-pressed="${venc}">${venc ? M.uiIc('cal', '', { size: 15 }) + ' Ver por mês' : M.uiIc('relogio', '', { size: 15 }) + ' Ver por vencimento'}</button>
                  <button type="button" class="lap-botao-fantasma" id="fCartoesBtn" role="menuitem">${M.uiIc('cartao', '', { size: 15 })} Cartões (${cartoes().length})</button>
                  ${M.opcBtn('finCats', 'Categorias')}${M.opcBtn('finFormas', 'Formas')}
                  <hr class="fin-mais-sep">
                  <button type="button" class="lap-botao-fantasma" id="fCsvImp" role="menuitem">${M.uiIc('subir', '', { size: 15 })} Importar CSV</button>
                  <a class="lap-botao-fantasma" id="fCsv" href="#" role="menuitem">${M.uiIc('baixar', '', { size: 15 })} Exportar planilha (CSV)</a>
                  <button type="button" class="lap-botao-fantasma" id="fCalc" role="menuitem">${M.uiIc('calculadora', '', { size: 15 })} Calcular preço</button>
                </div>
                <input type="file" accept=".csv,text/csv" id="fCsvArq" hidden>
              </div>
            </div>
          </div>
        </div>
        ${!venc && atras.length ? `<div class="fin-alerta"><span class="fin-alerta-tx">${M.uiIc('alerta', '!', { size: 15 })} ${atras.length} conta${atras.length > 1 ? 's' : ''} de meses anteriores ainda em aberto (${reaisSinal(totAtras)}).</span><button type="button" class="lap-botao-2 fin-alerta-btn" data-atras="1">Ver</button></div>` : ''}
        ${resumoModHTML}
        ${venc ? '' : `<div class="fin-lap-dados">
          <div class="lap-cartao fin-lap-panel">
            <div class="fin-panel-head">
              <div><h4>Fluxo de caixa · 6 meses</h4>${picoGraf.soma > 0 ? `<small class="fin-panel-sub">Maior movimento em ${esc(picoLabel)}</small>` : ''}</div>
              <ul class="lap-legenda" ${picoGraf.soma > 0 ? '' : 'hidden'}><li style="--lap-cor:var(--cor-sucesso)">Entradas</li><li style="--lap-cor:var(--cor-perigo)">Saídas</li></ul>
            </div>
            ${picoGraf.soma > 0 ? '<div id="finLapGrafico" class="lap-grafico"></div>' : `<div class="fin-ausente">${M.uiIc('fin')}<strong>Sem movimentação no período</strong><small>O gráfico reúne os últimos seis meses.</small></div>`}
          </div>
          <div class="lap-cartao fin-lap-panel">
            <div class="fin-panel-head"><h4>Para onde foi o dinheiro</h4><span class="lap-rotulo">${catsTotal.length} ${catsTotal.length === 1 ? 'categoria' : 'categorias'}</span></div>
            ${catsTotal.length ? `<div id="finLapComp"></div><ul class="fin-cat-lista">${catsTotal.slice(0, 6).map(([nm, val]) => {
              const pct = Math.max(1, Math.round((val / totCatsVal) * 100));
              return `<li><span class="fin-cat-nome"><span class="lap-bolinha" style="--lap-cor:${corCat(nm)}" aria-hidden="true"></span><span>${esc(nm)}</span></span><span class="fin-cat-nums"><span class="fin-cat-pct">${pct}%</span><span class="fin-cat-val">${M.reais(val)}</span></span></li>`;
            }).join('')}</ul>` : `<div class="fin-ausente">${M.uiIc('cartao')}<strong>Nenhuma despesa neste mês</strong><small>As categorias aparecem após a primeira saída.</small></div>`}
          </div>
        </div>`}
        <div class="fin-lap-baixo" style="${venc || (!cartoesVis.length && visao === 'empresa') ? 'grid-template-columns:minmax(0,1fr)' : ''}">
          <div class="lap-cartao fin-lap-panel ${todoCliente && !venc ? 'fin-ano' : ''}" style="min-width:0">
            <div class="fin-panel-head">
              <h4>Lançamentos <span class="lap-contador">${L.length}</span></h4>
              <div class="fin-qpills">
                ${[['todos', 'Todos'], ['entrada', 'Entradas'], ['saida', 'Saídas'], ['pend', 'Em aberto'], ['atras', 'Atrasados']].map(([qk, qn]) =>
                  `<button type="button" class="fin-qpill ${qp === qk ? 'on' : ''}" data-qpill="${qk}">${qn}</button>`).join('')}
                <button type="button" class="lap-botao-2" id="fFiltrosBtn" aria-expanded="${filtrosAbertos || filtrosAtivosCount > 0}">${M.uiIc('filtro', '', { size: 14 })} Filtros${filtrosAtivosCount ? ` (${filtrosAtivosCount})` : ''}</button>
              </div>
            </div>
            ${todoCliente && cliF && !venc ? `<div class="fin-filtro">Todos os meses de ${esc(cliF.nome)}</div>` : ''}
            <div class="fin-filtros-drawer" ${filtrosAbertos ? '' : 'hidden'}>${filtrosHTML(noEscopo)}</div>
            ${!L.length ? vazio : venc ? painelVencimentos(L, hoje, linhaMod) : L.map(linhaMod).join('')}
          </div>
          ${venc ? '' : painelCartoesMod()}
        </div>
      </div>`;

      // Monta gráficos e barras proporcionais
      if (!venc && typeof lapMontar === 'function' && typeof lapGraficoFluxo === 'function') {
        const elGraf = $('#finLapGrafico', v);
        if (elGraf) {
          lapMontar(elGraf, lapGraficoFluxo, {
            rotulos: graf.map((g) => capMes(new Date(g.m + '-15T12:00:00').toLocaleDateString('pt-BR', { month: 'short' }).replace('.', ''))),
            series: [
              { nome: 'Entradas', cor: 'var(--cor-sucesso)', valores: graf.map((g) => Math.round((g.rec + g.aRec) * 100) / 100) },
              { nome: 'Saídas', cor: 'var(--cor-perigo)', valores: graf.map((g) => Math.round((g.pag + g.aPag) * 100) / 100) },
            ],
            destaque: picoGraf.idx,
            descricao: 'Entradas e saídas dos últimos 6 meses',
          });
        }
        const elComp = $('#finLapComp', v);
        if (elComp && typeof lapComposicao === 'function' && catsTotal.length) {
          lapComposicao(elComp, catsTotal.map(([nm, val]) => ({ nome: nm, valor: val, cor: corCat(nm) })), {
            estilo: 'normal',
            formato: (n) => M.reais(n),
            rotulo: 'Despesas por categoria',
          });
        }
        if (typeof lapComposicao === 'function') {
          if (visao === 'pessoal' && $('#finLapCasaBar', v) && R.prevSai > 0) {
            lapComposicao($('#finLapCasaBar', v), [
              { nome: 'Pago', valor: R.pag, cor: 'var(--cor-sucesso)' },
              { nome: 'A pagar', valor: R.aPag, cor: 'var(--cor-alerta)' },
            ], { estilo: 'fina', formato: (n) => M.reais(n) });
          }
          if ($('#finLapEntBar', v) && R.rec + R.aRec > 0) {
            lapComposicao($('#finLapEntBar', v), [
              { nome: 'Recebido', valor: R.rec, cor: 'var(--cor-sucesso)' },
              { nome: 'A receber', valor: R.aRec, cor: 'var(--neutro-8)' },
            ], { estilo: 'fina', formato: (n) => M.reais(n) });
          }
          if ($('#finLapSaiBar', v) && R.pag + R.aPag > 0) {
            lapComposicao($('#finLapSaiBar', v), [
              { nome: 'Pago', valor: R.pag, cor: 'var(--cor-perigo)' },
              { nome: 'A pagar', valor: R.aPag, cor: 'var(--neutro-8)' },
            ], { estilo: 'fina', formato: (n) => M.reais(n) });
          }
        }
      }

      const go = (n) => { mes = somaMes(mes, n); M.render(); };
      $('#finVisao', v).onclick = (e) => {
        const b = e.target.closest('[data-visao]');
        if (!b || b.dataset.visao === visao) return;
        visao = b.dataset.visao;
        if (visao === 'pessoal' && selecao.client) selecao.client = '';
        todoCliente = false;
        SFX.play('click'); M.render();
      };
      const maisPop = $('#fMaisPop', v), maisBtn = $('#fMaisBtn', v);
      const fechaMais = () => { if (maisPop) { maisPop.hidden = true; maisBtn?.setAttribute('aria-expanded', 'false'); } };
      if (maisBtn && maisPop) {
        maisBtn.onclick = (e) => {
          e.stopPropagation();
          maisPop.hidden = !maisPop.hidden;
          maisBtn.setAttribute('aria-expanded', String(!maisPop.hidden));
          SFX.play('pop');
        };
      }
      if (!window._finMaisEsc) {
        window._finMaisEsc = true;
        document.addEventListener('keydown', (e) => {
          if (e.key !== 'Escape') return;
          const pop = $('#fMaisPop');
          if (!pop || pop.hidden) return;
          pop.hidden = true;
          const btn = $('#fMaisBtn');
          btn?.setAttribute('aria-expanded', 'false');
          btn?.focus();
        });
      }
      if ($('#fNovoBtn', v)) $('#fNovoBtn', v).onclick = () => M.finEditar({ escopo: escopoNovoPadrao(), tipo: visao === 'pessoal' ? 'saida' : 'entrada', data: venc || mes === mesDe(hoje) ? hoje : mes + '-01' });
      if ($('#fFiltrosBtn', v)) $('#fFiltrosBtn', v).onclick = () => {
        filtrosAbertos = !filtrosAbertos;
        const dr = $('.fin-filtros-drawer', v);
        if (dr) dr.hidden = !filtrosAbertos;
        $('#fFiltrosBtn', v).setAttribute('aria-expanded', String(filtrosAbertos));
        SFX.play('click');
      };
      $$('[data-qpill]', v).forEach((b) => {
        b.onclick = () => {
          const k = b.dataset.qpill;
          if (k === 'todos') { selecao.tipo = ''; selecao.situacao = ''; }
          else if (k === 'entrada' || k === 'saida') { selecao.tipo = k; selecao.situacao = ''; }
          else { selecao.tipo = ''; selecao.situacao = k; }
          todoCliente = false;
          SFX.play('click'); M.render();
        };
      });
      $('#fCartoesBtn', v).onclick = () => { fechaMais(); M.finCartoes(); };
      if ($('#fGerCartoes', v)) $('#fGerCartoes', v).onclick = () => M.finCartoes();
      $('#fp').onclick = () => go(-1); $('#fn').onclick = () => go(1); $('#fh').onclick = () => { mes = mesDe(M.today()); M.render(); };
      $('#fAddE').onclick = () => { fechaMais(); M.finEditar({ escopo: escopoNovoPadrao(), tipo: 'entrada', data: venc || mes === mesDe(hoje) ? hoje : mes + '-01' }); };
      $('#fAddS').onclick = () => { fechaMais(); M.finEditar({ escopo: escopoNovoPadrao(), tipo: 'saida', data: venc || mes === mesDe(hoje) ? hoje : mes + '-01' }); };
      $('#fCalc').onclick = () => { fechaMais(); M.calcPreco(); };
      $('#fCsv').onclick = (e) => { e.preventDefault(); fechaMais(); csv(); };
      $('#fModo').onclick = () => { fechaMais(); modoFin = venc ? 'mes' : 'venc'; M.render(); };
      $('#fSalvarFiltro').onclick = salvarFiltro;
      $('#fCsvImp').onclick = () => { fechaMais(); $('#fCsvArq').click(); };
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
        if (maisPop && !maisPop.hidden && !e.target.closest('.fin-mais-wrap')) fechaMais();
        if (e.target.closest('[data-limpa]')) { selecao = {}; todoCliente = false; return M.render(); }
        if (e.target.closest('[data-atras]')) { modoFin = 'venc'; selecao = { situacao: 'atras' }; todoCliente = false; return M.render(); }
        const cardCompra = e.target.closest('[data-card-compra]');
        if (cardCompra) {
          const card = cartoes().find((c) => c.id === cardCompra.dataset.cardCompra);
          if (card) return M.finEditar({ escopo: card.escopo, tipo: 'saida', cartaoId: card.id, data: venc || mes === mesDe(hoje) ? hoje : mes + '-01' });
        }
        const cardFat = e.target.closest('[data-card-fatura]');
        if (cardFat) {
          const inv = fin().find((x) => x.id === cardFat.dataset.cardFatura);
          if (inv) return M.finEditar(inv);
        }
        const aplicar = e.target.closest('[data-aplicar-filtro]');
        const remover = e.target.closest('[data-remover-filtro]');
        if (aplicar) {
          const f = filtrosSalvos().find((x) => x.id === aplicar.dataset.aplicarFiltro);
          if (!f) return;
          selecao = Object.fromEntries(FILTROS_FIN.map(([k]) => [k, f[k] || '']));
          modoFin = f.modo === 'venc' ? 'venc' : 'mes';
          todoCliente = !!f.todoCliente;
          if (['empresa', 'pessoal', 'geral'].includes(f.visao)) visao = f.visao;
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
        if (e.target.type === 'checkbox') {
          if (FC.ehCompraCartao(f) || f.dispensado) return;
          return M.finPago(f, e.target.checked);
        }
        if (e.target.closest('[data-fin-abrir]')) M.finEditar(f);
      };
      return;
    }

    const resumoHTML = venc
      ? `<div class="fin-resumo">${[['A receber em atraso', atrasado.aRec], ['A pagar em atraso', atrasado.aPag], ['A receber pendente', R.aRec], ['A pagar pendente', R.aPag], ['Saldo previsto', R.prev]].map(([nome, total]) => `<div class="stat"><span class="fr-t">${nome}</span><b>${M.reais(total)}</b></div>`).join('')}</div>`
      : visao === 'pessoal'
      ? `<div class="fin-resumo">
          <div class="stat fr-saldo"><span class="fr-t">${M.uiIc('cal', '📅', { size: 15 })} Situação do mês</span><b class="${R.prev >= 0 ? 'pos' : 'neg'}">${reaisSinal(R.prev)}</b><small><span class="fin-sit-est ${R.prev >= 0 ? 'pos' : 'neg'}">${R.prev >= 0 ? 'Mês fechando no azul' : 'Mês fechando no vermelho'}</span> · entradas − despesas previstas</small></div>
          <div class="stat fr-grupo"><span class="fr-t">${M.uiIc('saida', '🧾', { size: 15 })} Contas da casa</span><div class="fr-par"><div><small>Previsto</small><b>${M.reais(R.prevSai)}</b></div><div><small>Pago</small><b class="pos">${M.reais(R.pag)}</b></div></div><small>Falta pagar: <b>${M.reais(R.aPag)}</b></small></div>
          <div class="stat fr-grupo"><span class="fr-t">${M.uiIc('entrada', '⬇️', { size: 15 })} Entradas (Pessoal)</span><div class="fr-par"><div><small>Recebido</small><b class="pos">${M.reais(R.rec)}</b></div><div><small>A receber</small><b>${M.reais(R.aRec)}</b></div></div></div>
          <div class="stat fr-prev"><span class="fr-t">${M.uiIc('fin', '🏠', { size: 15 })} Cobertura da casa</span><div class="fr-par"><div><small>Para cobrir</small><b>${M.reais(paraCobrir)}</b></div><div><small>Transferido</small><b>${M.reais(retRealMes)}</b></div></div><small>${difCobertura > 0 ? `Falta retirar: <b>${M.reais(difCobertura)}</b>` : difCobertura < 0 ? `Retirou a mais: <b>${M.reais(-difCobertura)}</b>` : 'Cobertura em dia'}</small></div>
        </div>`
      : visao === 'geral'
      ? `<div class="fin-resumo">
          <div class="stat fr-saldo"><span class="fr-t">${M.uiIc('fin', '🌐', { size: 15 })} Resultado consolidado ${M.hint('Entradas menos saídas de fora, sem contar retiradas internas entre Empresa e Pessoal.')}</span><b class="${R.saldo >= 0 ? 'pos' : 'neg'}">${reaisSinal(R.saldo)}</b><small>realizado · previsão ${reaisSinal(R.prev)}</small></div>
          <div class="stat fr-grupo"><span class="fr-t">${M.uiIc('entrada', '⬇️', { size: 15 })} Entradas de fora</span><div class="fr-par"><div><small>Recebido</small><b class="pos">${soModerno('+ ')}${M.reais(R.rec)}</b></div><div><small>A receber</small><b>${M.reais(R.aRec)}</b></div></div></div>
          <div class="stat fr-grupo"><span class="fr-t">${M.uiIc('saida', '⬆️', { size: 15 })} Saídas de fora</span><div class="fr-par"><div><small>Pago</small><b class="neg">${soModerno('− ')}${M.reais(R.pag)}</b></div><div><small>A pagar</small><b>${M.reais(R.aPag)}</b></div></div></div>
          <div class="stat fr-prev"><span class="fr-t">${M.uiIc('repetir', '🔄', { size: 15 })} Retiradas internas</span><div class="fr-par"><div><small>Transferido</small><b>${M.reais(R.retReal)}</b></div><div><small>Previsto</small><b>${M.reais(R.retPrev)}</b></div></div><small>Empresa → Pessoal · não altera o consolidado</small></div>
        </div>`
      : `<div class="fin-resumo">
          <div class="stat fr-saldo"><span class="fr-t">${M.uiIc('fin', '💰', { size: 15 })} Caixa da empresa ${M.hint('Recebido menos pago na Empresa, só o que já aconteceu.')}</span><b class="${R.saldo >= 0 ? 'pos' : 'neg'}">${reaisSinal(R.saldo)}</b><small>recebido menos pago${soModerno(' · ' + sinalRotulo(R.saldo))}</small></div>
          <div class="stat fr-grupo"><span class="fr-t">${M.uiIc('entrada', '⬇️', { size: 15 })} Entradas</span><div class="fr-par"><div><small>Recebido</small><b class="pos">${soModerno('+ ')}${M.reais(R.rec)}</b></div><div><small>A receber</small><b>${M.reais(R.aRec)}</b></div></div></div>
          <div class="stat fr-grupo"><span class="fr-t">${M.uiIc('saida', '⬆️', { size: 15 })} Saídas</span><div class="fr-par"><div><small>Pago</small><b class="neg">${soModerno('− ')}${M.reais(R.pag)}</b></div><div><small>A pagar</small><b>${M.reais(R.aPag)}</b></div></div></div>
          <div class="stat fr-prev"><span class="fr-t">${M.uiIc('cal', '📅', { size: 15 })} Previsão do mês ${M.hint('Como o mês fecha na Empresa se tudo o que está previsto for recebido e pago.')}</span><b class="${R.prev >= 0 ? 'pos' : 'neg'}">${reaisSinal(R.prev)}</b>${soModerno('<small>saldo previsto ' + sinalRotulo(R.prev) + '</small>')}</div>
        </div>`;

    v.innerHTML = `
      <div class="fin-topo">
        <div class="fin-visao-bar">
          <div class="seg" id="finVisao" role="tablist" aria-label="Escopo financeiro">
            ${[['empresa', '🏢 Empresa'], ['pessoal', '🏠 Pessoal'], ['geral', '🌐 Visão Geral']].map(([k, t]) =>
              `<button type="button" role="tab" aria-selected="${visao === k}" data-visao="${k}" class="${visao === k ? 'on' : ''}">${t}</button>`).join('')}
          </div>
          <div class="fin-visao-dir">
            <button type="button" class="btn ghost sm" id="fModo" aria-pressed="${venc}">${venc ? M.uiIc('cal', '📅', { size: 15 }) + ' Por mês' : M.uiIc('relogio', '⏰', { size: 15 }) + ' Por vencimento'}</button>
            <button type="button" class="btn ghost sm" id="fCartoesBtn">💳 Cartões (${cartoes().length})</button>
          </div>
        </div>
        <div class="cal-h fin-h">
          <div class="fin-mes-nav">
            <button type="button" class="icon-btn" id="fp" ${venc ? 'hidden' : ''} aria-label="Mês anterior">${M.uiIc('seta-esq', '‹', { size: 16 })}</button>
            <h3>${venc ? 'Por vencimento' : capMes(nomeMes(mes))}</h3>
            <button type="button" class="icon-btn" id="fn" ${venc ? 'hidden' : ''} aria-label="Próximo mês">${M.uiIc('seta-dir', '›', { size: 16 })}</button>
            <button type="button" class="btn ghost sm" id="fh" ${venc ? 'hidden' : ''}>Hoje</button>
          </div>
          <div class="fin-acoes-pri">
            <button type="button" class="btn sm fin-e" id="fAddE">${M.uiIc('entrada', '＋', { size: 15 })} Entrada</button>
            <button type="button" class="btn sm fin-s" id="fAddS">${M.uiIc('saida', '−', { size: 15 })} Saída</button>
          </div>
          <div class="fin-acoes-util">
            ${M.opcBtn('finCats', 'Categorias')}${M.opcBtn('finFormas', 'Formas')}<button type="button" class="btn ghost sm" id="fCsvImp">${M.uiIc('subir', '⬆️', { size: 15 })} Importar CSV</button><input type="file" accept=".csv,text/csv" id="fCsvArq" hidden><a class="btn ghost sm" id="fCsv" href="#">${M.uiIc('baixar', '⬇️', { size: 15 })} Planilha (CSV)</a><button type="button" class="btn ghost sm" id="fCalc">${M.uiIc('calculadora', '🧮', { size: 15 })} Calcular preço</button>
          </div>
        </div>
      </div>
      ${!venc && atras.length ? `<div class="fin-alerta"><span class="fin-alerta-tx">${M.uiIc('alerta', '⚠️', { size: 16 })} ${atras.length} conta${atras.length > 1 ? 's' : ''} de meses anteriores ainda em aberto (${reaisSinal(totAtras)}).</span><button type="button" class="btn ghost sm fin-alerta-btn" data-atras="1">Ver</button></div>` : ''}
      ${resumoHTML}
      <div class="fin-grid" style="${venc ? 'grid-template-columns:minmax(0,1fr)' : ''}">
        <div class="panel ${todoCliente && !venc ? 'fin-ano' : ''}" style="min-width:0"><h4>${M.uiIc('lista', '📒', { size: 16 })} Lançamentos</h4>
          ${todoCliente && cliF && !venc ? `<div class="fin-filtro">Todos os meses de ${esc(cliF.nome)}</div>` : ''}
          ${filtrosHTML(noEscopo)}
          ${!L.length ? vazio : venc ? painelVencimentos(L, hoje, linha) : L.map(linha).join('')}
        </div>
        ${venc ? '' : `<div style="display:flex;flex-direction:column;gap:16px">
          ${painelCartoes()}
          <div class="panel"><h4>${M.uiIc('tabela', '📊', { size: 16 })} Últimos 6 meses ${M.hint('Cor cheia: o que já foi recebido ou pago. Riscado: o que ainda é previsão (a receber ou a pagar).')}</h4><div class="fin-gw"><div class="fin-eixo"><span>${curto(max)}</span><span>${curto(max / 2)}</span><span>0</span></div><div class="fin-graf">${graf.map((g) => `<div class="fg" title="${nomeMes(g.m)}: recebido ${M.reais(g.rec)} · a receber ${M.reais(g.aRec)} · pago ${M.reais(g.pag)} · a pagar ${M.reais(g.aPag)}"><div class="fb">${col('e', g.rec, g.aRec)}${col('s', g.pag, g.aPag)}</div><small>${new Date(g.m + '-15T12:00:00').toLocaleDateString('pt-BR', { month: 'short' }).replace('.', '')}</small></div>`).join('')}</div></div>
            <div class="g-leg" style="margin-top:8px"><span><i style="background:var(--green)"></i>Recebido</span><span><i class="fin-prev-e"></i>A receber (previsto)</span><span><i style="background:var(--red)"></i>Pago</span><span><i class="fin-prev-s"></i>A pagar (previsto)</span></div></div>
          <div class="panel"><h4>${M.uiIc('fin', '🧾', { size: 16 })} Para onde foi o dinheiro ${M.hint('Só as saídas já pagas neste mês. O que ainda não foi pago aparece separado, como previsão.')}</h4>${catsP.length ? barras(catsP, 'fq-pago') : '<small style="color:var(--faint)">Nenhuma saída paga neste mês ainda.</small>'}
            ${catsA.length ? `<h4 class="fin-sub">${M.uiIc('cal', '📅', { size: 15 })} Ainda a pagar (previsto)</h4>${barras(catsA, 'fq-prev')}` : ''}</div>
        </div>`}
      </div>`;

    const go = (n) => { mes = somaMes(mes, n); M.render(); };
    $('#finVisao', v).onclick = (e) => {
      const b = e.target.closest('[data-visao]');
      if (!b || b.dataset.visao === visao) return;
      visao = b.dataset.visao;
      if (visao === 'pessoal' && selecao.client) selecao.client = '';
      todoCliente = false;
      SFX.play('click'); M.render();
    };
    $('#fCartoesBtn', v).onclick = () => M.finCartoes();
    if ($('#fGerCartoes', v)) $('#fGerCartoes', v).onclick = () => M.finCartoes();
    $('#fp').onclick = () => go(-1); $('#fn').onclick = () => go(1); $('#fh').onclick = () => { mes = mesDe(M.today()); M.render(); };
    $('#fAddE').onclick = () => M.finEditar({ escopo: escopoNovoPadrao(), tipo: 'entrada', data: venc || mes === mesDe(hoje) ? hoje : mes + '-01' });
    $('#fAddS').onclick = () => M.finEditar({ escopo: escopoNovoPadrao(), tipo: 'saida', data: venc || mes === mesDe(hoje) ? hoje : mes + '-01' });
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
      const cardCompra = e.target.closest('[data-card-compra]');
      if (cardCompra) {
        const card = cartoes().find((c) => c.id === cardCompra.dataset.cardCompra);
        if (card) return M.finEditar({ escopo: card.escopo, tipo: 'saida', cartaoId: card.id, data: venc || mes === mesDe(hoje) ? hoje : mes + '-01' });
      }
      const cardFat = e.target.closest('[data-card-fatura]');
      if (cardFat) {
        const inv = fin().find((x) => x.id === cardFat.dataset.cardFatura);
        if (inv) return M.finEditar(inv);
      }
      const aplicar = e.target.closest('[data-aplicar-filtro]');
      const remover = e.target.closest('[data-remover-filtro]');
      if (aplicar) {
        const f = filtrosSalvos().find((x) => x.id === aplicar.dataset.aplicarFiltro);
        if (!f) return;
        selecao = Object.fromEntries(FILTROS_FIN.map(([k]) => [k, f[k] || '']));
        modoFin = f.modo === 'venc' ? 'venc' : 'mes';
        todoCliente = !!f.todoCliente;
        if (['empresa', 'pessoal', 'geral'].includes(f.visao)) visao = f.visao;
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
      if (e.target.type === 'checkbox') {
        if (FC.ehCompraCartao(f) || f.dispensado) return;
        return M.finPago(f, e.target.checked);
      }
      if (e.target.closest('[data-fin-abrir]')) M.finEditar(f);
    };
  };

  M.finPago = (f, on) => {
    if (!f || FC.ehCompraCartao(f) || f.dispensado) return;
    FC.definirQuitacao(f, on, M.today(), M.uid);
    M.save(); SFX.play(on ? (f.tipo === 'entrada' ? 'coin' : 'click') : 'undo');
    if (on && f.tipo === 'entrada') FX.burst(null, null, 24, 5);
    M.render();
  };

  // ----- gestão de cartões -----
  M.finCartoes = () => {
    const m = M.modal(`<div class="modal-h"><h2>💳 Cartões de crédito</h2><button class="icon-btn" id="x" aria-label="Fechar">${M.uiIc('fechar', '✕', { size: 16 })}</button></div>
      <div class="modal-b">
        <p style="margin:0;color:var(--dim)">Cadastre o dia de fechamento e o dia de vencimento. Compras no dia do fechamento ou depois vão para a fatura seguinte.</p>
        <div id="fcLista"></div>
        <hr style="border:0;border-top:1px solid var(--edge);margin:4px 0">
        <h4 id="fcTit" style="margin:0">＋ Novo cartão</h4>
        <div class="row">
          <div class="fld"><label for="fcNome">Nome do cartão</label><input type="text" id="fcNome" maxlength="60" placeholder="Ex.: Nubank, Inter PJ"></div>
          <div class="fld"><label for="fcEsc">Escopo</label><select id="fcEsc"><option value="pessoal">${ehMod() ? 'Pessoal' : '🏠 Pessoal'}</option><option value="empresa">${ehMod() ? 'Empresa' : '🏢 Empresa'}</option></select></div>
        </div>
        <div class="row">
          <div class="fld"><label for="fcFech">Dia de fechamento</label><input type="number" id="fcFech" min="1" max="31" value="25"></div>
          <div class="fld"><label for="fcVenc">Dia de vencimento</label><input type="number" id="fcVenc" min="1" max="31" value="5"></div>
        </div>
        <div class="row" style="justify-content:flex-end"><button type="button" class="btn ghost" id="fcCancel" hidden style="${toque}">Cancelar edição</button><button type="button" class="btn" id="fcOk" style="${toque}">✔ Salvar cartão</button></div>
      </div>`, { small: true });
    let editId = '';
    const desenha = () => {
      const L = cartoes();
      $('#fcLista', m).innerHTML = L.length ? L.map((c) => `<div class="fin-card-row" data-c="${esc(c.id)}">
        <div class="fx"><b>💳 ${esc(c.nome)}</b><small>${c.escopo === 'empresa' ? '🏢 Empresa' : '🏠 Pessoal'} · Fecha dia ${c.fechamento} · Vence dia ${c.vencimento}</small></div>
        <button type="button" class="btn ghost sm" data-ce="${esc(c.id)}" style="${toque}">Editar</button>
        <button type="button" class="btn danger sm" data-cd="${esc(c.id)}" style="${toque}" aria-label="Apagar ${esc(c.nome)}">🗑️</button>
      </div>`).join('') : '<small style="color:var(--faint)">Nenhum cartão cadastrado ainda.</small>';
    };
    const limparForm = () => {
      editId = '';
      $('#fcTit', m).textContent = '＋ Novo cartão';
      $('#fcNome', m).value = '';
      $('#fcEsc', m).value = visao === 'empresa' ? 'empresa' : 'pessoal';
      $('#fcFech', m).value = '25';
      $('#fcVenc', m).value = '5';
      $('#fcCancel', m).hidden = true;
    };
    $('#x', m).onclick = () => { M.closeModal(); M.render(); };
    $('#fcCancel', m).onclick = limparForm;
    $('#fcLista', m).onclick = (e) => {
      const ed = e.target.closest('[data-ce]'), del = e.target.closest('[data-cd]');
      if (ed) {
        const c = cartoes().find((x) => x.id === ed.dataset.ce); if (!c) return;
        editId = c.id;
        $('#fcTit', m).textContent = '✏️ Editar cartão';
        $('#fcNome', m).value = c.nome;
        $('#fcEsc', m).value = c.escopo === 'empresa' ? 'empresa' : 'pessoal';
        $('#fcFech', m).value = String(c.fechamento);
        $('#fcVenc', m).value = String(c.vencimento);
        $('#fcCancel', m).hidden = false;
        $('#fcNome', m).focus();
      } else if (del) {
        const c = cartoes().find((x) => x.id === del.dataset.cd); if (!c) return;
        M.paraLixeira('cartao', c);
        M.save(); SFX.play('trash'); desenha(); M.render();
      }
    };
    $('#fcOk', m).onclick = () => {
      const nome = $('#fcNome', m).value.trim();
      if (!nome) return M.falta($('#fcNome', m), '💳 Dê um nome ao cartão');
      const fechamento = Math.min(31, Math.max(1, Math.trunc(+$('#fcFech', m).value || 1)));
      const vencimento = Math.min(31, Math.max(1, Math.trunc(+$('#fcVenc', m).value || 10)));
      const escopo = $('#fcEsc', m).value === 'empresa' ? 'empresa' : 'pessoal';
      if (editId) {
        const c = cartoes().find((x) => x.id === editId);
        if (c) Object.assign(c, { nome, fechamento, vencimento, escopo });
      } else {
        cartoes().push({ id: M.uid(), nome, fechamento, vencimento, escopo });
      }
      sincronizarFaturas();
      M.save(); SFX.play('pop'); limparForm(); desenha(); M.render();
    };
    desenha();
  };

  // ----- lançar / editar -----
  const SERIE_CAMPOS = ['escopo', 'tipo', 'desc', 'valor', 'cat', 'forma', 'client', 'obs', 'destino', 'natureza', 'cartaoId'];
  M.finEditar = (o, volta) => {
    const novo = !o.id, orig = o;
    const f = Object.assign({
      id: M.uid(),
      escopo: o.escopo || escopoNovoPadrao(),
      tipo: 'entrada',
      desc: '',
      valor: 0,
      data: M.today(),
      pago: false,
      pagoEm: '',
      cat: '',
      client: '',
      forma: '',
      serie: '',
      parc: '',
      obs: '',
      destino: '',
      natureza: '',
      dispensado: false,
      cartaoId: '',
      faturaMes: '',
      faturaCartaoId: '',
    }, o, volta && volta.f);
    if (Array.isArray(o.baixas) && !(volta && volta.f && Array.isArray(volta.f.baixas))) f.baixas = JSON.parse(JSON.stringify(o.baixas));
    if (Array.isArray(o.baixasDel) && !(volta && volta.f && Array.isArray(volta.f.baixasDel))) f.baixasDel = o.baixasDel.slice();
    f.escopo = FC.escopoDe(f);

    const C = M.db.clients || [];
    const rot = () => (f.tipo === 'entrada' ? ['Data / vencimento', 'Já recebi (quitação total)'] : ['Vencimento', 'Já paguei (quitação total)']);
    const serieHTML = () => {
      const S = novo ? [] : serieDe(orig); if (!S.length) return '';
      const ult = S[S.length - 1].data;
      if (orig.parc) { const [a, b] = String(orig.parc).split('/'); return `<div class="fin-serie" id="fse"><span>${M.uiIc('fin', '💳', { size: 15 })} <b>Parcela ${esc(a)} de ${esc(b || a)}</b> · a última vence em ${mmAAAA(ult)}</span></div>`; }
      return `<div class="fin-serie" id="fse"><span>${M.uiIc('repetir', '🔁', { size: 15 })} <b>Conta fixa: prevista até ${mmAAAA(ult)}</b></span><button type="button" class="btn ghost sm" id="fren" style="flex:none">${M.uiIc('novo', '＋', { size: 14 })} Renovar por mais 12 meses</button><small>Para pular um mês, apague só o lançamento daquele mês (Apagar e depois “Apagar só este”).</small></div>`;
    };
    const versaoHTML = () => {
      if (novo) return '';
      const V = VERSOES.grupo(fin(), orig), conta = M.conta('fin', orig);
      if (V.length < 2 && conta) return '';
      const outras = V.filter((x) => x.id !== orig.id).map((x) => `${M.reais(x.valor)} em ${esc(x.data.split('-').reverse().join('/'))}, ${FC.estadoDe(x, M.today(), FC.escopoDe(x)).rotulo.toLowerCase()}`).join('; ');
      return `<div class="fin-serie" id="fTrz"><span>${conta ? '🔀 <b>Este lançamento tem outra versão.</b> Esta é a que conta; a outra fica guardada e não entra nas contas, para não somar duas vezes.' : V.length < 2 ? '🔀 <b>Veio do outro computador</b>, e o daqui está na Lixeira. Não entra nas contas.' : '🔀 <b>Esta é a outra versão do mesmo lançamento.</b> Ela não entra nas contas, para não somar duas vezes.'}${outras ? ' A outra: ' + outras + '.' : ''}</span>${conta && !V.some((x) => x.trazido) ? '' : `<button type="button" class="btn ghost sm" id="fTrzOk">${conta ? 'Manter esta' : V.length < 2 ? 'Passar a contar' : 'Contar esta no lugar da outra'}</button>`}</div>`;
    };
    const ehFatura = FC.ehFaturaCartao(f);
    const faturaItens = ehFatura ? finValidos().filter((x) => FC.ehCompraCartao(x) && x.cartaoId === f.faturaCartaoId && x.faturaMes === f.faturaMes && !x.dispensado) : [];
    const faturaHTML = ehFatura ? `<div class="fin-serie"><span>💳 <b>Fatura do cartão (${mmAAAA((f.faturaMes || mesDe(f.data)) + '-01')})</b> · ${faturaItens.length ? `${faturaItens.length} ite${faturaItens.length > 1 ? 'ns' : 'm'} somando ${M.reais(faturaItens.reduce((s, x) => s + FC.previstoCentavos(x), 0) / 100)}` : 'lançamento manual de fatura'}</span></div>` : '';

    const m = M.modal(`<div class="modal-h"><h2>${novo ? 'Novo lançamento' : 'Editar lançamento'}</h2><button class="icon-btn" id="x" title="Fechar (Esc)" aria-label="Fechar">${M.uiIc('fechar', '✕', { size: 16 })}</button></div><div class="modal-b">
      <div class="seg fin-tipo" id="fEsc" role="group" aria-label="Escopo"><button type="button" data-esc="empresa" class="${f.escopo === 'empresa' ? 'on' : ''}">${M.uiIc('empresa', '🏢')} Empresa</button><button type="button" data-esc="pessoal" class="${f.escopo === 'pessoal' ? 'on' : ''}">${M.uiIc('home', '🏠')} Pessoal</button></div>
      <div class="seg fin-tipo" id="ft" role="group" aria-label="Tipo de lançamento"><button type="button" data-t="entrada" class="${f.tipo === 'entrada' ? 'on' : ''}">${M.uiIc('entrada', '＋', { size: 15 })} Entrada</button><button type="button" data-t="saida" class="${f.tipo === 'saida' ? 'on' : ''}">${M.uiIc('saida', '−', { size: 15 })} Saída</button></div>
      ${serieHTML()}
      ${versaoHTML()}
      ${faturaHTML}
      <div id="fRetWrap" class="fin-ret-box" ${f.escopo === 'empresa' && f.tipo === 'saida' && !ehFatura ? '' : 'hidden'}>
        <div class="cfg-row" style="border:0;padding:0"><label class="l" for="fRet">${ehMod() ? '' : '🔄 '}Transferir para o Pessoal (retirada)</label>${M.sw('fRet', f.destino === 'pessoal')}</div>
        <div class="fld" id="fNatWrap" ${f.destino === 'pessoal' ? '' : 'hidden'} style="margin-top:8px"><label for="fNat">Tipo de retirada</label><select id="fNat"><option value="pro-labore" ${f.natureza !== 'distribuicao' ? 'selected' : ''}>Pró-labore</option><option value="distribuicao" ${f.natureza === 'distribuicao' ? 'selected' : ''}>Distribuição de lucro</option></select><small style="color:var(--faint)">Sai do caixa da Empresa, entra no Pessoal e não duplica na Visão Geral.</small></div>
      </div>
      <div class="com-mic"><input type="text" id="fd" aria-label="Descrição do lançamento" placeholder="Descrição do lançamento" value="${esc(f.desc)}">${M.micBtn('#fd')}</div>
      <div class="row"><div class="fld"><label for="fv">Valor previsto (R$)</label><input type="text" id="fv" inputmode="decimal" placeholder="0,00" value="${f.valor ? reaisDigitados.format(f.valor) : ''}"></div>
        <div class="fld"><label for="fdt" id="fdtL">${rot()[0]}</label><input type="date" id="fdt" value="${M.dia(f.data)}"></div></div>
      <div class="row"><div class="fld"><label for="fc">Categoria</label><select id="fc"></select></div><div class="fld"><label for="ffo">Forma</label><select id="ffo"><option value="">—</option>${(f.forma && !M.FORMAS.includes(f.forma) ? [f.forma].concat(M.FORMAS) : M.FORMAS).map((x) => `<option ${x === f.forma ? 'selected' : ''}>${esc(x)}</option>`).join('')}</select></div></div>
      <div class="fld" id="fCardWrap" ${f.tipo === 'saida' && !ehFatura && f.destino !== 'pessoal' ? '' : 'hidden'}>
        <label for="fCard">Cartão de crédito (opcional)</label>
        <select id="fCard"><option value="">— Não é compra no cartão —</option>${(() => {
          const opcs = cartoes().map((c) => `<option value="${esc(c.id)}" ${c.id === f.cartaoId ? 'selected' : ''}>${ehMod() ? '' : '💳 '}${esc(c.nome)} (${c.escopo === 'empresa' ? 'Empresa' : 'Pessoal'}, fecha dia ${c.fechamento})</option>`);
          if (f.cartaoId && !cartoes().some((c) => c.id === f.cartaoId)) {
            const noLixo = (M.db.trash || []).find((t) => t && t.kind === 'cartao' && t.data && t.data.id === f.cartaoId)?.data;
            opcs.push(`<option value="${esc(f.cartaoId)}" selected>${ehMod() ? '' : '💳 '}${esc(noLixo ? noLixo.nome + ' (na lixeira)' : 'Cartão na lixeira/indisponível')}</option>`);
          }
          return opcs.join('');
        })()}</select>
        <small id="fFatInfo" style="color:var(--faint)"></small>
      </div>
      ${C.length ? `<div class="fld" id="fCliWrap" ${f.destino === 'pessoal' ? 'hidden' : ''}><label for="fcl">Cliente</label><select id="fcl"><option value="">— nenhum —</option>${C.map((c) => `<option value="${esc(c.id)}" ${c.id === f.client ? 'selected' : ''}>${esc(c.nome || 'Sem nome')}</option>`).join('')}</select></div>` : ''}
      ${novo ? `<div class="row"><div class="fld"><label for="fr">Repetir ${M.hint('Todo mês: cria os próximos 12 meses (bom para mensalidades e contas fixas); depois dá para renovar por mais 12 abrindo qualquer um deles. Parcelado: você coloca o valor total e ele divide em parcelas mensais.')}</label><select id="fr" aria-label="Repetir"><option value="">Não repete</option><option value="mes">Todo mês (12 meses)</option><option value="parc">Parcelado</option></select></div><div class="fld" id="fnp" hidden><label for="fpn">Nº de parcelas</label><input type="number" id="fpn" min="2" max="48" value="3"></div></div>` : ''}
      <div id="fPagSection">
        <div class="cfg-row" style="border:0;padding:0"><label class="l" for="fpg" id="fpgL">${rot()[1]}</label>${M.sw('fpg', f.pago)}</div>
        <div class="cfg-row" style="border:0;padding:4px 0 0"><label class="l" for="fDisp">Dispensado (não soma nos totais)</label>${M.sw('fDisp', !!f.dispensado)}</div>
        <div class="fin-baixas" id="fBaixasBox"></div>
      </div>
      <textarea id="fo" aria-label="Observação" placeholder="Observação (opcional)" style="min-height:50px;font-family:var(--f)">${esc(f.obs || '')}</textarea>
      <div class="row" style="justify-content:space-between">${novo ? '<span></span>' : `<button type="button" class="btn danger" id="fdel" style="flex:none">${M.uiIc('apagar', '🗑️', { size: 15 })} Apagar</button>`}<button type="button" class="btn" id="fok" style="flex:none">${novo ? M.uiIc('novo', '＋', { size: 15 }) + ' Adicionar' : M.uiIc('check', '✔', { size: 15 }) + ' Salvar'}</button></div></div>`, { small: true, onClose: volta?.onClose });

    if (ehMod()) {
      const acoes = $('#fok', m).parentElement;
      acoes.className = 'fin-acoes';
      m.append(acoes);
    }
    const atualizarSelecao = (grupo, selecionado) => {
      $$(grupo + ' button', m).forEach((botao) => {
        botao.classList.toggle('on', botao === selecionado);
        botao.setAttribute('aria-pressed', String(botao === selecionado));
      });
    };
    atualizarSelecao('#fEsc', $('#fEsc .on', m));
    atualizarSelecao('#ft', $('#ft .on', m));
    const catDe = { [f.tipo]: f.cat };
    const cats = () => { const sel = catDe[f.tipo] || '', L = M.FIN_CAT[f.tipo]; $('#fc', m).innerHTML = (sel && !L.includes(sel) ? [sel].concat(L) : L).map((c) => `<option ${c === sel ? 'selected' : ''}>${esc(c)}</option>`).join(''); };
    cats();

    const atualizaFaturaInfo = () => {
      const cardId = $('#fCard', m) ? $('#fCard', m).value : '';
      const ehCompra = f.tipo === 'saida' && !ehFatura && f.destino !== 'pessoal' && !!cardId;
      $('#fPagSection', m).hidden = ehCompra;
      const info = $('#fFatInfo', m);
      if (!info) return;
      if (!ehCompra) { info.textContent = ''; return; }
      const card = cartoes().find((c) => c.id === cardId);
      const dataAt = $('#fdt', m).value || M.today();
      if (card) {
        const fm = FC.faturaMesDe(dataAt, card.fechamento, card.vencimento);
        f.faturaMes = fm;
        info.textContent = `Entra na fatura de ${mmAAAA(fm + '-01')} (venc. dia ${card.vencimento}). O caixa movimenta ao pagar a fatura.`;
      } else {
        f.faturaMes = f.faturaMes || mesDe(dataAt);
        info.textContent = `Cartão na lixeira · mantido na fatura de ${mmAAAA(f.faturaMes + '-01')}.`;
      }
    };

    const desenhaBaixas = () => {
      const box = $('#fBaixasBox', m); if (!box) return;
      if ($('#fDisp', m)?.checked) {
        box.innerHTML = '<small style="color:var(--faint)">Lançamento dispensado: fica visível na lista e não entra nas somas.</small>';
        return;
      }
      f.valor = M.lerValor($('#fv', m).value);
      const prevC = FC.previstoCentavos(f);
      const realC = FC.realizadoCentavos(f);
      const faltaC = FC.faltaCentavos(f);
      const excC = FC.excedenteCentavos(f);
      const legId = 'legado-' + String(f.id || '');
      const listaBx = Array.isArray(f.baixas) ? f.baixas : (f.pago && prevC > 0 ? [{ id: legId, data: f.pagoEm || f.data, centavos: prevC, legado: true }] : []);
      const resumoTxt = `Previsto: <b>${M.reais(prevC / 100)}</b> · Realizado: <b>${M.reais(realC / 100)}</b> · ${excC > 0 ? `Excedente: <b>+${M.reais(excC / 100)}</b>` : `Falta: <b>${M.reais(faltaC / 100)}</b>`}`;
      const sugVal = faltaC > 0 ? reaisDigitados.format(faltaC / 100) : '';
      box.innerHTML = `<div class="fin-bx-res">${resumoTxt}</div>
        ${listaBx.length ? `<div class="fin-bx-lista">${listaBx.map((b) => `<div class="fin-bx-it"><span>${esc(fmtDM(b.data))} · <b>${M.reais(b.centavos / 100)}</b>${b.legado ? ' <small>(quitação anterior)</small>' : ''}</span><button type="button" class="btn ghost sm" data-bx-del="${esc(b.id)}" style="${toque}" aria-label="Estornar baixa">Estornar</button></div>`).join('')}</div>` : ''}
        <div class="row fin-bx-add" style="align-items:flex-end;margin-top:6px">
          <div class="fld"><label for="fBxDt">Data da baixa</label><input type="date" id="fBxDt" value="${M.today()}"></div>
          <div class="fld"><label for="fBxVal">Valor da baixa (R$)</label><input type="text" id="fBxVal" inputmode="decimal" placeholder="0,00" value="${sugVal}"></div>
          <button type="button" class="btn ghost sm" id="fBxAdd" style="${toque};flex:none">＋ Registrar baixa</button>
        </div>`;
      $('#fpg', m).checked = FC.quitado(f);
    };

    const atualizaContexto = () => {
      const retWrap = $('#fRetWrap', m), cardWrap = $('#fCardWrap', m), cliWrap = $('#fCliWrap', m), natWrap = $('#fNatWrap', m);
      const podeRet = f.escopo === 'empresa' && f.tipo === 'saida' && !ehFatura;
      if (retWrap) retWrap.hidden = !podeRet;
      if (!podeRet && $('#fRet', m)) { $('#fRet', m).checked = false; f.destino = ''; f.natureza = ''; }
      f.destino = podeRet && $('#fRet', m)?.checked ? 'pessoal' : '';
      f.natureza = f.destino === 'pessoal' ? ($('#fNat', m)?.value || 'pro-labore') : '';
      if (natWrap) natWrap.hidden = f.destino !== 'pessoal';
      if (cliWrap) cliWrap.hidden = f.destino === 'pessoal';
      if (cardWrap) cardWrap.hidden = !(f.tipo === 'saida' && !ehFatura && f.destino !== 'pessoal');
      if (f.destino === 'pessoal' && $('#fCard', m)) $('#fCard', m).value = '';
      atualizaFaturaInfo();
      desenhaBaixas();
    };

    const le = () => {
      const val = M.lerValor($('#fv', m).value);
      const cardId = f.tipo === 'saida' && !ehFatura && f.destino !== 'pessoal' && $('#fCard', m) ? $('#fCard', m).value : '';
      const disp = !cardId && !!$('#fDisp', m)?.checked;
      const x = {
        escopo: f.escopo,
        tipo: f.tipo,
        desc: $('#fd', m).value.trim(),
        valor: val,
        data: $('#fdt', m).value || M.today(),
        cat: $('#fc', m).value,
        forma: $('#ffo', m).value,
        obs: $('#fo', m).value.trim(),
        destino: f.destino || '',
        natureza: f.destino === 'pessoal' ? ($('#fNat', m)?.value || 'pro-labore') : '',
        dispensado: disp,
        cartaoId: cardId,
        faturaMes: ehFatura ? (f.faturaMes || '') : (cardId ? (f.faturaMes || '') : ''),
      };
      if ($('#fcl', m)) x.client = f.destino === 'pessoal' ? '' : $('#fcl', m).value;
      if (Array.isArray(f.baixas)) {
        x.baixas = f.baixas.slice();
        if (Array.isArray(f.baixasDel)) x.baixasDel = f.baixasDel.slice();
        const tmp = Object.assign({}, f, x);
        FC.recalcularPago(tmp);
        x.pago = tmp.pago;
        x.pagoEm = tmp.pagoEm;
      } else {
        x.pago = !disp && !cardId && $('#fpg', m).checked;
        x.pagoEm = x.pago ? (f.pagoEm || M.today()) : '';
      }
      return x;
    };

    const ini = (volta && volta.ini) || le();
    const mexeu = () => $('#fd', m).dispatchEvent(new Event('change', { bubbles: true }));
    if (volta?.f) { const a = le(); if (Object.keys(ini).some((k) => JSON.stringify(a[k]) !== JSON.stringify(ini[k]))) mexeu(); }

    $('#x', m).onclick = () => { M.closeModal(); if (!volta?.onClose && M.cliAberto) M.openClient(M.cliAberto); };

    $('#fEsc', m).onclick = (e) => {
      const b = e.target.closest('[data-esc]'); if (!b || b.dataset.esc === f.escopo) return;
      f.escopo = b.dataset.esc;
      atualizarSelecao('#fEsc', b);
      atualizaContexto(); mexeu();
    };
    $('#ft', m).onclick = (e) => {
      const b = e.target.closest('[data-t]'); if (!b || b.dataset.t === f.tipo) return;
      catDe[f.tipo] = $('#fc', m).value; f.tipo = b.dataset.t;
      atualizarSelecao('#ft', b); cats();
      $('#fdtL', m).textContent = rot()[0]; $('#fpgL', m).textContent = rot()[1];
      atualizaContexto(); mexeu();
    };
    if ($('#fRet', m)) $('#fRet', m).onchange = () => {
      if ($('#fRet', m).checked && !$('#fd', m).value.trim()) {
        $('#fd', m).value = $('#fNat', m)?.value === 'distribuicao' ? 'Distribuição de lucro' : 'Pró-labore';
      }
      atualizaContexto(); mexeu();
    };
    if ($('#fNat', m)) $('#fNat', m).onchange = () => { atualizaContexto(); mexeu(); };
    if ($('#fCard', m)) $('#fCard', m).onchange = () => { atualizaContexto(); mexeu(); };
    $('#fdt', m).onchange = () => { atualizaFaturaInfo(); mexeu(); };
    $('#fv', m).oninput = () => { desenhaBaixas(); };
    $('#fDisp', m).onchange = () => {
      f.dispensado = $('#fDisp', m).checked;
      if (f.dispensado) $('#fpg', m).checked = false;
      desenhaBaixas(); mexeu();
    };
    $('#fpg', m).onchange = () => {
      f.valor = M.lerValor($('#fv', m).value);
      FC.definirQuitacao(f, $('#fpg', m).checked, M.today(), M.uid);
      if ($('#fDisp', m)) $('#fDisp', m).checked = false;
      desenhaBaixas(); mexeu();
    };
    $('#fBaixasBox', m).onclick = (e) => {
      const del = e.target.closest('[data-bx-del]');
      if (del) {
        f.valor = M.lerValor($('#fv', m).value);
        FC.removerBaixa(f, del.dataset.bxDel, M.uid, f.data);
        desenhaBaixas(); mexeu();
        return;
      }
      if (e.target.closest('#fBxAdd')) {
        const val = M.lerValor($('#fBxVal', m).value);
        if (!(val > 0)) return M.falta($('#fBxVal', m), '💰 Informe um valor maior que zero para a baixa');
        f.valor = M.lerValor($('#fv', m).value);
        if (!(f.valor > 0)) return M.falta($('#fv', m), '💰 Coloque o valor previsto primeiro');
        const dt = $('#fBxDt', m).value || M.today();
        FC.registrarBaixa(f, { id: M.uid(), data: dt, centavos: Math.round(val * 100) }, M.uid);
        if ($('#fDisp', m)) $('#fDisp', m).checked = false;
        desenhaBaixas(); mexeu();
      }
    };
    if ($('#fr', m)) $('#fr', m).onchange = (e) => { $('#fnp', m).hidden = e.target.value !== 'parc'; };
    const ligaSerie = () => {
      const b = $('#fren', m); if (!b) return;
      b.onclick = () => { const ate = M.finRenovar(orig, 12); if (!ate) return; M.save(); SFX.play('pop'); M.render(); $('#fse', m).outerHTML = serieHTML(); ligaSerie(); M.toast(`🔁 Conta fixa renovada até ${mmAAAA(ate)}`); };
    };
    ligaSerie();
    atualizaContexto();
    m.rascunho = {
      origem: novo ? '' : JSON.stringify([orig.id, orig.baixas, orig.baixasDel, orig.updated]),
      guardar: (valores) => ({
        valores, escopo: f.escopo, tipo: f.tipo, baixas: f.baixas, baixasDel: f.baixasDel,
      }),
      recuperar: ({ valores, escopo, tipo, baixas, baixasDel }) => {
        if (!valores || !['entrada', 'saida'].includes(tipo) || !['empresa', 'pessoal'].includes(escopo)) return false;
        for (const nome of ['fCard', 'fcl', 'ffo', 'fr', 'fNat']) {
          const seletor = $('#' + nome, m);
          if (valores[nome] && !Array.from(seletor?.options || []).some((opcao) => opcao.value === valores[nome])) return false;
        }
        if (valores.fc && !M.FIN_CAT[tipo].includes(valores.fc) && valores.fc !== orig.cat) return false;
        $('#fEsc [data-esc="' + escopo + '"]', m).click();
        $('#ft [data-t="' + tipo + '"]', m).click();
        for (const campo of m.querySelectorAll('.modal-b input, .modal-b select, .modal-b textarea')) {
          if (!Object.hasOwn(valores, campo.id)) continue;
          if (campo.type === 'checkbox') campo.checked = !!valores[campo.id];
          else campo.value = valores[campo.id];
        }
        f.valor = M.lerValor($('#fv', m).value);
        f.dispensado = $('#fDisp', m).checked;
        if (Array.isArray(baixas)) f.baixas = FC.normBaixas(baixas);
        if (Array.isArray(baixasDel)) f.baixasDel = baixasDel.filter((identificador) => typeof identificador === 'string');
        FC.recalcularPago(f);
        atualizaContexto();
        if ($('#fr', m)) $('#fnp', m).hidden = $('#fr', m).value !== 'parc';
        for (const nome of ['fBxDt', 'fBxVal']) {
          const campo = $('#' + nome, m);
          if (campo && Object.hasOwn(valores, nome)) campo.value = valores[nome];
        }
        mexeu();
        $('#fd', m).focus();
        return true;
      },
    };
    $('#fd', m).focus();

    const fecha = () => { M.closeModal(); M.render(); if (!volta?.onClose && M.cliAberto) M.openClient(M.cliAberto); };
    const ok = async () => {
      const x = le();
      if (!(x.valor > 0) && !x.dispensado) return M.falta($('#fv', m), $('#fv', m).value.trim() ? '💰 O valor precisa ser maior que zero' : '💰 Coloque o valor primeiro');
      if (x.cartaoId) {
        const card = cartoes().find((c) => c.id === x.cartaoId);
        x.faturaMes = card ? FC.faturaMesDe(x.data, card.fechamento, card.vencimento) : (x.faturaMes || mesDe(x.data));
        delete x.baixas; delete x.baixasDel; x.pago = false; x.pagoEm = ''; x.dispensado = false;
      }
      if (novo) {
        Object.assign(f, x);
        const rep = $('#fr', m) ? $('#fr', m).value : '';
        const n = rep === 'mes' ? 12 : rep === 'parc' ? Number($('#fpn', m).value) : 1;
        if (rep === 'parc' && (!Number.isInteger(n) || n < 2 || n > 48)) return M.falta($('#fpn', m), 'Informe de 2 a 48 parcelas inteiras.');
        const serie = n > 1 ? M.uid() : '', dia = +f.data.slice(8), ym = mesDe(f.data);
        const total = Math.round(f.valor * 100), cadaCentavos = rep === 'parc' ? Math.floor(total / n) : total;
        const cada = cadaCentavos / 100;
        if (!(cada > 0) && !f.dispensado) return M.falta($('#fpn', m), '💳 O valor é pequeno demais para tantas parcelas');
        const card = f.cartaoId ? cartoes().find((c) => c.id === f.cartaoId) : null;
        const fatBase = card ? FC.faturaMesDe(f.data, card.fechamento, card.vencimento) : '';
        let fim = f.data;
        for (let i = 0; i < n; i++) {
          fim = i ? diaNoMes(somaMes(ym, i), dia) : f.data;
          const item = Object.assign({}, f, {
            valor: rep === 'parc' && i === n - 1 ? (total - cadaCentavos * (n - 1)) / 100 : cada,
            id: i ? M.uid() : f.id,
            serie,
            oc: somaMes(mesDe(f.data), i),
            data: fim,
            pago: i ? false : f.pago,
            pagoEm: i ? '' : f.pagoEm,
            parc: rep === 'parc' ? `${i + 1}/${n}` : '',
          });
          if (i) { delete item.baixas; delete item.baixasDel; }
          else if (Array.isArray(f.baixas)) item.baixas = JSON.parse(JSON.stringify(f.baixas));
          if (card && fatBase) item.faturaMes = somaMes(fatBase, i);
          fin().push(item);
        }
        if (card) sincronizarFaturas();
        M.save(); SFX.play('pop'); fecha();
        if (n > 1) M.toast(rep === 'mes' ? `🔁 Conta fixa lançada até ${mmAAAA(fim)}` : `💳 ${M.reais(f.valor)} em ${n} parcelas`);
        return;
      }

      const px = proximos(orig), mud = SERIE_CAMPOS.filter((k) => k in x && x[k] !== ini[k]);
      let todos = false;
      if (px.length && mud.length) {
        const r = await M.escolha(`Este lançamento faz parte de ${orig.parc ? 'um parcelamento' : 'uma conta fixa'}. A mudança vale só para este ou também para ${eProx(px.length)}?`, [{ k: 'um', t: '✔ Mudar só este' }, { k: 'todos', t: `✔ Mudar este e ${eProx(px.length)}` }], 'Mudar a série?');
        if (!r) return M.finEditar(orig, { ...volta, f: x, ini });
        todos = r === 'todos';
      }
      const real = fin().find((y) => y.id === orig.id) || orig;
      if (real.serie && !real.parc && !real.oc && x.data !== real.data) real.oc = mesDe(real.data);
      Object.assign(real, x);
      if (!Array.isArray(x.baixas)) { delete real.baixas; }
      if (!Array.isArray(x.baixasDel)) { delete real.baixasDel; }
      if (todos) {
        px.forEach((p) => {
          mud.forEach((k) => { p[k] = x[k]; });
          if (x.cartaoId) {
            const card = cartoes().find((c) => c.id === x.cartaoId);
            p.faturaMes = card ? FC.faturaMesDe(p.data, card.fechamento, card.vencimento) : mesDe(p.data);
          } else {
            p.faturaMes = '';
          }
        });
      }
      sincronizarFaturas();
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
        if (!r) return M.finEditar(orig, { ...volta, f: x, ini });
        if (r === 'todos') alvo = [orig].concat(px);
      }
      alvo.forEach((x) => M.paraLixeira('fin', x));
      sincronizarFaturas();
      M.save(); SFX.play('trash'); M.closeModal(); M.render();
      M.toast(`🗑️ ${alvo.length > 1 ? alvo.length + ' lançamentos' : 'Lançamento'} para a lixeira`);
    };
  };

  const reaisDigitados = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const camposMonetarios = '#fv, #fBxVal, #oppValor, input[inputmode="decimal"][data-k="pro"], input[inputmode="decimal"][data-k="custos"]';
  document.addEventListener('beforeinput', (event) => {
    const campo = event.target;
    if (!campo.matches(camposMonetarios) || campo.selectionStart !== campo.selectionEnd) return;
    const pos = campo.selectionStart;
    if (event.inputType === 'deleteContentBackward' && /[.,]/.test(campo.value[pos - 1])) campo.setSelectionRange(pos - 2, pos);
    if (event.inputType === 'deleteContentForward' && /[.,]/.test(campo.value[pos])) campo.setSelectionRange(pos, pos + 2);
  }, true);
  document.addEventListener('input', (event) => {
    const campo = event.target;
    if (event.isComposing || !campo.matches(camposMonetarios)) return;
    const texto = campo.value;
    const digitos = texto.replace(/\D/g, '');
    if (!digitos || (event.inputType?.startsWith('delete') && /^0+$/.test(digitos))) { campo.value = ''; return; }
    const colado = event.inputType === 'insertFromPaste' || event.data?.length > 1;
    const formatado = colado && (!event.data || texto.trim() === event.data.trim());
    const valor = formatado ? M.lerValor(texto) : Number(digitos) / 100 * (texto.includes('-') ? -1 : 1);
    if (!Number.isFinite(valor)) return;
    let direita = texto.slice(campo.selectionStart).replace(/\D/g, '').length;
    campo.value = reaisDigitados.format(valor);
    let pos = campo.value.length;
    while (pos && direita > 0) {
      if (/\d/.test(campo.value[--pos])) direita--;
    }
    campo.setSelectionRange(pos, pos);
  }, true);

  // ----- calculadora de preço (valor da hora e do projeto) -----
  M.calcPreco = () => {
    const s = M.db.settings, c = Object.assign({ pro: 3000, custos: 500, imp: 6, res: 10, h: 6, d: 5, f: 4, horas: 10 }, s.calc || {});
    const m = M.modal(`<div class="modal-h"><h2>${M.uiIc('calculadora', '🧮')} Quanto cobrar</h2><button class="icon-btn" id="x" aria-label="Fechar">${M.uiIc('fechar', '✕', { size: 16 })}</button></div><div class="modal-b">
      <div class="row"><div class="fld"><label>Quanto quer ganhar por mês (R$)</label><input type="text" inputmode="decimal" data-k="pro" value="${reaisDigitados.format(c.pro)}"></div><div class="fld"><label>Custos fixos do trabalho (R$/mês) ${M.hint('Ferramentas, internet, luz, equipamento dividido por mês, contador…')}</label><input type="text" inputmode="decimal" data-k="custos" value="${reaisDigitados.format(c.custos)}"></div></div>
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
    const campos = [['escopo', 'Escopo'], ['data', 'Data'], ['desc', 'Descrição'], ['valor', 'Valor'], ['tipo', 'Tipo'],
      ['cat', 'Categoria'], ['client', 'Cliente'], ['forma', 'Forma'], ['realizado', 'Realizado'], ['pago', 'Situação'], ['pagoEm', 'Pago em'], ['parc', 'Parcela'], ['obs', 'Observação']];
    const m = M.modal(`<div class="modal-h"><h2>Prévia da importação CSV</h2><button id="csvX" class="icon-btn" style="${toque}" aria-label="Fechar">✕</button></div>
      <div class="modal-b fin-csv-prev">
        <div class="toolbar" style="flex-wrap:wrap;margin:0">
          <label>Separador <select id="csvSep" style="${toque}">${opcoes(csv.SEPARADORES, separador)}</select></label>
          <label>Escopo padrão (se o CSV não disser) <select id="csvEscopo" style="${toque}">${opcoes([['empresa', '🏢 Empresa'], ['pessoal', '🏠 Pessoal']], escopoNovoPadrao())}</select></label>
        </div>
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
      const escopoPadrao = $('#csvEscopo', m).value === 'pessoal' ? 'pessoal' : 'empresa';
      ({ itens, ignoradas } = csv.prepararImportacao(rows, map, fin(), new Set(finValidos().map((f) => f.id)), M.norm, headers.length, { escopoPadrao, clientes: M.db.clients || [] }));
      const mapeado = map.data >= 0 && map.valor >= 0;
      $('#csvMap', m).open ||= !mapeado;
      $('#csvLinhas', m).innerHTML = (mapeado ? '' : '<p>Escolha as colunas de data e valor para continuar.</p>') + itens.map((it, i) => {
        if (it.erro) return `<div class="panel" style="margin-bottom:6px">
          <b>Linha ${it.linha} · ${esc(it.erro)}</b><div>${esc(it.campos.join(' · '))}</div></div>`;
        const op = [['pular', 'Pular'], ['criar', 'Criar lançamento']];
        for (const f of it.candidatos) {
          const falta = FC.faltaCentavos(f) / 100;
          op.push(['baixar:' + f.id, 'Dar baixa · ' + f.data + ' · ' + (f.desc || 'Sem descrição') + ' (falta ' + M.reais(falta) + ')']);
        }
        const escTxt = it.escopo === 'pessoal' ? '🏠 Pessoal' : '🏢 Empresa';
        const cliNome = it.client ? (M.client(it.client)?.nome || '') : '';
        return `<div class="panel" style="margin-bottom:6px">
          <div><b>${esc(it.desc || 'Sem descrição')}</b> · ${M.reais(it.valor)} · ${it.tipo === 'saida' ? 'Saída' : 'Entrada'} · ${escTxt}</div>
          <small>Linha ${it.linha} · ${esc(it.data)} · ${rotulos[it.classificacao]}${cliNome ? ' · ' + esc(cliNome) : ''}${it.parc ? ' · parc. ' + esc(it.parc) : ''}</small>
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
    $('#csvEscopo', m).onchange = atualizar;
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
      const saldoProv = new Map();
      // Revalida o lote inteiro antes da primeira mutação.
      for (const it of baixar) {
        const f = validos.get(it.alvoId);
        const cents = Math.round(it.valor * 100);
        if (!f || f.dispensado || FC.ehCompraCartao(f) || FC.escopoDe(f) !== it.escopo || f.tipo !== it.tipo
          || (it.clientRaw && f.client && f.client !== it.client)
          || Math.abs(Date.parse(f.data) - Date.parse(it.data)) > 3 * 86400000 || cents <= 0) {
          return M.toast('⚠️ Um lançamento mudou, pertence a outro cliente ou é de outro escopo. Confira a prévia novamente.');
        }
        const disp = saldoProv.has(f.id) ? saldoProv.get(f.id) : FC.faltaCentavos(f);
        if (cents > disp) {
          return M.toast('⚠️ As baixas somam mais do que falta pagar no destino. Confira a prévia.');
        }
        saldoProv.set(f.id, disp - cents);
      }
      if (!criar.length && !baixar.length) return;
      for (const it of criar) {
        const novoItem = {
          id: M.uid(),
          escopo: it.escopo,
          data: it.data,
          tipo: it.tipo,
          valor: it.valor,
          desc: it.desc,
          cat: it.cat,
          forma: it.forma,
          pago: false,
          pagoEm: '',
          dispensado: !!it.dispensado,
          client: it.client || '',
          serie: '',
          parc: it.parc || '',
          obs: it.obs || '',
        };
        const bxCents = it.pago ? Math.round(it.valor * 100) : (it.realizadoCents || 0);
        if (bxCents > 0 && !it.dispensado) {
          FC.registrarBaixa(novoItem, { id: M.uid(), data: it.pagoEm || it.data, centavos: bxCents }, M.uid);
        }
        fin().push(novoItem);
      }
      for (const it of baixar) {
        const f = validos.get(it.alvoId);
        FC.registrarBaixa(f, { id: M.uid(), data: it.pagoEm || it.data, centavos: Math.round(it.valor * 100) }, M.uid);
      }
      M.save(); M.closeModal(); M.render();
      M.toast(`✅ ${criar.length} lançamentos criados · ${baixar.length} baixas`);
    };
    escolherSeparador();
  }

  // ----- planilha (CSV abre no Excel e no Google Planilhas) -----
  function csv() {
    const L = fin().filter((f) => mesDe(f.data) === mes && FC.visivelNoEscopo(f, visao)).sort((a, b) => a.data.localeCompare(b.data));
    const q = (s) => '"' + String(s == null ? '' : s).replace(/"/g, '""') + '"', vale = M.valem('fin');
    const linhas = [['Escopo', 'Data', 'Tipo', 'Descrição', 'Categoria', 'Cliente', 'Forma', 'Valor', 'Realizado', 'Falta', 'Situação', 'Pago em', 'Parcela', 'Observação'].map(q).join(';')];
    const fmtNum = (n) => Number(n || 0).toFixed(2).replace('.', ',');
    const val = (f) => fmtNum(f.tipo === 'entrada' ? f.valor : -f.valor);
    L.forEach((f) => {
      const est = FC.estadoDe(f, M.today(), visao);
      const real = FC.realizadoCentavos(f) / 100, falta = FC.faltaCentavos(f) / 100;
      linhas.push([
        FC.escopoDe(f) === 'pessoal' ? 'Pessoal' : 'Empresa',
        f.data.split('-').reverse().join('/'),
        f.tipo === 'entrada' ? 'Entrada' : 'Saída',
        f.desc,
        f.cat,
        f.client && M.client(f.client) ? M.client(f.client).nome : '',
        f.forma,
        vale.has(f.id) ? val(f) : '',
        vale.has(f.id) ? fmtNum(real) : '',
        vale.has(f.id) ? fmtNum(falta) : '',
        vale.has(f.id) ? est.rotulo : 'Outra versão (não conta): ' + val(f),
        f.pagoEm ? M.diaOrd(f.pagoEm).split('-').reverse().join('/') : '',
        f.parc,
        f.obs,
      ].map(q).join(';'));
    });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['\ufeff' + linhas.join('\r\n')], { type: 'text/csv;charset=utf-8' }));
    a.download = `myloot-financeiro-${visao}-${mes}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    M.toast('⬇️ Planilha baixada');
  }

  // ----- dentro da ficha do cliente -----
  M.finDoCliente = (c) => {
    const L = fin().filter((f) => f.client === c.id), hoje = M.today(), vale = M.valem('fin');
    const rec = L.filter((f) => f.tipo === 'entrada' && !f.dispensado && vale.has(f.id)).reduce((s, f) => s + FC.realizadoCentavos(f), 0) / 100;
    const aRec = L.filter((f) => f.tipo === 'entrada' && !f.dispensado && vale.has(f.id)).reduce((s, f) => s + FC.faltaCentavos(f), 0) / 100;
    const pend = L.filter((f) => FC.emAberto(f)).sort((a, b) => a.data.localeCompare(b.data));
    const pagos = L.filter((f) => FC.quitado(f)).sort((a, b) => String(b.pagoEm || b.data).localeCompare(String(a.pagoEm || a.data)));
    const linha = (f) => {
      const ent = f.tipo === 'entrada', est = FC.estadoDe(f, hoje, 'empresa'), nome = f.desc || (ent ? 'Entrada' : 'Saída'), marca = ent ? 'Marcar como recebido' : 'Marcar como pago';
      const falta = FC.faltaCentavos(f) / 100, real = FC.realizadoCentavos(f) / 100;
      const detalhe = est.codigo === 'parcial' ? ` · pago ${M.reais(real)}, falta ${M.reais(falta)}` : '';
      return `<div class="fin-row mini-row cli-fin ${est.codigo === 'quitado' ? 'ok' : ''} ${est.atrasado ? 'late' : ''}" data-fin="${esc(f.id)}" title="Abrir este lançamento"><input type="checkbox" ${est.codigo === 'quitado' ? 'checked' : ''} title="${marca}" aria-label="${marca}: ${esc(nome)}">
        <span class="fd">${esc(f.data.slice(8) + '/' + f.data.slice(5, 7) + '/' + f.data.slice(2, 4))}</span><span class="fx"><b>${esc(nome)}</b><small>${esc(est.rotulo)}${detalhe}${vale.has(f.id) ? '' : ' · 🔀 outra versão, não conta'}${f.parc ? ' · parcela ' + esc(f.parc) : ''}${f.serie && !f.parc ? ` · ${M.uiIc('repetir', '🔁', { size: 13 })} conta fixa` : ''}</small></span><span class="fv ${ent ? 'pos' : 'neg'}">${soModerno(ent ? '+ ' : '− ')}${M.reais(est.codigo === 'parcial' ? falta : f.valor)}</span></div>`;
    };
    return `<div class="fld fin-ano"><label>${M.uiIc('fin', '💰', { size: 15 })} Financeiro do cliente ${M.hint('Clique num lançamento para abrir e corrigir. Marque a caixinha quando receber ou pagar.')}</label>
      <div class="mini" style="margin-bottom:8px"><div class="pos">${soModerno('+ ')}${M.reais(rec)}<small>já recebido</small></div><div>${M.reais(aRec)}<small>a receber</small></div></div>
      ${pend.slice(0, 4).concat(pagos.slice(0, 2)).map(linha).join('') || '<small style="color:var(--faint)">Nenhum lançamento ainda.</small>'}
      <div class="row" style="margin-top:8px;gap:8px"><button class="btn sm ghost" id="cFin" style="flex:none">${M.uiIc('novo', '＋', { size: 14 })} Adicionar recebimento</button>${L.length ? `<button class="btn sm ghost" id="cFinTodos" style="flex:none">${M.uiIc('lista', '📒', { size: 14 })} Ver todos os lançamentos deste cliente (${L.length})</button>` : ''}</div></div>`;
  };
  M.finClienteLiga = (m, c, redesenha) => {
    if ($('#cFin', m)) $('#cFin', m).onclick = () => {
      const ult = (M.db.fin || []).filter((f) => f.client === c.id && f.tipo === 'entrada').sort((x, y) => (y.data || '').localeCompare(x.data || ''))[0];
      M.finEditar({ escopo: 'empresa', tipo: 'entrada', client: c.id, desc: ult ? ult.desc : 'Pagamento ' + (c.nome || ''), cat: ult ? ult.cat : 'Serviço / cliente', valor: ult ? ult.valor : 0, forma: ult ? ult.forma : '', pago: true, pagoEm: M.today(), data: M.today() });
    };
    if ($('#cFinTodos', m)) $('#cFinTodos', m).onclick = () => M.finVerCliente(c.id);
    $$('[data-fin]', m).forEach((row) => {
      row.onclick = (e) => {
        const f = fin().find((x) => x.id === row.dataset.fin); if (!f) return;
        if (e.target.type !== 'checkbox') return M.finEditar(f);
        M.finPago(f, e.target.checked); redesenha();
      };
    });
  };
  M.finVerCliente = (id) => { visao = 'empresa'; selecao = { client: id }; todoCliente = true; modoFin = 'mes'; M.go('fin'); };
})();
