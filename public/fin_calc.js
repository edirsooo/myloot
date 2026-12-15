// Cálculos puros do Financeiro: escopo, baixas parciais, retiradas e faturas de cartão.
// Roda no navegador (window.FIN_CALC) e no Node (server.js, juntar.js e testes).
(function (fora) {
  const escopoDe = (f) => (f && f.escopo === 'pessoal' ? 'pessoal' : 'empresa');
  const centavosDe = (v) => Math.round((Number(v) || 0) * 100);
  const deCentavos = (c) => Math.round(Number(c) || 0) / 100;

  const ehRetirada = (f) => !!(f && escopoDe(f) === 'empresa' && f.destino === 'pessoal');
  const ehCompraCartao = (f) => !!(f && f.cartaoId && !f.faturaCartaoId);
  const ehFaturaCartao = (f) => !!(f && f.faturaCartaoId);

  const visivelNoEscopo = (f, visao) => {
    if (!f) return false;
    if (visao === 'empresa') return escopoDe(f) === 'empresa';
    if (visao === 'pessoal') return escopoDe(f) === 'pessoal' || ehRetirada(f);
    return true;
  };

  const tipoNaVisao = (f, visao) => {
    if (visao === 'pessoal' && ehRetirada(f)) return 'entrada';
    return f && f.tipo === 'saida' ? 'saida' : 'entrada';
  };

  function normBaixas(L) {
    if (!Array.isArray(L)) return null;
    const vistos = new Set(), out = [];
    for (const b of L) {
      if (!b || typeof b !== 'object' || b.id == null || b.id === '') continue;
      const id = String(b.id);
      if (vistos.has(id)) continue;
      vistos.add(id);
      const centavos = Math.max(0, Math.round(Number(b.centavos) || 0));
      if (centavos <= 0) continue;
      out.push({ id, data: typeof b.data === 'string' ? b.data : '', centavos });
    }
    return out;
  }

  const previstoCentavos = (f) => (!f || f.dispensado ? 0 : Math.max(0, centavosDe(f.valor)));

  function realizadoCentavos(f) {
    if (!f || f.dispensado) return 0;
    if (Array.isArray(f.baixas)) {
      let s = 0;
      for (const b of f.baixas) {
        if (b && typeof b === 'object') s += Math.max(0, Math.round(Number(b.centavos) || 0));
      }
      return s;
    }
    return f.pago ? Math.max(0, centavosDe(f.valor)) : 0;
  }

  const movimentaCaixa = (f) => !!(f && !f.dispensado && !ehCompraCartao(f));

  function faltaCentavos(f) {
    if (!f || f.dispensado || ehCompraCartao(f)) return 0;
    return Math.max(0, previstoCentavos(f) - realizadoCentavos(f));
  }

  function excedenteCentavos(f) {
    if (!f || f.dispensado || ehCompraCartao(f)) return 0;
    return Math.max(0, realizadoCentavos(f) - previstoCentavos(f));
  }

  function quitado(f) {
    if (!f || f.dispensado || ehCompraCartao(f)) return false;
    const prev = previstoCentavos(f);
    if (Array.isArray(f.baixas)) return prev > 0 && realizadoCentavos(f) >= prev;
    return prev > 0 ? !!f.pago : !!f.pago;
  }

  function emAberto(f) {
    if (!f || f.dispensado || ehCompraCartao(f)) return false;
    return !quitado(f) && (previstoCentavos(f) === 0 || faltaCentavos(f) > 0);
  }

  function estadoDe(f, hoje, visao) {
    if (!f) return { codigo: 'aberto', rotulo: 'A pagar', atrasado: false };
    if (f.dispensado) return { codigo: 'dispensado', rotulo: 'Dispensado', atrasado: false };
    if (ehCompraCartao(f)) return { codigo: 'na_fatura', rotulo: 'Na fatura', atrasado: false };
    const tp = tipoNaVisao(f, visao);
    const q = quitado(f);
    if (q) return { codigo: 'quitado', rotulo: tp === 'entrada' ? 'Recebido' : 'Pago', atrasado: false };
    const real = realizadoCentavos(f), falta = faltaCentavos(f);
    const atrasado = !!(hoje && f.data && f.data < hoje && falta > 0);
    if (real > 0 && falta > 0) return { codigo: 'parcial', rotulo: 'Parcial', atrasado };
    if (atrasado) return { codigo: 'atrasado', rotulo: 'Atrasado', atrasado: true };
    return { codigo: 'aberto', rotulo: tp === 'entrada' ? 'A receber' : 'A pagar', atrasado: false };
  }

  function recalcularPago(f) {
    if (!f) return f;
    if (f.dispensado) {
      f.pago = false;
      f.pagoEm = '';
      return f;
    }
    if (Array.isArray(f.baixas)) {
      f.baixas = normBaixas(f.baixas) || [];
      const q = quitado(f);
      f.pago = q;
      const datas = f.baixas.map((b) => b.data).filter(Boolean).sort();
      f.pagoEm = q ? (datas[datas.length - 1] || f.pagoEm || '') : '';
    }
    return f;
  }

  function materializarBaixas(f, idGen, dataPadrao) {
    if (Array.isArray(f.baixas)) return f.baixas;
    const arr = [];
    if (f.pago && !f.dispensado) {
      const c = previstoCentavos(f);
      const idLeg = f.id ? 'legado-' + String(f.id) : idGen();
      if (c > 0) arr.push({ id: idLeg, data: f.pagoEm || f.data || dataPadrao || '', centavos: c });
    }
    f.baixas = arr;
    return f.baixas;
  }

  function registrarBaixa(f, { id, data, centavos }, idGen) {
    const c = Math.max(0, Math.round(Number(centavos) || 0));
    if (c <= 0) return f;
    f.dispensado = false;
    materializarBaixas(f, idGen, data);
    const bId = id || idGen();
    f.baixas.push({ id: bId, data: data || '', centavos: c });
    if (Array.isArray(f.baixasDel)) f.baixasDel = f.baixasDel.filter((x) => x !== bId);
    return recalcularPago(f);
  }

  function removerBaixa(f, idBaixa, idGen, dataPadrao) {
    materializarBaixas(f, idGen, dataPadrao);
    const antes = f.baixas.length;
    f.baixas = f.baixas.filter((b) => b.id !== idBaixa);
    if (f.baixas.length !== antes && idBaixa) {
      const del = Array.isArray(f.baixasDel) ? f.baixasDel : [];
      if (!del.includes(idBaixa)) del.push(idBaixa);
      f.baixasDel = del.slice(-100);
    }
    return recalcularPago(f);
  }

  function definirQuitacao(f, on, data, idGen) {
    f.dispensado = false;
    if (!on) {
      if (Array.isArray(f.baixas) && f.baixas.length) {
        const del = Array.isArray(f.baixasDel) ? f.baixasDel : [];
        for (const b of f.baixas) if (b && b.id && !del.includes(b.id)) del.push(b.id);
        f.baixasDel = del.slice(-100);
      }
      f.baixas = [];
      f.pago = false;
      f.pagoEm = '';
      return f;
    }
    if (quitado(f)) {
      if (!f.pago) f.pago = true;
      if (!f.pagoEm && data) f.pagoEm = data;
      return f;
    }
    materializarBaixas(f, idGen, data);
    const falta = faltaCentavos(f);
    if (falta > 0) registrarBaixa(f, { id: idGen(), data: data || '', centavos: falta }, idGen);
    else {
      f.pago = true;
      f.pagoEm = data || f.pagoEm || '';
    }
    return f;
  }

  const mesDe = (ymd) => String(ymd || '').slice(0, 7);
  const somaMes = (ym, n) => {
    const [y, m] = String(ym || '').split('-').map(Number);
    const d = new Date(y, (m || 1) - 1 + n, 1);
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
  };
  const diaNoMes = (ym, dia) => {
    const [y, m] = String(ym || '').split('-').map(Number);
    const fim = new Date(y, m || 1, 0).getDate();
    return ym + '-' + String(Math.min(Math.max(1, Number(dia) || 1), fim)).padStart(2, '0');
  };

  function faturaMesDe(dataCompra, fechamento, vencimento) {
    const s = String(dataCompra || '');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return '';
    const fech = Math.min(31, Math.max(1, Math.trunc(Number(fechamento) || 1)));
    const venc = Math.min(31, Math.max(1, Math.trunc(Number(vencimento) || 1)));
    const dia = +s.slice(8, 10), ym = s.slice(0, 7);
    const ymFech = dia >= fech ? somaMes(ym, 1) : ym;
    return venc <= fech ? somaMes(ymFech, 1) : ymFech;
  }

  function resumo(T, opts = {}) {
    const visao = opts.visao || 'geral';
    const valem = opts.valemSet || null;
    const L = (Array.isArray(T) ? T : []).filter((f) => (!valem || valem.has(f.id)) && visivelNoEscopo(f, visao));
    const c = { rec: 0, pag: 0, aRec: 0, aPag: 0, prevEnt: 0, prevSai: 0, retPrev: 0, retReal: 0, retFalta: 0 };
    for (const f of L) {
      if (!movimentaCaixa(f)) continue;
      const prevC = previstoCentavos(f), realC = realizadoCentavos(f), faltaC = faltaCentavos(f);
      if (visao === 'geral' && ehRetirada(f)) {
        c.retPrev += prevC;
        c.retReal += realC;
        c.retFalta += faltaC;
        continue;
      }
      const tp = tipoNaVisao(f, visao);
      if (tp === 'entrada') {
        c.rec += realC; c.aRec += faltaC; c.prevEnt += prevC;
      } else {
        c.pag += realC; c.aPag += faltaC; c.prevSai += prevC;
      }
    }
    const saldo = c.rec - c.pag;
    const prev = c.rec + c.aRec - c.pag - c.aPag;
    return {
      rec: deCentavos(c.rec),
      pag: deCentavos(c.pag),
      aRec: deCentavos(c.aRec),
      aPag: deCentavos(c.aPag),
      saldo: deCentavos(saldo),
      prev: deCentavos(prev),
      prevEnt: deCentavos(c.prevEnt),
      prevSai: deCentavos(c.prevSai),
      retPrev: deCentavos(c.retPrev),
      retReal: deCentavos(c.retReal),
      retFalta: deCentavos(c.retFalta),
    };
  }

  const API = {
    escopoDe, centavosDe, deCentavos, ehRetirada, ehCompraCartao, ehFaturaCartao,
    visivelNoEscopo, tipoNaVisao, normBaixas, previstoCentavos, realizadoCentavos,
    movimentaCaixa, faltaCentavos, excedenteCentavos, quitado, emAberto, estadoDe,
    recalcularPago, materializarBaixas, registrarBaixa, removerBaixa, definirQuitacao,
    mesDe, somaMes, diaNoMes, faturaMesDe, resumo,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
  else fora.FIN_CALC = API;
})(typeof window !== 'undefined' ? window : this);
