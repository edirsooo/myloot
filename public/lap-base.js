// Formatação e escala dos gráficos do Financeiro.
let lapContador = 0;
const lapUid = (prefixo) => `${prefixo}-${++lapContador}`;
const lapR1 = (v) => Math.round(v * 10) / 10;
const lapEsc = (t) => String(t ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
/* formato brasileiro: 1.234 · 1,2 mil · R$ 48.210 */
const lapNumero = (v, casas = 0) => Number(v).toLocaleString('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: casas });
const lapCompacto = (v) => (Math.abs(v) >= 1e6 ? `${lapNumero(v / 1e6, 1)} mi` : Math.abs(v) >= 1e3 ? `${lapNumero(v / 1e3, v % 1000 ? 1 : 0)} mil` : lapNumero(v));
const lapReais = (v, casas = 0) => `R$ ${lapNumero(v, casas)}`;
/* desenha na largura real do contêiner e redesenha quando ela muda */
function lapMontar(el, funcao, opcoes) {
  let ultima = 0;
  const desenhar = (forcar) => {
    const L = Math.round(el.clientWidth);
    if (!L || (L === ultima && !forcar)) return;
    const primeira = !ultima;
    ultima = L;
    el.innerHTML = funcao(L, opcoes);
    if (!primeira) el.classList.add('lap-pronto');
  };
  desenhar();
  if (typeof ResizeObserver === 'function') {
    let quadro = 0;
    const observador = new ResizeObserver(() => {
      if (!el.isConnected) return observador.disconnect();
      if (quadro || ultima === el.clientWidth) return;
      quadro = requestAnimationFrame(() => {
        quadro = 0;
        if (el.isConnected) desenhar();
      });
    });
    observador.observe(el);
  }
  return { atualizar(novas) { opcoes = { ...opcoes, ...novas }; desenhar(true); } };
}

/* escala "redonda" para o eixo: 0 até um teto bonito, em 3 ou 4 passos */
function lapEscala(max, passos = 4) {
  if (!(max > 0)) return { teto: 1, marcas: [0, 1] };
  const bruto = max / passos, pot = 10 ** Math.floor(Math.log10(bruto));
  const passo = [1, 2, 2.5, 5, 10].map((k) => k * pot).find((p) => p >= bruto);
  const teto = Math.ceil(max / passo) * passo;
  const marcas = [];
  for (let v = 0; v <= teto + passo / 2; v += passo) marcas.push(Math.round(v * 1e6) / 1e6);
  return { teto, marcas };
}
