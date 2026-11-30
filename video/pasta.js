'use strict';
const { execFile } = require('child_process');
const { promisify } = require('util');
const { pastaReal } = require('./skills');

const executar = promisify(execFile);
const comandos = {
  win32: [['powershell.exe', ['-NoProfile', '-STA', '-Command', [
    'Add-Type -AssemblyName System.Windows.Forms',
    '$p = New-Object System.Windows.Forms.FolderBrowserDialog',
    "$p.Description = 'Escolha a pasta de materiais do MyLoot'",
    "if ($p.ShowDialog() -eq 'OK') { [Console]::OutputEncoding = [Text.Encoding]::UTF8; [Console]::WriteLine($p.SelectedPath) }",
  ].join('; ')]]],
  darwin: [['osascript', ['-e', 'POSIX path of (choose folder with prompt "Escolha a pasta de materiais do MyLoot")']]],
  linux: [
    ['zenity', ['--file-selection', '--directory', '--title=Escolha a pasta de materiais do MyLoot']],
    ['kdialog', ['--getexistingdirectory']],
  ],
};
let aberto = false;
async function escolherPasta() {
  if (aberto) return { caminho: null, aviso: 'O seletor de pastas já está aberto.' };
  aberto = true;
  try {
    for (const [bin, args] of comandos[process.platform] || []) {
      try {
        const { stdout } = await executar(bin, args, { windowsHide: true, timeout: 120000, maxBuffer: 8192 });
        const escolhido = stdout.replace(/\r?\n$/, '');
        const caminho = pastaReal(escolhido);
        if (!escolhido) return { caminho: null };
        return caminho ? { caminho } : { caminho: null, aviso: 'Escolha uma pasta existente abaixo da raiz do disco.' };
      } catch (e) {
        if (/User canceled|\(-128\)/i.test(e.stderr || '') || (e.code === 1 && !e.stderr)) return { caminho: null };
      }
    }
    return { caminho: null, aviso: 'Seletor indisponível. Digite ou cole o caminho da pasta.' };
  } finally { aberto = false; }
}

module.exports = { escolherPasta };
