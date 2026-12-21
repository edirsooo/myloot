// Carregado antes do server.js nos testes de tela (node -r). Troca a busca do programa pelo Claude falso, barra qualquer saída para a internet
// e simula disco cheio quando existe o arquivo "cheio" na pasta do falso.
'use strict';
const fs = require('fs'), path = require('path'), net = require('net');
const DIR = process.env.FALSO_DIR, APP = process.env.FALSO_APP;
require(path.join(APP, 'chat', 'process.js')).candidatos = (nome) => [{ file: process.execPath, pre: nome === 'claude' ?
  [path.join(__dirname, 'claude-falso.js'), '--falso=' + DIR] : [path.join(__dirname, 'rpc-falso.js'), nome, DIR] }];
// a busca de contas não olha a pasta pessoal de quem roda o teste
require(path.join(APP, 'chat', 'descoberta.js')).ambiente = () => ({ home: path.join(DIR, 'home'), env: {} });
// nem a lista de skills da edição de vídeo: ler centenas delas segura o servidor por vários segundos e estoura o prazo do teste
const os = require('os'), skills = require(path.join(APP, 'video', 'skills.js')), listar = skills.listar;
skills.listar = (...x) => { const h = os.homedir; os.homedir = () => path.join(DIR, 'home'); try { return listar(...x); } finally { os.homedir = h; } };
const conecta = net.Socket.prototype.connect;
net.Socket.prototype.connect = function (...a) {
  const x = Array.isArray(a[0]) ? a[0][0] : a[0], host = x && typeof x === 'object' ? x.host : a[1];
  if (x && typeof x === 'object' && x.path) return conecta.apply(this, a);
  if (host && !['127.0.0.1', 'localhost', '::1'].includes(host)) { process.nextTick(() => this.destroy(new Error('teste sem internet'))); return this; }
  return conecta.apply(this, a);
};
const w = fs.writeSync;
fs.writeSync = (...x) => {
  if (Buffer.isBuffer(x[1]) && x[1].includes('"run.state"') && /"status":"(completed|failed|cancelled|interrupted)"/.test(x[1]) && fs.existsSync(path.join(DIR, 'cheio'))) throw Object.assign(new Error('cheio'), { code: 'ENOSPC' });
  return w(...x);
};
