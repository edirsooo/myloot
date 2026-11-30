// O mesmo registro em duas (ou mais) versões, depois de «Juntar» dados de dois computadores: qual delas entra nas contas.
// A versão que veio guarda `versaoDe` (o id do registro daqui) para sempre; a escolha da pessoa fica em `vale` (a hora em que escolheu).
// Em cada grupo de versões conta UMA só: a escolhida por último; sem escolha, a que não veio de fora; se ela saiu, a primeira que sobrou.
// `vale: -1` = a daqui já estava na Lixeira quando esta chegou: não conta até a pessoa dizer que conta.
// O mesmo arquivo roda na tela (M.versoes) e no servidor (lembretes e exportação): a regra é uma só.
(function (fora) {
  const tem = (o) => o && o.versaoDe != null && o.versaoDe !== '';
  // ligações entre os ids, inclusive por ids que já não estão na lista (registro apagado)
  function raizes(L) {
    const pai = new Map();
    const raiz = (x) => { let r = x; while (pai.has(r) && pai.get(r) !== r) r = pai.get(r); while (pai.has(x) && pai.get(x) !== r) { const y = pai.get(x); pai.set(x, r); x = y; } return r; };
    for (const o of L) if (tem(o) && o.id != null) { const a = raiz(String(o.id)), b = raiz(String(o.versaoDe)); if (a !== b) pai.set(a, b); }
    return raiz;
  }
  function vencedor(G) {
    let m = null; for (const o of G) if (Number(o.vale) > 0 && (!m || Number(o.vale) > Number(m.vale))) m = o;
    return m || G.find((o) => !tem(o)) || G.find((o) => Number(o.vale) !== -1) || null;
  }
  // ids que entram nas contas
  function valem(L) {
    L = (Array.isArray(L) ? L : []).filter((o) => o && typeof o === 'object');
    const todos = new Set(L.map((o) => o.id));
    if (!L.some(tem)) return todos;
    const raiz = raizes(L), G = new Map();
    for (const o of L) if (o.id != null) { const r = raiz(String(o.id)); (G.get(r) || G.set(r, []).get(r)).push(o); }
    for (const g of G.values()) if (g.length > 1 || tem(g[0])) { const v = vencedor(g); for (const o of g) if (!v || o.id !== v.id) todos.delete(o.id); }
    return todos;
  }
  // todas as versões do mesmo registro que estão na lista (ele junto)
  function grupo(L, o) {
    L = (Array.isArray(L) ? L : []).filter((x) => x && typeof x === 'object' && x.id != null);
    const raiz = raizes(L.concat([o])), r = raiz(String(o.id));
    return L.filter((x) => raiz(String(x.id)) === r);
  }
  // a partir de agora quem vale é `o`; as outras continuam guardadas, fora das contas
  function escolher(L, o) { o.vale = Math.max(Date.now(), ...grupo(L, o).map((x) => (Number(x.vale) || 0) + 1)); }
  const tira = (o) => { delete o.versaoDe; delete o.vale; delete o.trazido; return o; }; // registro novo feito a partir de outro: não é versão de ninguém
  const V = { valem, grupo, escolher, raizes, tira, tem };
  if (typeof module !== 'undefined' && module.exports) module.exports = V; else fora.VERSOES = V;
})(typeof window !== 'undefined' ? window : this);
