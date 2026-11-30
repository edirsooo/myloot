'use strict';
const path = require('path');
const { execFile } = require('child_process');
const { promisify } = require('util');
const { verificar, soltos } = require('./materiais');

const executar = promisify(execFile);
const PRAZO = 10 * 60 * 1000;
const delim = '\x1f';
const comandosMac = [
  'on run argv',
  'set titulo to item 1 of argv',
  'set inicio to item 2 of argv',
  'set diretorio to path to home folder',
  'if inicio is not "" then set diretorio to POSIX file inicio as alias',
  'if item 3 of argv is "pasta" then',
  'return POSIX path of (choose folder with prompt titulo default location diretorio)',
  'end if',
  'set escolhidos to choose file with prompt titulo default location diretorio with multiple selections allowed',
  'set resultado to {}',
  'repeat with arquivo in escolhidos',
  'set end of resultado to POSIX path of (contents of arquivo)',
  'end repeat',
  'set AppleScript\'s text item delimiters to ASCII character 31',
  'return resultado as text',
  'end run',
].join('\n');
function comandos(plataforma, tipo, titulo, inicio) {
  const pasta = tipo === 'pasta', dir = inicio ? inicio + path.sep : '';
  switch (plataforma) {
    case 'win32':
      return [['powershell.exe', ['-NoProfile', '-NonInteractive', '-STA', '-ExecutionPolicy', 'Bypass', '-File', path.join(__dirname, 'seletor-windows.ps1')], (s) => JSON.parse(s)]];
    case 'darwin':
      return [['osascript', ['-e', comandosMac, '--', titulo, inicio, tipo], (s) => s.split(delim)]];
    case 'linux':
      return [
        ['zenity', ['--file-selection', '--title=' + titulo, ...(dir ? ['--filename=' + dir] : []),
          ...(pasta ? ['--directory'] : ['--multiple', '--separator=' + delim])], (s) => s.split(delim)],
        ['kdialog', ['--title', titulo, pasta ? '--getexistingdirectory' : '--getopenfilename', dir || '.', ...(!pasta ? ['--multiple', '--separate-output'] : [])],
          (s) => pasta ? [s] : s.split(/\r?\n/)],
      ];
    default: return [];
  }
}

function criarSeletor({ executarComando = executar, plataforma = process.platform } = {}) {
  let aberto;
  return {
    cancelar(id) {
      if (aberto && aberto.id === id) aberto.controle.abort();
    },
    async escolher(tipo, x, res) {
      if (aberto) return { estado: 'ocupado', aviso: 'Já existe uma janela de escolha aberta. Procure por ela na barra de tarefas.' };
      const controle = new AbortController();
      aberto = { id: x.id, controle };
      const fechar = () => controle.abort();
      res?.once('close', fechar);
      const titulo = typeof x.titulo === 'string' && x.titulo.replace(/[\x00-\x1f]/g, '').trim().slice(0, 120)
        || (tipo === 'pasta' ? 'Escolher pasta no MyLoot' : 'Escolher arquivos no MyLoot');
      const inicio = verificar(x.inicio).caminho || '';
      const env = { ...process.env, MYLOOT_PICK_TITLE: titulo, MYLOOT_PICK_START: inicio, MYLOOT_PICK_KIND: tipo };
      const cancelado = { estado: 'cancelado', caminho: null, caminhos: [] };
      try {
        for (const [exe, args, decodificar] of comandos(plataforma, tipo, titulo, inicio)) {
          try {
            const { stdout } = await executarComando(exe, args, { env, windowsHide: true, timeout: PRAZO, signal: controle.signal, maxBuffer: 1024 * 1024, encoding: 'utf8' });
            if (controle.signal.aborted) return cancelado;
            const saida = stdout.replace(/^\uFEFF|\r?\n$/g, '');
            const caminhos = saida ? decodificar(saida) : [];
            if (!Array.isArray(caminhos)) continue;
            if (!caminhos.length) return cancelado;
            if (tipo === 'pasta') {
              const p = verificar(caminhos[0], false, plataforma !== 'darwin');
              if (!p.ok) return { estado: 'invalido', aviso: p.mensagem };
              return { estado: 'ok', caminho: p.caminho };
            }
            const arquivos = soltos(caminhos);
            if (!arquivos.ok) return { estado: 'invalido', aviso: arquivos.mensagem };
            const filtros = Array.isArray(x.tipos) ? x.tipos.filter((t) => typeof t === 'string').slice(0, 50) : [];
            const filtrados = arquivos.arquivos.filter((a) => !filtros.length || filtros.some((t) =>
              t === a.tipo || t.toLowerCase() === path.extname(a.nome).toLowerCase()));
            if (!filtrados.length) return { estado: 'invalido', aviso: 'Escolha arquivos dos tipos solicitados.' };
            return { estado: 'ok', caminhos: filtrados.map((a) => a.caminho) };
          } catch (e) {
            if (controle.signal.aborted || e.killed || /User canceled|\(-128\)/i.test(e.stderr || '') ||
                (plataforma === 'linux' && e.code === 1 && !/cannot open display|could not connect to display|qt\.qpa/i.test(e.stderr || ''))) return cancelado;
          }
        }
        return { estado: 'indisponivel', caminho: null, caminhos: [] };
      } finally {
        res?.removeListener('close', fechar);
        aberto = null;
      }
    },
  };
}

module.exports = { criarSeletor, PRAZO };
