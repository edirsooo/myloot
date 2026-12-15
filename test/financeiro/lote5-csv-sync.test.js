'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { criarAmbiente, RAIZ } = require('./apoio');
const JN = require(path.join(RAIZ, 'juntar.js'));
const FC = require(path.join(RAIZ, 'public', 'fin_calc.js'));

const norm = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

test('Lote 5: CSV preserva escopo/cliente/parcela/obs, filtra duplicados e conciliação por escopo e evita reimportação duplicada', async () => {
  const csv = await import(pathToFileURL(path.join(RAIZ, 'public', 'fin_csv.mjs')).href);

  const existentes = [
    { id: 'pj1', escopo: 'empresa', data: '2027-01-10', tipo: 'saida', valor: 100, desc: 'Adobe', cat: 'Ferramentas', forma: 'PIX', client: 'cli1', parc: '1/12', obs: 'Anual', pago: false },
    { id: 'pf1', escopo: 'pessoal', data: '2027-01-10', tipo: 'saida', valor: 100, desc: 'Adobe', cat: 'Educação', forma: 'PIX', pago: false },
    // Versão descartada não deve bloquear importação válida
    { id: 'tv-pf1', versaoDe: 'pf1', escopo: 'pessoal', data: '2027-01-10', tipo: 'saida', valor: 100, desc: 'Adobe', pago: true },
    // Conta parcialmente paga na empresa (falta 50)
    { id: 'pj2', escopo: 'empresa', data: '2027-01-15', tipo: 'entrada', valor: 200, desc: 'Projeto X', pago: false, baixas: [{ id: 'b1', data: '2027-01-10', centavos: 15000 }] },
  ];
  const valem = new Set(['pj1', 'pf1', 'pj2']);
  const clientes = [{ id: 'cli1', nome: 'Padaria Central' }];

  const texto = [
    'Escopo;Data;Tipo;Descrição;Categoria;Cliente;Forma;Valor;Situação;Pago em;Parcela;Observação',
    'Empresa;10/01/2027;Saída;Adobe;Ferramentas;Padaria Central;PIX;-100,00;Pago;10/01/2027;1/12;Anual',
    'Empresa;15/01/2027;Entrada;Projeto X;Serviço;;PIX;50,00;Recebido;15/01/2027;;Restante',
    'Empresa;20/01/2027;Entrada;Novo Job;Serviço;Padaria Central;PIX;300,00;Em aberto;;1/3;Sinal',
    'Invalido;20/01/2027;Entrada;Erro;;;PIX;10,00;Pago;;;',
  ].join('\n');

  const [headers, ...rows] = csv.parseCSV(texto);
  const map = csv.mapearColunas(headers);
  const res = csv.prepararImportacao(rows, map, existentes, valem, norm, headers.length, { escopoPadrao: 'pessoal', clientes });

  assert.equal(res.ignoradas, 1);
  assert.equal(res.itens[3].classificacao, 'invalida');
  assert.equal(res.itens[3].erro, 'Escopo desconhecido');

  // Linha 0 (Empresa, Adobe R$ 100 pago): concilia EXCLUSIVAMENTE com pj1 (empresa), NUNCA com pf1 (pessoal)
  assert.equal(res.itens[0].classificacao, 'conciliar');
  assert.equal(res.itens[0].acao, 'baixar');
  assert.equal(res.itens[0].alvoId, 'pj1');
  assert.ok(res.itens[0].candidatos.every((c) => (c.escopo || 'empresa') === 'empresa'));

  // Linha 1 (R$ 50 recebido): concilia parcialmente com o saldo restante de pj2 (R$ 50)
  assert.equal(res.itens[1].classificacao, 'conciliar');
  assert.equal(res.itens[1].acao, 'baixar');
  assert.equal(res.itens[1].alvoId, 'pj2');

  // Linha 2 (Novo Job): preserva escopo, client resolvido, parc e obs
  assert.equal(res.itens[2].classificacao, 'novo');
  assert.equal(res.itens[2].escopo, 'empresa');
  assert.equal(res.itens[2].client, 'cli1');
  assert.equal(res.itens[2].parc, '1/3');
  assert.equal(res.itens[2].obs, 'Sinal');

  // Se importar o mesmo CSV novamente após criar a linha 2 e pagar a linha 0:
  const existentesDepois = [
    { ...existentes[0], pago: true, pagoEm: '2027-01-10', baixas: [{ id: 'bx0', data: '2027-01-10', centavos: 10000 }] },
    existentes[1],
    { ...existentes[3], pago: true, baixas: [...existentes[3].baixas, { id: 'bx1', data: '2027-01-15', centavos: 5000 }] },
    { id: 'novo1', escopo: 'empresa', data: '2027-01-20', tipo: 'entrada', valor: 300, desc: 'Novo Job', cat: 'Serviço', forma: 'PIX', client: 'cli1', parc: '1/3', obs: 'Sinal', pago: false },
  ];
  const valemDepois = new Set(existentesDepois.map((x) => x.id));
  const res2 = csv.prepararImportacao(rows, map, existentesDepois, valemDepois, norm, headers.length, { escopoPadrao: 'pessoal', clientes });
  assert.equal(res2.itens[0].classificacao, 'duplicado');
  assert.equal(res2.itens[0].acao, 'pular');
  assert.equal(res2.itens[1].classificacao, 'duplicado');
  assert.equal(res2.itens[1].acao, 'pular');
  assert.equal(res2.itens[2].classificacao, 'duplicado');
  assert.equal(res2.itens[2].acao, 'pular');
});

test('Lote 5: renomear categoria e forma mantém filtros salvos após juntar dois aparelhos', () => {
  const local = {
    items: [], tasks: [], clients: [], opps: [], fin: [], cartoes: [], trash: [], habits: [], goals: [], tools: [],
    finCats: [{ id: 'fs-ferr', tipo: 'saida', name: 'Assinaturas PJ', em: '🧰', color: '#ff7e00', ord: 0 }],
    finFormas: [{ id: 'fp-pix', name: 'PIX PJ', em: '⚡', color: '#9aa3c9', ord: 0 }],
    settings: { finFiltros: [] },
  };
  const vindo = {
    items: [], tasks: [], clients: [], opps: [], fin: [], cartoes: [], trash: [], habits: [], goals: [], tools: [],
    finCats: [{ id: 'fs-ferr', tipo: 'saida', name: 'Ferramentas e assinaturas', em: '🧰', color: '#ff7e00', ord: 0 }],
    finFormas: [{ id: 'fp-pix', name: 'PIX', em: '⚡', color: '#9aa3c9', ord: 0 }],
    settings: {
      finFiltros: [
        { id: 'flt1', nome: 'Ferramentas PIX', visao: 'empresa', tipo: '', cat: 'Ferramentas e assinaturas', forma: 'PIX', modo: 'mes', todoCliente: false },
      ],
    },
  };
  const res = JN.juntar(local, vindo, {
    agora: 1700000000000, crcV: () => '', prova: () => '', crcL: () => '', trocas: new Map(),
    real: (n) => n, incertos: new Set(), confirma: new Map(), temAqui: () => false, hoje: '2027-01-15',
  });
  const flt = res.db.settings.finFiltros.find((f) => f.id === 'flt1');
  assert.ok(flt);
  assert.equal(flt.cat, 'Assinaturas PJ');
  assert.equal(flt.forma, 'PIX PJ');
  assert.equal(flt.visao, 'empresa');
});

test('Regressões sync e CSV: baixas legadas em 2 aparelhos, cliente divergente no CSV e reimportação parcial', async () => {
  const csv = await import(pathToFileURL(path.join(RAIZ, 'public', 'fin_csv.mjs')).href);

  // Achado 2: dois aparelhos registrando baixas extras sobre registro legado quitado não duplicam os R$ 100 originais
  const baseLeg = { id: 'leg1', escopo: 'empresa', tipo: 'entrada', desc: 'Site', valor: 100, data: '2027-01-10', pago: true, pagoEm: '2027-01-10' };
  const { M, getServerDb } = criarAmbiente({ version: 3, fin: [JSON.parse(JSON.stringify(baseLeg))] }, { today: '2027-01-15' });
  await M.load();
  // Aparelho B no servidor registrou + R$ 20
  FC.registrarBaixa(getServerDb().fin[0], { centavos: 2000, data: '2027-01-13' }, () => 'bb-1');
  // Aparelho A local registrou + R$ 10
  FC.registrarBaixa(M.db.fin[0], { centavos: 1000, data: '2027-01-12' }, () => 'ba-1');
  await M.sincronizar();
  assert.equal(M.db.fin.length, 1);
  assert.equal(FC.realizadoCentavos(M.db.fin[0]), 13000);

  // Achado 4: conciliação no CSV não baixa conta de Ana quando a linha importada é de Bia
  const clientes = [{ id: 'ana', nome: 'Ana' }, { id: 'bia', nome: 'Bia' }];
  const contas = [
    { id: 'fin-ana', escopo: 'empresa', data: '2026-12-01', tipo: 'entrada', valor: 100, desc: 'Serviço', client: 'ana', pago: false },
  ];
  const [h1, ...r1] = csv.parseCSV('Escopo;Data;Tipo;Descrição;Categoria;Cliente;Forma;Valor;Situação\nEmpresa;01/12/2026;Entrada;Serviço;Serviço;Bia;PIX;100,00;Recebido');
  const impCli = csv.prepararImportacao(r1, csv.mapearColunas(h1), contas, new Set(['fin-ana']), norm, h1.length, { escopoPadrao: 'empresa', clientes });
  assert.equal(impCli.itens[0].classificacao, 'novo');
  assert.equal(impCli.itens[0].alvoId, '');

  // Achado 5: reimportar CSV exportado pelo MyLoot com Realizado parcial preserva valor parcial
  const [h2, ...r2] = csv.parseCSV('Escopo;Data;Tipo;Descrição;Categoria;Cliente;Forma;Valor;Realizado;Falta;Situação;Pago em;Parcela;Observação\nEmpresa;10/01/2027;Entrada;Projeto Parc;Serviço;;PIX;100,00;30,00;70,00;Parcial;;;');
  const impParc = csv.prepararImportacao(r2, csv.mapearColunas(h2), [], new Set(), norm, h2.length, { escopoPadrao: 'empresa', clientes: [] });
  assert.equal(impParc.itens[0].classificacao, 'novo');
  assert.equal(impParc.itens[0].realizadoCents, 3000);
});
