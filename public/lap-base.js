// lap-base.js · números, escala e desenho responsivo dos gráficos do Financeiro (MyLoot).
let lapSequencia = 0;
const lapUid = (prefixo) => {
  lapSequencia += 1;
  return `${prefixo}-${lapSequencia}`;
};
const lapR1 = (valor) => Math.round(valor * 10) / 10;

const LAP_ENTIDADES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };
const lapEsc = (texto) => String(texto ?? '').replace(/[&<>"]/g, (letra) => LAP_ENTIDADES[letra]);

// Números no jeito brasileiro: 1.234 · 1,2 mil · R$ 48.210
const lapNumero = (valor, casas = 0) =>
  Number(valor).toLocaleString('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: casas });

function lapCompacto(valor) {
  const absoluto = Math.abs(valor);
  if (absoluto >= 1e6) return `${lapNumero(valor / 1e6, 1)} mi`;
  if (absoluto >= 1e3) return `${lapNumero(valor / 1e3, valor % 1000 ? 1 : 0)} mil`;
  return lapNumero(valor);
}

const lapReais = (valor, casas = 0) => `R$ ${lapNumero(valor, casas)}`;

// Desenha o gráfico na largura do elemento e repete quando a largura muda.
function lapMontar(alvo, desenho, opcoes) {
  let larguraAnterior = 0;

  function pintar(obrigatorio) {
    const largura = Math.round(alvo.clientWidth);
    if (!largura) return;
    if (largura === larguraAnterior && !obrigatorio) return;
    const ehPrimeiraVez = larguraAnterior === 0;
    larguraAnterior = largura;
    alvo.innerHTML = desenho(largura, opcoes);
    if (!ehPrimeiraVez) alvo.classList.add('lap-pronto');
  }

  pintar();

  if (typeof ResizeObserver === 'function') {
    let pedido = 0;
    const vigia = new ResizeObserver(() => {
      if (!alvo.isConnected) {
        vigia.disconnect();
        return;
      }
      if (pedido || alvo.clientWidth === larguraAnterior) return;
      pedido = requestAnimationFrame(() => {
        pedido = 0;
        if (alvo.isConnected) pintar();
      });
    });
    vigia.observe(alvo);
  }

  return {
    atualizar(novasOpcoes) {
      opcoes = Object.assign({}, opcoes, novasOpcoes);
      pintar(true);
    },
  };
}

// Eixo com teto arredondado (0 até um valor "bonito"), em cerca de 4 passos.
const LAP_MULTIPLOS = [1, 2, 2.5, 5, 10];
function lapEscala(maximo, passos = 4) {
  if (!(maximo > 0)) return { teto: 1, marcas: [0, 1] };
  const passoMinimo = maximo / passos;
  const ordem = Math.pow(10, Math.floor(Math.log10(passoMinimo)));
  let passo = LAP_MULTIPLOS[LAP_MULTIPLOS.length - 1] * ordem;
  for (const multiplo of LAP_MULTIPLOS) {
    if (multiplo * ordem >= passoMinimo) {
      passo = multiplo * ordem;
      break;
    }
  }
  const teto = Math.ceil(maximo / passo) * passo;
  const marcas = [];
  for (let marca = 0; marca <= teto + passo / 2; marca += passo) {
    marcas.push(Math.round(marca * 1e6) / 1e6);
  }
  return { teto, marcas };
}
