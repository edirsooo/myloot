'use strict';
// Contrato portátil para publicar quadros de qualquer motor no painel do MyLoot.
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const { deflateSync } = require('zlib');
const { parseArgs } = require('util');
const { MAX_FRAME, sha, atomico, jsonAtomico, ler, quadroMime, revNome, diario, acrescentar } = require('../video/arquivos');
const { crc32 } = require('../exportar');
const { inspecionar, ESTABILIDADE } = require('../video/mp4');
const numero = { type: 'string' };
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));

function sintético(i) {
  const w = 480, h = 270, linhas = Buffer.alloc(h * (w * 3 + 1));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const p = y * (w * 3 + 1) + x * 3 + 1;
    const objeto = Math.abs(x - ((i * 27) % w)) < 38 && Math.abs(y - 135) < 38;
    linhas[p] = objeto ? 250 : 24 + 40 * x / w;
    linhas[p + 1] = objeto ? 172 : 43 + 75 * y / h;
    linhas[p + 2] = objeto ? 52 : 78 + 45 * x / w;
  }
  const bloco = (nome, dados) => {
    const buf = Buffer.alloc(dados.length + 12);
    buf.writeUInt32BE(dados.length); buf.write(nome, 4); dados.copy(buf, 8);
    buf.writeUInt32BE(crc32(buf.subarray(4, -4)) >>> 0, buf.length - 4);
    return buf;
  };
  const h1 = Buffer.alloc(13); h1.writeUInt32BE(w); h1.writeUInt32BE(h, 4); h1[8] = 8; h1[9] = 2;
  return Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), bloco('IHDR', h1), bloco('IDAT', deflateSync(linhas)), bloco('IEND', Buffer.alloc(0))]);
}

async function main(args) {
  const sep = args.indexOf('--');
  const argsMotor = sep < 0 ? [] : args.splice(sep).slice(1);
  const { values: o, positionals: [cmd, alvo, ...nota] } = parseArgs({
    args, allowPositionals: true, options: {
      dir: numero, rev: numero, arquivo: numero, t: numero, progresso: numero, etapa: numero,
      pid: numero, erro: numero, segundos: numero, fps: numero, mp4: numero, previa: numero, 'total-seg': numero, ffmpeg: numero,
    },
  });
  const rev = Number(o.rev || process.env.MYLOOT_VIDEO_REV);
  const dir = path.resolve(o.dir || process.env.MYLOOT_VIDEO_REV_DIR || '.');
  if (!Number.isSafeInteger(rev) || rev < 1 || path.basename(dir) !== revNome(rev) || !fs.statSync(dir).isDirectory()) throw new Error('Informe --dir e --rev da revisão criada pelo MyLoot.');
  const estadoFile = path.join(dir, 'estado.json'), pedidos = path.resolve(dir, '..', '..', 'pedidos.jsonl');
  const destino = path.join(dir, 'saida.mp4');
  const parou = () => fs.existsSync(path.join(dir, 'cancelar.json'));
  const atualizar = (estado, x) => {
    if (parou()) estado = 'cancelled';
    jsonAtomico(estadoFile, { rev, estado, atualizadoEm: new Date().toISOString(), ...x });
  };
  const lerQuadro = (f) => {
    if (fs.statSync(f).size > MAX_FRAME) throw new Error('O quadro excede 2 MB.');
    return fs.readFileSync(f);
  };
  function quadro(buf, t) {
    if (parou()) return;
    if (!Number.isFinite(t) || t < 0) throw new Error('Informe o instante em segundos.');
    const mime = quadroMime(buf);
    if (!mime) throw new Error('O quadro precisa ser um JPEG, PNG ou WebP completo de até 2 MB.');
    const arquivo = 'ultimo.' + ({ 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' })[mime];
    atomico(path.join(dir, arquivo), buf);
    jsonAtomico(path.join(dir, 'ultimo.json'), { rev, t, arquivo, sha256: sha(buf), quando: new Date().toISOString() });
  }
  const feito = async () => {
    if (parou()) return atualizar('cancelled');
    const antes = inspecionar(dir);
    await sleep(ESTABILIDADE);
    if (parou()) return atualizar('cancelled');
    const fim = inspecionar(dir);
    if (!fim || fim.tamanho !== antes?.tamanho || fim.mtime !== antes.mtime) {
      const erro = 'O MP4 está incompleto ou ainda está sendo gravado. Finalize o arquivo e peça de novo.';
      atualizar('failed', { erro });
      throw new Error(erro);
    }
    atualizar('done', { progresso: 1, duracao: fim.duracao });
  };
  if (cmd === 'pedidos') return console.log(JSON.stringify(diario(pedidos).filter((p) => p.status === 'pendente'), null, 2));
  if (cmd === 'feito') {
    if (parou() || ler(estadoFile)?.estado !== 'done') throw new Error('Conclua esta revisão antes de marcar o pedido.');
    if (!diario(pedidos).some((p) => p.id === alvo && p.status === 'pendente' && p.rev < rev)) throw new Error('Pedido pendente de revisão anterior não encontrado.');
    return acrescentar(pedidos, { id: alvo, status: 'feito', revAplicada: rev, feitoEm: new Date().toISOString(), nota: nota.join(' ').slice(0, 500) });
  }
  if (cmd === 'state') {
    // Este comando termina já. O motor externo pode informar o PID que segue renderizando.
    const antes = o.pid === undefined && ler(estadoFile);
    const herdar = antes?.rev === rev && antes.estado === 'running' && !antes.pulsoAvulso && Number.isSafeInteger(antes.pid) && antes.pid > 0;
    const pid = herdar ? antes.pid : o.pid === undefined ? process.pid : Number(o.pid);
    if (!Number.isSafeInteger(pid) || pid < 1) throw new Error('Informe um PID de render válido.');
    return atualizar('running', { pid, ...(herdar && { pidMotor: antes.pidMotor, pidDesde: antes.pidDesde || antes.atualizadoEm }),
      pulsoAvulso: !herdar && o.pid === undefined, progresso: Number(o.progresso), tAtual: Number(o.t), etapa: o.etapa });
  }
  if (cmd === 'frame') {
    if (parou()) throw new Error('Render cancelado.');
    return quadro(lerQuadro(o.arquivo), Number(o.t));
  }
  if (cmd === 'done') return feito();
  if (cmd === 'fail') return atualizar('failed', { erro: o.erro || 'O render falhou.' });
  if (cmd === 'test') {
    const duracao = Math.max(1, Math.min(30, Number(o.segundos) || 8));
    const fps = Math.max(1, Math.min(30, Number(o.fps) || 2));
    for (let i = 0; i < duracao * fps; i++) {
      if (parou()) return atualizar('cancelled');
      quadro(sintético(i), i / fps);
      atualizar('running', { progresso: i / (duracao * fps), tAtual: i / fps, etapa: 'Gerando quadros de teste', pid: process.pid });
      await sleep(1000 / fps);
    }
    if (parou()) return atualizar('cancelled');
    if (o.mp4) {
      fs.copyFileSync(o.mp4, destino, fs.constants.COPYFILE_EXCL);
      return feito();
    }
    atualizar('failed', { erro: 'Prévia de teste concluída. Forneça --mp4 para testar a entrega.' });
    return;
  }
  if (cmd === 'ffmpeg') {
    if (parou()) return atualizar('cancelled');
    const parcial = path.join(dir, 'saida.part.mp4');
    if (fs.existsSync(destino) || fs.existsSync(parcial)) throw new Error('Esta revisão já tem um arquivo de saída.');
    const total = Number(o['total-seg']);
    const executavel = o.ffmpeg || 'ffmpeg';
    const proc = spawn(executavel, ['-n', '-nostdin', '-progress', 'pipe:1', '-stats_period', '0.6', ...argsMotor, parcial], { windowsHide: true, stdio: ['ignore', 'pipe', 'inherit'] });
    let ultima = 0, tempo = 0, linhas = '';
    atualizar('running', { pid: process.pid, pidMotor: proc.pid });
    proc.stdout.setEncoding('utf8').on('data', (s) => {
      linhas += s;
      const lote = linhas.split('\n'); linhas = lote.pop();
      for (const linha of lote) if (linha.startsWith('out_time_us=')) tempo = Math.max(0, Number(linha.slice(12)) / 1e6 || 0);
      if (parou() || Date.now() - ultima < 550) return;
      ultima = Date.now();
      atualizar('running', { pid: process.pid, pidMotor: proc.pid, progresso: total > 0 ? Math.min(1, tempo / total) : null, tAtual: tempo });
      if (o.previa) try { quadro(lerQuadro(o.previa), tempo); } catch (_) {}
    });
    const vigia = setInterval(() => { if (parou()) proc.kill(); }, 250);
    try {
      const codigo = await new Promise((ok, no) => { proc.once('error', no); proc.once('close', ok); });
      if (parou()) return atualizar('cancelled');
      if (codigo !== 0) throw new Error('O FFmpeg terminou com erro.');
      fs.renameSync(parcial, destino);
      if (!o.previa && !ler(path.join(dir, 'ultimo.json'))) {
        const jpg = path.join(dir, 'previa-final.jpg');
        await new Promise((ok) => {
          const extrair = spawn(executavel, ['-n', '-nostdin', '-loglevel', 'error', '-i', destino, '-frames:v', '1',
            '-vf', 'scale=960:960:force_original_aspect_ratio=decrease', jpg], { windowsHide: true, stdio: 'ignore' });
          extrair.once('error', ok);
          extrair.once('close', ok);
        });
        if (fs.existsSync(jpg)) quadro(lerQuadro(jpg), 0);
      }
      return feito();
    } catch (e) { atualizar('failed', { erro: e.message }); throw e; }
    finally { clearInterval(vigia); }
  }
  throw new Error('Use state, frame, done, fail, pedidos, feito, ffmpeg ou test.');
}
main(process.argv.slice(2)).catch((e) => { console.error(e.message); process.exitCode = 1; });
