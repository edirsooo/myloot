'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { criarAmbiente, RAIZ } = require('./apoio');
const JN = require(path.join(RAIZ, 'juntar.js'));
const FC = require(path.join(RAIZ, 'public', 'fin_calc.js'));

const ctxJuntar = () => ({
  agora: 1700000000000,
  crcV: () => '',
  prova: () => '',
  crcL: () => '',
  trocas: new Map(),
  real: (n) => n,
  incertos: new Set(),
  confirma: new Map(),
  temAqui: () => false,
  hoje: '2027-01-15',
});

test('Lote 1: baixas parciais, caso JAN, caso FEV, excedente D7, dispensado D3 e cliente parcial', () => {
  const db = {
    clients: [{ id: 'cli1', nome: 'Padaria Central', status: 'ativo' }],
    fin: [
      // Caso JAN: Crédito DEZ R$ 200 previstos, R$ 150 pagos, R$ 50 em falta + assinatura R$ 50 em aberto
      {
        id: 'jan-cred', escopo: 'pessoal', tipo: 'saida', desc: 'Crédito DEZ', valor: 200, data: '2027-01-10',
        pago: false, pagoEm: '', cat: 'Cartão',
        baixas: [{ id: 'b1', data: '2027-01-05', centavos: 15000 }],
      },
      { id: 'jan-ass', escopo: 'pessoal', tipo: 'saida', desc: 'Assinatura', valor: 50, data: '2027-01-15', pago: false, pagoEm: '' },
      // Dispensado não soma em nada
      { id: 'jan-disp', escopo: 'pessoal', tipo: 'saida', desc: 'Isento', valor: 300, data: '2027-01-20', pago: false, dispensado: true },
      // Pagou mais que o previsto (D7)
      {
        id: 'pj-exc', escopo: 'empresa', tipo: 'saida', desc: 'Taxa', valor: 100, data: '2027-01-12',
        baixas: [{ id: 'b2', data: '2027-01-12', centavos: 12000 }],
      },
      // Cobrança cliente parcial: R$ 500 previstos, R$ 200 recebidos, R$ 300 a receber
      {
        id: 'pj-cli', tipo: 'entrada', desc: 'Mensalidade', valor: 500, data: '2027-01-08', client: 'cli1',
        baixas: [{ id: 'b3', data: '2027-01-08', centavos: 20000 }],
      },
      // Versão alternativa não deve somar
      { id: 'tv-jan-ass', versaoDe: 'jan-ass', escopo: 'pessoal', tipo: 'saida', desc: 'Assinatura', valor: 999, data: '2027-01-15', pago: false },
    ],
  };

  const { M } = criarAmbiente(db, { today: '2027-01-16', comClientes: true });

  // Pessoal JAN: previsto 250, pago 150, falta pagar 100
  const janPessoal = M.finResumoDetalhado(M.db.fin.filter((f) => f.data.startsWith('2027-01')), { visao: 'pessoal' });
  assert.equal(janPessoal.prevSai, 250);
  assert.equal(janPessoal.pag, 150);
  assert.equal(janPessoal.aPag, 100);

  // Pessoal FEV (zerado): prev === 0 -> fechando no azul
  const fevPessoal = M.finResumoDetalhado(M.db.fin.filter((f) => f.data.startsWith('2027-02')), { visao: 'pessoal' });
  assert.equal(fevPessoal.prev, 0);
  assert.equal(fevPessoal.aPag, 0);

  // Excedente D7
  const exc = M.db.fin.find((f) => f.id === 'pj-exc');
  FC.recalcularPago(exc);
  assert.equal(exc.pago, true);
  assert.equal(FC.previstoCentavos(exc), 10000);
  assert.equal(FC.realizadoCentavos(exc), 12000);
  assert.equal(FC.faltaCentavos(exc), 0);
  assert.equal(FC.excedenteCentavos(exc), 2000);

  // Dispensado D3
  const disp = M.db.fin.find((f) => f.id === 'jan-disp');
  assert.equal(FC.estadoDe(disp, '2027-01-16', 'pessoal').rotulo, 'Dispensado');
  assert.equal(FC.previstoCentavos(disp), 0);
  assert.equal(FC.realizadoCentavos(disp), 0);
  assert.equal(FC.faltaCentavos(disp), 0);

  // Ficha do cliente mantém restante a receber (R$ 300)
  const htmlCli = M.finDoCliente(M.db.clients[0]);
  assert.match(htmlCli, /200,00/);
  assert.match(htmlCli, /300,00/);
  assert.match(htmlCli, /Parcial/);
});

test('Lote 1: merge 3-way de baixas em core.js entre dois aparelhos e exclusão via baixasDel', async () => {
  const baseFin = { id: 'f1', escopo: 'pessoal', tipo: 'saida', desc: 'Conta', valor: 100, data: '2027-01-10', pago: false, pagoEm: '' };
  const serverDb = {
    version: 3,
    fin: [{ ...baseFin, baixas: [{ id: 'b2', data: '2027-01-05', centavos: 4000 }] }],
  };
  const { M } = criarAmbiente(serverDb, { today: '2027-01-10' });
  await M.load();
  // Simula aparelho local que partiu de baseFin (antes de b2 existir) e registrou b1 de R$ 30
  M.db.fin[0].baixas = [{ id: 'b1', data: '2027-01-04', centavos: 3000 }];
  // Faz PUT disparar 409 ou sincronizar com base = baseFin via load/sync:
  // Vamos testar via M.load após ajustar o estado do servidor:
  const { M: M2, getServerDb } = criarAmbiente({ version: 3, fin: [baseFin] }, { today: '2027-01-10' });
  await M2.load();
  // Outro aparelho salva b2 no servidor
  getServerDb().fin[0].baixas = [{ id: 'b2', data: '2027-01-05', centavos: 4000 }];
  // Este aparelho registra b1 localmente sem ter buscado b2 ainda
  FC.registrarBaixa(M2.db.fin[0], { id: 'b1', data: '2027-01-04', centavos: 3000 }, M2.uid);
  const mudou = await M2.sincronizar();
  assert.equal(mudou, true);
  assert.equal(FC.realizadoCentavos(M2.db.fin[0]), 7000);
  assert.equal(FC.faltaCentavos(M2.db.fin[0]), 3000);
  assert.equal(M2.db.fin[0].pago, false);

  // Repetir sincronização mantém saldo idêntico
  const mudou2 = await M2.sincronizar();
  assert.equal(mudou2, false);
  assert.equal(FC.realizadoCentavos(M2.db.fin[0]), 7000);

  // Apagar b1 aqui enquanto outro aparelho editou b1 mantém a exclusão via baixasDel
  const { M: M3, getServerDb: srv3 } = criarAmbiente({
    version: 3,
    fin: [{ ...baseFin, baixas: [{ id: 'b1', data: '2027-01-04', centavos: 3000 }, { id: 'b2', data: '2027-01-05', centavos: 4000 }] }],
  }, { today: '2027-01-10' });
  await M3.load();
  srv3().fin[0].baixas[0].centavos = 3500; // outro aparelho editou b1
  FC.removerBaixa(M3.db.fin[0], 'b1', M3.uid, '2027-01-10'); // este aparelho apagou b1
  await M3.sincronizar();
  assert.deepEqual(JSON.parse(JSON.stringify(M3.db.fin[0].baixas.map((b) => b.id))), ['b2']);
  assert.ok(M3.db.fin[0].baixasDel.includes('b1'));
});

test('Lote 1 & 3: juntar.js preserva compatibilidade de escopo, separa séries e não duplica retirada', () => {
  const local = {
    settings: {}, items: [], tasks: [], clients: [], opps: [], cartoes: [], trash: [], habits: [], goals: [], tools: [],
    fin: [
      { id: 'old1', tipo: 'entrada', desc: 'Site', valor: 1000, data: '2027-01-05', pago: true, pagoEm: '2027-01-05' },
      { id: 'ser-pj', escopo: 'empresa', tipo: 'saida', desc: 'Adobe PJ', valor: 100, data: '2027-01-10', serie: 's1', oc: '2027-01', pago: false },
      { id: 'ret1', escopo: 'empresa', destino: 'pessoal', natureza: 'pro-labore', tipo: 'saida', desc: 'Pró-labore', valor: 500, data: '2027-01-05', baixas: [{ id: 'br1', data: '2027-01-05', centavos: 50000 }], pago: true, pagoEm: '2027-01-05' },
    ],
  };
  const vindo = {
    settings: {}, items: [], tasks: [], clients: [], opps: [], cartoes: [], trash: [], habits: [], goals: [], tools: [],
    fin: [
      // Mesmo registro com escopo:'empresa' explícito não deve criar versão duplicada
      { id: 'old1', escopo: 'empresa', tipo: 'entrada', desc: 'Site', valor: 1000, data: '2027-01-05', pago: true, pagoEm: '2027-01-05' },
      // Mesmo serie:'s1' mas escopo:'pessoal' é outra série, não vira versão de ser-pj
      { id: 'ser-pf', escopo: 'pessoal', tipo: 'saida', desc: 'Adobe PF', valor: 50, data: '2027-01-10', serie: 's1', oc: '2027-01', pago: false },
      // Mesma retirada
      { id: 'ret1', escopo: 'empresa', destino: 'pessoal', natureza: 'pro-labore', tipo: 'saida', desc: 'Pró-labore', valor: 500, data: '2027-01-05', baixas: [{ id: 'br1', data: '2027-01-05', centavos: 50000 }], pago: true, pagoEm: '2027-01-05' },
    ],
  };
  const res = JN.juntar(local, vindo, ctxJuntar());
  assert.equal(res.r.totalDuas, 0);
  assert.equal(res.db.fin.length, 4);
  assert.ok(res.db.fin.some((f) => f.id === 'ser-pf' && f.escopo === 'pessoal'));
});

test('Lote 3: retirada Empresa -> Pessoal de R$ 500 reduz Empresa, soma no Pessoal e zera efeito no consolidado', () => {
  const fin = [
    {
      id: 'ret1', escopo: 'empresa', destino: 'pessoal', natureza: 'pro-labore', tipo: 'saida',
      desc: 'Pró-labore', valor: 500, data: '2027-01-10',
      baixas: [{ id: 'b1', data: '2027-01-10', centavos: 50000 }], pago: true, pagoEm: '2027-01-10',
    },
  ];
  const emp = FC.resumo(fin, { visao: 'empresa' });
  const pes = FC.resumo(fin, { visao: 'pessoal' });
  const ger = FC.resumo(fin, { visao: 'geral' });

  assert.equal(emp.pag, 500);
  assert.equal(emp.saldo, -500);
  assert.equal(pes.rec, 500);
  assert.equal(pes.saldo, 500);
  assert.equal(ger.rec, 0);
  assert.equal(ger.pag, 0);
  assert.equal(ger.saldo, 0);
  assert.equal(ger.prev, 0);
  assert.equal(ger.retReal, 500);
});

test('Lote 4: cartão com virada de ano, compra no fechamento, assinatura única vez na fatura e pagamento parcial', () => {
  // Virada de ano: compra em 28/12/2026 com fechamento dia 25 e vencimento dia 5 -> fatura de fevereiro (2027-02)
  assert.equal(FC.faturaMesDe('2026-12-28', 25, 5), '2027-02');
  // Compra no dia do fechamento (25/12) -> fatura seguinte (2027-02)
  assert.equal(FC.faturaMesDe('2026-12-25', 25, 5), '2027-02');
  // Compra antes do fechamento (24/12) -> fatura de janeiro (2027-01)
  assert.equal(FC.faturaMesDe('2026-12-24', 25, 5), '2027-01');

  const db = {
    cartoes: [{ id: 'card1', nome: 'Nubank', fechamento: 25, vencimento: 5, escopo: 'pessoal' }],
    fin: [
      // Assinatura de R$ 50 no cartão para fatura de 2027-02
      { id: 'c1', escopo: 'pessoal', tipo: 'saida', desc: 'Spotify', valor: 50, data: '2026-12-28', cat: 'Ferramentas e assinaturas', cartaoId: 'card1', faturaMes: '2027-02', pago: false },
      // Fatura derivada de 2027-02 com pagamento parcial de R$ 30
      {
        id: 'inv1', escopo: 'pessoal', tipo: 'saida', desc: 'Fatura Nubank (02/2027)', valor: 50, data: '2027-02-05',
        cat: 'Cartão de crédito', faturaCartaoId: 'card1', faturaMes: '2027-02', autoFatura: true,
        baixas: [{ id: 'bx-inv', data: '2027-02-05', centavos: 3000 }], pago: false,
      },
    ],
  };

  // Compra no cartão é "Na fatura" e NÃO duplica o total de R$ 50
  assert.equal(FC.estadoDe(db.fin[0], '2027-02-10', 'pessoal').rotulo, 'Na fatura');
  const r = FC.resumo(db.fin, { visao: 'pessoal' });
  assert.equal(r.prevSai, 50);
  assert.equal(r.pag, 30);
  assert.equal(r.aPag, 20);
});

test('Lote 4: lixeira e juntar.js preservam vínculo de cartaoId e faturaCartaoId', () => {
  const { M } = criarAmbiente({
    cartoes: [{ id: 'card1', nome: 'Nubank', fechamento: 25, vencimento: 5, escopo: 'pessoal' }],
    fin: [
      { id: 'c1', escopo: 'pessoal', tipo: 'saida', desc: 'Compra', valor: 50, data: '2027-01-10', cartaoId: 'card1', faturaMes: '2027-02' },
      { id: 'inv1', escopo: 'pessoal', tipo: 'saida', desc: 'Fatura', valor: 50, data: '2027-02-05', faturaCartaoId: 'card1', faturaMes: '2027-02' },
    ],
  });
  const card = M.db.cartoes[0];
  M.paraLixeira('cartao', card);
  assert.equal(M.db.cartoes.length, 0);
  assert.equal(M.db.trash[0].kind, 'cartao');
  M.restoreFromTrash(card.id, true);
  assert.equal(M.db.cartoes.length, 1);
  assert.equal(M.db.fin[0].cartaoId, M.db.cartoes[0].id);
  assert.equal(M.db.fin[1].faturaCartaoId, M.db.cartoes[0].id);

  // Juntar com cartão homônimo diferente (mesmo ID, fechamento diferente -> cria tv-* e religa fin trazido)
  const local = {
    settings: {}, items: [], tasks: [], clients: [], opps: [], trash: [], habits: [], goals: [], tools: [],
    cartoes: [{ id: 'c1', nome: 'Nubank', fechamento: 25, vencimento: 5, escopo: 'pessoal' }],
    fin: [],
  };
  const vindo = {
    settings: {}, items: [], tasks: [], clients: [], opps: [], trash: [], habits: [], goals: [], tools: [],
    cartoes: [{ id: 'c1', nome: 'Nubank', fechamento: 10, vencimento: 20, escopo: 'pessoal' }],
    fin: [{ id: 'f-ext', escopo: 'pessoal', tipo: 'saida', desc: 'Compra externa', valor: 80, data: '2027-01-12', cartaoId: 'c1', faturaMes: '2027-02' }],
  };
  const res = JN.juntar(local, vindo, ctxJuntar());
  assert.equal(res.db.cartoes.length, 2);
  const cardTrazido = res.db.cartoes.find((c) => c.id !== 'c1');
  assert.ok(cardTrazido);
  assert.equal(res.db.fin[0].cartaoId, cardTrazido.id);
});
