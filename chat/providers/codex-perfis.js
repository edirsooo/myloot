'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { WIN, ehUuid, novoId } = require('../util');
const { erro } = require('./rpc-common');

function pastaDoUsuario() {
  if (WIN) return path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'), 'MyLoot', 'codex-perfis');
  if (process.platform === 'darwin') return path.join(os.homedir(), 'Library', 'Application Support', 'MyLoot', 'codex-perfis');
  const xdg = process.env.XDG_DATA_HOME;
  return path.join(xdg && path.isAbsolute(xdg) ? xdg : path.join(os.homedir(), '.local', 'share'), 'MyLoot', 'codex-perfis');
}

function stat(p) {
  try { return fs.lstatSync(p); } catch (e) { if (e.code !== 'ENOENT') throw e; return null; }
}

function pastaSegura(p, st = stat(p)) {
  if (!st?.isDirectory() || st.isSymbolicLink()) throw erro('profile_unlinked', 'A pasta local do perfil do Codex mudou ou é um atalho.');
}

function copiarPerfil(origem, destino) {
  fs.cpSync(origem, destino, { recursive: true, force: false, errorOnExist: true, filter(src) {
    const st = fs.lstatSync(src);
    if (!st.isDirectory() && !st.isFile()) throw erro('profile_unlinked', 'O perfil antigo do Codex tem atalhos ou arquivos especiais. Confira a pasta antes de migrar.');
    return true;
  } });
}

module.exports = function perfisCodex({ codexProfilesDir, codexLegacyRoots = [], neutra }) {
  const raiz = path.resolve(codexProfilesDir || process.env.MYLOOT_CODEX_PROFILES_DIR || pastaDoUsuario());
  const home = (profile) => ehUuid(profile?.profileRef) ? path.join(raiz, profile.profileRef) : null;

  function prepararPerfil(profile, novo = false) {
    const dir = home(profile);
    if (!dir) return null;
    try {
      const ref = profile.profileRef;
      const antigas = new Set([path.resolve(neutra(), '..', 'codex-perfis', ref)]);
      // O UUID encontra o perfil mesmo depois de a pasta de dados trocar de nome.
      for (const legada of codexLegacyRoots) {
        const st = stat(legada);
        if (!st) continue;
        pastaSegura(legada, st);
        for (const item of fs.readdirSync(legada, { withFileTypes: true })) {
          if (!/^[0-9a-f]{20}$/.test(item.name)) continue;
          if (!item.isDirectory()) continue;
          antigas.add(path.join(legada, item.name, ref));
        }
      }
      const atual = stat(dir);
      const fontes = new Set(), retomadas = new Set();
      for (const antiga of antigas) {
        if (stat(antiga)) { pastaSegura(antiga); fontes.add(fs.realpathSync.native(antiga)); }
        const arquivo = antiga + '.migrando';
        if (!atual && stat(arquivo)) { pastaSegura(arquivo); retomadas.add(fs.realpathSync.native(arquivo)); }
      }
      if (fontes.size + retomadas.size + Number(!!atual) > 1) {
        throw erro('profile_unlinked', 'Há duas pastas deste perfil do Codex. Confira a migração antes de continuar.');
      }
      if (atual) { pastaSegura(raiz); pastaSegura(dir, atual); return dir; }
      if (!novo && !fontes.size && !retomadas.size) {
        throw erro('profile_unlinked', 'A pasta salva deste perfil do Codex está ausente. Recupere-a antes de continuar.');
      }
      fs.mkdirSync(raiz, { recursive: true, mode: 0o700 });
      pastaSegura(raiz);
      const origem = [...fontes][0];
      if (origem) {
        try { fs.renameSync(origem, dir); return dir; }
        catch (e) { if (e.code !== 'EXDEV') throw e; }
        // Entre discos, guarda o original com nome recuperável antes de copiar.
        fs.renameSync(origem, origem + '.migrando');
      }
      const preservada = origem ? origem + '.migrando' : [...retomadas][0];
      if (preservada) {
        const parcial = fs.mkdtempSync(path.join(raiz, ref + '.parcial-'));
        const copia = path.join(parcial, 'perfil');
        copiarPerfil(preservada, copia);
        fs.renameSync(copia, dir);
      } else fs.mkdirSync(dir, { mode: 0o700 });
      return dir;
    } catch (e) {
      if (e.code === 'profile_unlinked') throw e;
      const emUso = ['EBUSY', 'EPERM', 'EACCES'].includes(e.code);
      throw erro('profile_unlinked', emUso ?
        'Não consegui acessar os arquivos deste perfil do Codex. Feche o Codex se estiver aberto e confira as permissões da pasta.' :
        'Não consegui migrar a pasta deste perfil do Codex. Confira a pasta e tente de novo.');
    }
  }
  return { home, prepararPerfil };
};
