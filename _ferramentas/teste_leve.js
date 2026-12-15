// Prepara cópias de teste com anexos pequenos e dados isolados.
// Pela linha de comando:
//   node teste_leve.js app <origem>        imprime a pasta do app a usar nos testes (o repositório vira uma cópia leve em pasta fixa)
//   node teste_leve.js copiar <destino>    copia o app deste repositório para <destino> com os anexos minúsculos
//   node teste_leve.js preparar <pasta>    alivia as cópias ml_*/app em <pasta> e em <pasta>/t
//   node teste_leve.js enxugar <pasta>     esvazia os arquivos grandes de uma rodada (MYLOOT_GUARDA=1 mantém)
const fs = require('fs'), path = require('path'), os = require('os'), crypto = require('crypto');
const REPO = path.resolve(__dirname, '..'), FIXA = path.join(os.tmpdir(), 'myloot-testes'), LIMITE = 64 * 1024;
const MP4 = Buffer.from('AAAAIGZ0eXBpc29tAAACAGlzb21pc28yYXZjMW1wNDEAAAMxbW9vdgAAAGxtdmhkAAAAAAAAAAAAAAAAAAAD6AAAAfQAAQAAAQAAAAAAAAAAAAAAAAEAAAAAAAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAgAAAlx0cmFrAAAAXHRraGQAAAADAAAAAAAAAAAAAAABAAAAAAAAAfQAAAAAAAAAAAAAAAAAAAAAAAEAAAAAAAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAAABAAAAAAEAAAABAAAAAAAAkZWR0cwAAABxlbHN0AAAAAAAAAAEAAAH0AAAAAAABAAAAAAHUbWRpYQAAACBtZGhkAAAAAAAAAAAAAAAAAABAAAAAIABVxAAAAAAALWhkbHIAAAAAAAAAAHZpZGUAAAAAAAAAAAAAAABWaWRlb0hhbmRsZXIAAAABf21pbmYAAAAUdm1oZAAAAAEAAAAAAAAAAAAAACRkaW5mAAAAHGRyZWYAAAAAAAAAAQAAAAx1cmwgAAAAAQAAAT9zdGJsAAAAv3N0c2QAAAAAAAAAAQAAAK9hdmMxAAAAAAAAAAEAAAAAAAAAAAAAAAAAAAAAAEAAQABIAAAASAAAAAAAAAABFExhdmM2My4xLjEwMiBsaWJ4MjY0AAAAAAAAAAAAAAAAGP//AAAANWF2Y0MBZAAK/+EAGGdkAAqs2UQmwEQAAAMABAAAAwAgPEiWWAEABmjr48siwP34+AAAAAAQcGFzcAAAAAEAAAABAAAAFGJ0cnQAAAAAAAAuQAAAAAAAAAAYc3R0cwAAAAAAAAABAAAAAgAAEAAAAAAUc3RzcwAAAAAAAAABAAAAAQAAABxzdHNjAAAAAAAAAAEAAAABAAAAAgAAAAEAAAAcc3RzegAAAAAAAAAAAAAAAgAAAtYAAAAOAAAAFHN0Y28AAAAAAAAAAQAAA2EAAABhdWR0YQAAAFltZXRhAAAAAAAAACFoZGxyAAAAAAAAAABtZGlyYXBwbAAAAAAAAAAAAAAAACxpbHN0AAAAJKl0b28AAAAcZGF0YQAAAAEAAAAATGF2ZjYzLjEuMTAyAAAACGZyZWUAAALsbWRhdAAAAq0GBf//qdxF6b3m2Ui3lizYINkj7u94MjY0IC0gY29yZSAxNjUgcjMyMjMgMDQ4MGNiMCAtIEguMjY0L01QRUctNCBBVkMgY29kZWMgLSBDb3B5bGVmdCAyMDAzLTIwMjUgLSBodHRwOi8vd3d3LnZpZGVvbGFuLm9yZy94MjY0Lmh0bWwgLSBvcHRpb25zOiBjYWJhYz0xIHJlZj0zIGRlYmxvY2s9MTowOjAgYW5hbHlzZT0weDM6MHgxMTMgbWU9aGV4IHN1Ym1lPTcgcHN5PTEgcHN5X3JkPTEuMDA6MC4wMCBtaXhlZF9yZWY9MSBtZV9yYW5nZT0xNiBjaHJvbWFfbWU9MSB0cmVsbGlzPTEgOHg4ZGN0PTEgY3FtPTAgZGVhZHpvbmU9MjEsMTEgZmFzdF9wc2tpcD0xIGNocm9tYV9xcF9vZmZzZXQ9LTIgdGhyZWFkcz0yIGxvb2thaGVhZF90aHJlYWRzPTEgc2xpY2VkX3RocmVhZHM9MCBucj0wIGRlY2ltYXRlPTEgaW50ZXJsYWNlZD0wIGJsdXJheV9jb21wYXQ9MCBjb25zdHJhaW5lZF9pbnRyYT0wIGJmcmFtZXM9MyBiX3B5cmFtaWQ9MiBiX2FkYXB0PTEgYl9iaWFzPTAgZGlyZWN0PTEgd2VpZ2h0Yj0xIG9wZW5fZ29wPTAgd2VpZ2h0cD0yIGtleWludD0yNTAga2V5aW50X21pbj00IHNjZW5lY3V0PTQwIGludHJhX3JlZnJlc2g9MCByY19sb29rYWhlYWQ9NDAgcmM9Y3JmIG1idHJlZT0xIGNyZj0yMy4wIHFjb21wPTAuNjAgcXBtaW49MCBxcG1heD02OSBxcHN0ZXA9NCBpcF9yYXRpbz0xLjQwIGFxPTE6MS4wMACAAAAAIWWIhAAR//73iB8yy2+catdyEeesVP1GIxltc+dmuhineQAAAApBmiFsQQ/+qlfe', 'base64');

function pdf(nome) {
  const t = 'BT /F1 12 Tf 20 100 Td (' + nome.replace(/[^\x20-\x7e]|[()\\]/g, '_') + ') Tj ET';
  const objs = ['<</Type/Catalog/Pages 2 0 R>>', '<</Type/Pages/Kids[3 0 R]/Count 1>>', '<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]/Resources<</Font<</F1 5 0 R>>>>/Contents 4 0 R>>',
    '<</Length ' + t.length + '>>\nstream\n' + t + '\nendstream', '<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>'];
  let s = '%PDF-1.4\n'; const pos = [];
  objs.forEach((o, i) => { pos.push(s.length); s += (i + 1) + ' 0 obj\n' + o + '\nendobj\n'; });
  const x = s.length;
  return Buffer.from(s + 'xref\n0 6\n0000000000 65535 f \n' + pos.map((p) => String(p).padStart(10, '0') + ' 00000 n \n').join('') + 'trailer\n<</Size 6/Root 1 0 R>>\nstartxref\n' + x + '\n%%EOF\n');
}
const miniatura = (nome) => /\.pdf$/i.test(nome) ? pdf(nome) : /\.mp4$/i.test(nome) ? Buffer.concat([MP4, Buffer.from(nome)]) : Buffer.from('teste ' + nome);
// pasta de verdade (o repositório ou uma instalação em uso): nunca é alterada
const ehReal = (d) => fs.existsSync(path.join(d, '.git')) || fs.existsSync(path.join(d, 'data', 'db.json'));
// só se esvazia o que está dentro da pasta temporária do sistema
const real = (p) => { try { return fs.realpathSync.native(p).toLowerCase(); } catch (_) { return path.resolve(p).toLowerCase(); } };
const noTemp = (p) => real(p).startsWith(real(os.tmpdir()) + path.sep);

// escreve em <destino>/exemplos os .json de <origem>/exemplos e uma miniatura de cada anexo (o conteúdo depende só do nome)
function exemplos(destino, origem = destino) {
  if (ehReal(destino)) throw new Error('teste_leve: não mexo nos exemplos de uma pasta em uso: ' + destino);
  const de = path.join(origem, 'exemplos'), para = path.join(destino, 'exemplos');
  const anda = (rel) => {
    for (const e of fs.readdirSync(path.join(de, rel), { withFileTypes: true })) {
      const r = path.join(rel, e.name), src = path.join(de, r), dst = path.join(para, r);
      if (e.isDirectory()) { fs.mkdirSync(dst, { recursive: true }); anda(r); continue; }
      const novo = /\.json$/i.test(e.name) ? fs.readFileSync(src) : miniatura(e.name);
      let atual = null; try { atual = fs.readFileSync(dst); } catch (_) {}
      if (!atual || !atual.equals(novo)) fs.writeFileSync(dst, novo);
    }
  };
  if (!fs.existsSync(de)) return;
  fs.mkdirSync(para, { recursive: true }); anda('');
}

function copiar(destino, origem = REPO) {
  const fora = /^[\\/](data|exemplos|docs|\.git|\.claude|_propostas|_pain[^\\/]*)([\\/]|$)/;
  fs.cpSync(origem, destino, { recursive: true, force: true, filter: (s) => !fora.test(s.slice(path.resolve(origem).length)) });
  exemplos(destino, origem);
  return destino;
}

// pasta do app a usar num teste: cópia de teste é aliviada no lugar; o repositório é copiado para uma pasta fixa (sempre a mesma, sobrescrita)
function app(origem) {
  origem = path.resolve(origem);
  if (!ehReal(origem)) { exemplos(origem); return origem; }
  return copiar(path.join(FIXA, 'app-' + crypto.createHash('sha1').update(origem.toLowerCase()).digest('hex').slice(0, 8)), origem);
}

// sobrescreve com vazio o que passou de 64 KB (anexos, cópias do banco, zips). Imagens ficam: são a evidência dos testes de tela.
// Fora da pasta temporária não faz nada, para nunca esvaziar dados de verdade
function enxugar(pasta) {
  if (process.env.MYLOOT_GUARDA || !noTemp(pasta)) return;
  let itens; try { itens = fs.readdirSync(pasta, { withFileTypes: true }); } catch (_) { return; }
  for (const e of itens) {
    const p = path.join(pasta, e.name);
    if (e.isDirectory()) enxugar(p);
    else if (e.isFile() && !/\.(png|jpe?g|webp)$/i.test(e.name)) try { if (fs.statSync(p).size > LIMITE) fs.writeFileSync(p, ''); } catch (_) {}
  }
}

function aliviar(base) {
  for (const raiz of [base, path.join(base, 't')]) {
    let nomes = []; try { nomes = fs.readdirSync(raiz); } catch (_) {}
    for (const n of nomes) { const a = path.join(raiz, n, 'app'); if (/^ml_\d+$/.test(n) && fs.existsSync(path.join(a, 'server.js'))) app(a); }
  }
}

// uma linha no começo do teste: alivia as cópias do app ao lado dele e, na saída, esvazia o que a rodada deixou de grande
function preparar(base, rodada) {
  aliviar(base);
  if (rodada) process.on('exit', () => enxugar(rodada));
}

module.exports = { app, copiar, exemplos, enxugar, preparar, noTemp, ehReal, FIXA };

if (require.main === module) {
  const [cmd, alvo] = process.argv.slice(2);
  const f = { app: (a) => console.log(app(a)), copiar: (a) => console.log(copiar(path.resolve(a))), preparar: aliviar, enxugar }[cmd];
  if (!f || !alvo) { console.log('uso: node teste_leve.js app|copiar|preparar|enxugar <pasta>'); process.exit(1); }
  f(alvo);
}
