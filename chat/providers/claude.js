// Chat da aba IA: adaptador do Claude Code (o programa oficial já instalado e logado neste computador).
// O MyLoot só conversa com ele por stdin/stdout. Login, regras, skills, MCP e permissões são os da própria ferramenta.
'use strict';
const { ChatError, ehUuid, novoId, sha, linha, bytes, limpar, chaveCaminho, visivel, esforcoPadrao } = require('../util');
const path = require('path');
const proc = require('../process');

const PACOTE = '@anthropic-ai/claude-code';
const MODOS = [
  { id: 'manual', label: 'Perguntar antes', hint: 'Pede a sua permissão antes de mudar arquivos e rodar comandos.' },
  { id: 'acceptEdits', label: 'Aceitar edições', hint: 'Edita arquivos sem perguntar; o resto continua perguntando.' },
  { id: 'plan', label: 'Só planejar', hint: 'Lê e monta um plano, sem mudar nada.' },
  { id: 'auto', label: 'Automático', hint: 'A própria ferramenta decide o que precisa perguntar.' },
  { id: 'dontAsk', label: 'Não perguntar', hint: 'Só faz o que já está liberado; o resto é negado sem perguntar.' },
  { id: 'bypassPermissions', label: 'Acesso total', hint: 'Faz tudo sem perguntar. Use só em pastas que você pode refazer.', wide: true },
];
const ESFORCOS = ['low', 'medium', 'high', 'xhigh', 'max'];
const ID_ESFORCO = /^[a-z][a-z0-9_-]{0,24}$/;
// 2.1.332 foi a primeira versão confirmada localmente com apply_flag_settings para Ultracode.
function aceitaProvaUltra(version) {
  const [a, b, c] = String(version).split('.').map(Number);
  return a > 2 || (a === 2 && (b > 1 || (b === 1 && c >= 332)));
}
const ajustes = (request_id, settings) => ({ type: 'control_request', request_id, request: { subtype: 'apply_flag_settings', settings } });
const vazio = { efforts: [], defaultEffort: null, speeds: ['default'], ultracode: false };
const ID_MODELO = /^[A-Za-z0-9][\w.:@/[\]-]{0,119}$/;
const recomendado = (m) => { const t = m.resolvedModel + ' ' + m.displayName; return /opus[ -]?5[.-]5/i.test(t) || /fable[ -]?5[.-]2/i.test(t); };

function classificar(txt, padrao = 'provider_error') {
  const t = String(txt || '');
  if (/unknown option|unknown argument|permission-prompt/i.test(t)) return ['permission_unsupported', 'Esta versão do Claude Code é antiga para o chat. Atualize com o comando "claude update" e tente de novo.', false];
  if (/No conversation found|session .*not found/i.test(t)) return ['native_session_missing', 'O histórico desta conversa não está mais no Claude Code deste computador. Comece uma conversa nova.', false];
  if (/already in use/i.test(t)) return ['native_session_busy', 'O Claude Code já conhece esta conversa. Envie de novo para continuar.', true];
  if (/not logged in|log ?in|authentication|unauthorized|OAuth|invalid api key|\b401\b/i.test(t)) return ['login_required', 'O Claude Code não está com a sua conta ligada. Abra o terminal, rode "claude" e entre na conta.', true];
  if (/model.*(not (exist|found|available|support)|unavailable|access)|issue with the selected model/i.test(t)) return ['model_unavailable', 'Esse modelo não está disponível na sua conta. Escolha outro e envie de novo.', false];
  if (/usage limit|rate.?limit|limit reached|\b429\b/i.test(t)) return ['rate_limited', 'O limite de uso da sua conta do Claude foi atingido. Espere renovar ou escolha outro modelo.', true];
  if (/billing|credit/i.test(t)) return ['billing_error', 'O Claude recusou por causa do plano ou dos créditos da conta.', false];
  if (/overloaded|\b5\d\d\b/i.test(t)) return ['provider_busy', 'O Claude está sobrecarregado agora. Tente de novo em instantes.', true];
  return [padrao, 'O Claude Code não conseguiu terminar' + (t ? ': ' + limpar(t, 260) : '.'), true];
}

// o que aparece na tela sobre a ferramenta usada: só campos conhecidos, curtos e em texto puro
const NOMES = { Bash: 'Comando', PowerShell: 'Comando', Read: 'Ler arquivo', Write: 'Criar arquivo', Edit: 'Editar arquivo', MultiEdit: 'Editar arquivo', NotebookEdit: 'Editar notebook', Glob: 'Procurar arquivos', Grep: 'Procurar no texto', WebFetch: 'Abrir página', WebSearch: 'Pesquisar na web', Task: 'Ajudante', Agent: 'Ajudante', TodoWrite: 'Lista de passos', AskUserQuestion: 'Pergunta', ExitPlanMode: 'Plano pronto', Skill: 'Skill' };
const CAMPOS = ['command', 'file_path', 'notebook_path', 'path', 'pattern', 'url', 'query', 'description', 'skill', 'prompt'];
function resumo(input) {
  const i = input && typeof input === 'object' ? input : {};
  for (const k of CAMPOS) {
    if (typeof i[k] !== 'string' || !i[k].trim()) continue;
    return k === 'pattern' && typeof i.path === 'string' ? linha(i[k], 140) + ' · ' + linha(i.path, 140) : linha(i[k], 300);
  }
  return '';
}
// no pedido de permissão a pessoa precisa ver TUDO que vai acontecer (comando inteiro, destino e trecho)
// caractere invisível, de controle ou que inverte a ordem do texto aparece pelo código, para nada ficar escondido
const MOSTRA = 120000, PREVIA = 20000; // até MOSTRA o pedido aparece inteiro; acima disso só dá para negar
const proprio = (o, k) => (Object.prototype.hasOwnProperty.call(o, k) ? o[k] : null);
const ROTULO = { command: 'Comando', description: 'O que faz', file_path: 'Arquivo', notebook_path: 'Arquivo', path: 'Pasta', content: 'Conteúdo', old_string: 'Trecho atual', new_string: 'Trecho novo', url: 'Endereço', query: 'Busca', pattern: 'Procurar por', prompt: 'Pedido', plan: 'Plano' };
function detalhe(input) {
  const L = [];
  for (const [k, v] of Object.entries(input)) { const s = typeof v === 'string' ? v : JSON.stringify(v); if (s != null) L.push((proprio(ROTULO, k) || k) + ': ' + s); }
  return visivel(L.join('\n'));
}
function perguntas(input) {
  const Q = Array.isArray(input.questions) ? input.questions : null;
  if (!Q || !Q.length || Q.length > 8) return null;
  const out = [];
  for (const q of Q) {
    if (!q || typeof q.question !== 'string' || !Array.isArray(q.options) || q.options.length > 12) return null;
    if (q.options.some((o) => !o || typeof o.label !== 'string' || o.label.length > 400 || String(o.description || '').length > 800)) return null; // não caberia inteira na tela
    out.push({ question: q.question, header: linha(q.header, 60), multiSelect: !!q.multiSelect, options: q.options.map((o) => ({ label: o.label, description: String(o.description || '') })) });
  }
  return JSON.stringify(out).length > MOSTRA ? null : out;
}

// opts: pathCompleto() -> PATH a usar; candidatos() injetável nos testes; neutra() -> pasta vazia para as consultas
module.exports = function createClaude({ pathCompleto, candidatos, neutra, prazos = {} }) {
  const T = Object.assign({ handshake: 30000, abertura: 90000, graca: 5000, saida: 20000 }, prazos);
  const env = () => proc.ambiente(pathCompleto());
  const achar = candidatos || (() => proc.candidatos('claude', PACOTE, pathCompleto()));
  const nossos = proc.grupo(), consultar = (exe, args, cwd) => proc.consultar(exe, args, { env: env(), cwd, dono: nossos });
  let inst = null, instEm = 0, cat = null, catEm = 0, catRodando = null, probando = null;

  const contaDe = (j) => [j.email, j.orgId].filter((x) => typeof x === 'string' && x).join('|');
  async function examinar() {
    let r = { status: 'missing', loggedIn: null, version: '', exe: null, installationId: '', conta: '' };
    for (const exe of achar()) {
      const v = await consultar(exe, ['--version'], neutra());
      if (!/Claude Code/i.test(v.out)) { r.status = 'broken'; continue; }
      r = { status: 'unknown', loggedIn: null, version: (v.out.match(/\d+(\.\d+)+/) || [''])[0], exe, installationId: sha([exe.file, ...exe.pre].join('|').toLowerCase()).slice(0, 16), conta: '' };
      const a = await consultar(exe, ['auth', 'status', '--json'], neutra());
      let j = null; try { j = JSON.parse(a.out.slice(a.out.indexOf('{'))); } catch (_) {}
      if (j && typeof j.loggedIn === 'boolean') {
        r.loggedIn = j.loggedIn; r.status = j.loggedIn ? 'ready' : 'login_required';
        r.conta = j.loggedIn ? contaDe(j) : '';
      }
      break;
    }
    if (inst && (inst.installationId !== r.installationId || inst.version !== r.version || inst.conta !== r.conta)) cat = null;
    inst = r; instEm = Date.now();
    return r;
  }
  // outra pasta de perfil: só o estado do login, e a resposta só vale se a ferramenta confirmar que leu mesmo essa pasta
  async function sondarPasta({ dir, padrao }) {
    const i = await probe();
    if (!i.exe) return { status: i.status, conta: '' };
    const e = env();
    for (const k of Object.keys(e)) if (/^(ANTHROPIC_|CLAUDE_CODE_OAUTH_TOKEN|CLAUDE_CONFIG_DIR$)/i.test(k)) delete e[k];
    if (!padrao) e.CLAUDE_CONFIG_DIR = dir;
    const a = await proc.consultar(i.exe, ['auth', 'status', '--json'], { env: e, cwd: neutra(), dono: nossos });
    let j = null; try { j = JSON.parse(a.out.slice(a.out.indexOf('{'))); } catch (_) {}
    if (!j || typeof j.loggedIn !== 'boolean') return { status: 'unknown', conta: '' };
    if (typeof j.configDirectory !== 'string' || chaveCaminho(j.configDirectory) !== chaveCaminho(dir)) return { status: 'unknown', conta: '' };
    return { status: j.loggedIn ? 'ready' : 'login_required', conta: j.loggedIn ? contaDe(j) : '' };
  }
  function probe(refresh) {
    if (inst && !refresh && Date.now() - instEm < 45000) return Promise.resolve(inst);
    if (!probando) probando = examinar().finally(() => { probando = null; });
    return probando;
  }
  // leitura que começa agora: a resposta guardada e uma consulta que já estava no meio podem ser de antes da troca de conta
  async function conferirConta() {
    while (probando) await probando.catch(() => {});
    return probe(true);
  }

  // catálogo: só o aperto de mão (initialize), sem mensagem nenhuma, numa pasta vazia e sem as automações da pessoa
  function lerCatalogo(exe, extras, podeUltracode) {
    return new Promise((ok) => {
      if (nossos.fechado) return ok(null);
      let feito = false, p = null, dados = null;
      const fim = (v) => { if (feito) return; feito = true; clearTimeout(t); if (p) { p.fecharEntrada(); const m = setTimeout(() => p.matar(), 3000); m.unref(); p.fim.then(() => clearTimeout(m)); } ok(v); };
      let t = setTimeout(() => { if (p) p.matar(); fim(dados); }, T.handshake);
      p = proc.abrir(exe, ['--print', '--verbose', '--input-format', 'stream-json', '--output-format', 'stream-json', '--permission-prompts', 'host', '--permission-prompt-tool', 'stdio', ...extras], {
        cwd: neutra(), env: env(), dono: nossos, aoErro: () => fim(null),
        aoLer: (o) => {
          if (o.type !== 'control_response' || !o.response) return;
          const r = o.response;
          if (r.request_id === 'ultracode' && dados) return fim({ ...dados, ultracode: r.subtype === 'success' });
          if (r.request_id === 'modelo-herdado' && dados) {
            const modelo = r.response?.applied?.model;
            if (r.subtype === 'success' && typeof modelo === 'string' && ID_MODELO.test(modelo)) dados.modeloHerdado = modelo;
            p.mandar(ajustes('ultracode', { ultracode: true }));
            return;
          }
          if (r.request_id !== 'catalogo') return;
          if (r.subtype !== 'success') return fim(null);
          dados = r.response || {};
          if (!podeUltracode || !Array.isArray(dados.models) || !dados.models.length) return fim(dados);
          clearTimeout(t);
          t = setTimeout(() => fim(dados), 1500);
          p.mandar({ type: 'control_request', request_id: 'modelo-herdado', request: { subtype: 'get_settings' } });
        },
      });
      p.fim.then(() => fim(dados));
      p.mandar({ type: 'control_request', request_id: 'catalogo', request: { subtype: 'initialize', hooks: null } });
    });
  }
  async function montarCatalogo() {
    const i = await probe();
    const modes = MODOS.map((m) => Object.assign({}, m));
    const base = { modes, defaultModeId: 'auto', nativeDefaultWritable: false };
    if (!i.exe) return { ...base, modes: [], models: [], inherited: { label: '', ...vazio }, source: 'none', status: 'unavailable', freeModel: false };
    const podeUltracode = aceitaProvaUltra(i.version);
    const r = (await lerCatalogo(i.exe, ['--safe-mode', '--no-session-persistence'], podeUltracode)) || (await lerCatalogo(i.exe, ['--no-session-persistence'], podeUltracode));
    const L = r && Array.isArray(r.models) ? r.models.filter((m) => m && typeof m.value === 'string' && ID_MODELO.test(m.value)) : [];
    // versão sem catálogo: nomes do help, sem recomendar nada; não guarda, e a próxima consulta tenta de novo
    if (!L.length) return { ...base, models: ['opus', 'fable', 'sonnet', 'haiku'].map((id) => ({ id, label: id, description: '', ...vazio, recommended: false })), inherited: { label: '', ...vazio }, source: 'help', status: 'fallback', freeModel: true };
    const opcao = (m) => {
      if (!m) return vazio;
      const efforts = Array.isArray(m.supportedEffortLevels) && m.supportsEffort !== false ?
        m.supportedEffortLevels.filter((e) => typeof e === 'string' && ID_ESFORCO.test(e)) : [];
      const fast = m.supportsFastMode === true && (!r.fast_mode_disabled_reason || ['sdk_opt_in_required', 'model_not_allowed'].includes(r.fast_mode_disabled_reason));
      return { efforts, defaultEffort: esforcoPadrao(efforts, m.defaultEffort ?? m.defaultEffortLevel),
        speeds: fast ? ['default', 'fast'] : ['default'], ultracode: r.ultracode === true && m.supportsUltracode !== false };
    };
    const padrao = L.find((m) => m.value === 'default');
    // O item "default" é a recomendação do catálogo. O modelo herdado pode ser outro nas configurações atuais.
    const herdado = r.modeloHerdado ? L.find((m) => m.resolvedModel === r.modeloHerdado || m.value === r.modeloHerdado) : padrao;
    const rotuloHerdado = herdado === padrao ? String(padrao?.description || '').split('·')[0] : herdado?.displayName || r.modeloHerdado || '';
    cat = { ...base,
      models: L.filter((m) => m.value !== 'default').map((m) => {
        const o = opcao(m);
        const rec = recomendado({ resolvedModel: String(m.resolvedModel || ''), displayName: String(m.displayName || '') }) && o.efforts.includes('medium');
        return { id: m.value, label: linha(m.displayName || m.value, 80), description: linha(m.description, 160), ...o, recommended: rec };
      }),
      inherited: { label: linha(rotuloHerdado, 40), ...opcao(herdado) },
      source: 'handshake', status: 'ready', freeModel: false,
    };
    catEm = Date.now();
    return cat;
  }
  function catalogo(refresh) {
    if (cat && !refresh && Date.now() - catEm < 15 * 60e3) return Promise.resolve(cat);
    if (!catRodando) catRodando = montarCatalogo().finally(() => { catRodando = null; });
    return catRodando;
  }
  // confere as escolhas contra o catálogo conhecido; nunca troca por outra em silêncio
  function conferir({ modelId, effort, modeId, speed, ultracode }) {
    const ruim = (code, msg) => { throw new ChatError(422, code, msg); };
    if (modeId != null && !MODOS.some((m) => m.id === modeId)) ruim('permission_unsupported', 'Esse modo não existe no Claude Code.');
    if (modelId != null && (typeof modelId !== 'string' || !ID_MODELO.test(modelId))) ruim('model_unavailable', 'Modelo inválido.');
    if (effort != null && !(cat ? ID_ESFORCO.test(effort) : ESFORCOS.includes(effort))) ruim('effort_unavailable', 'Esforço inválido.');
    if (!cat) return;
    const m = modelId != null ? cat.models.find((x) => x.id === modelId) : null;
    if (modelId != null && !m) ruim('model_unavailable', 'O Claude Code deste computador não oferece esse modelo.');
    if (effort != null && !(m || cat.inherited).efforts.includes(effort)) ruim('effort_unavailable', 'Esse modelo não aceita esse esforço.');
    if (speed === 'fast' && !(m || cat.inherited).speeds.includes('fast')) ruim('speed_unavailable', 'Este modelo do Claude Code não oferece velocidade rápida.');
    if (ultracode === true && !(m || cat.inherited).ultracode) ruim('ultracode_unavailable', 'Esta instalação do Claude Code não confirmou Ultracode.');
  }

  // sessões abertas ou em segundo plano que o próprio Claude Code lista (não cobre o histórico inteiro)
  async function listarNativas(cwd) {
    const i = await probe();
    if (!i.exe) throw new ChatError(503, 'cli_missing', 'O Claude Code não está instalado neste computador.', true);
    const r = await consultar(i.exe, ['agents', '--json', '--all', '--cwd', cwd], neutra());
    let L = null; try { L = JSON.parse(r.out.slice(r.out.indexOf('['))); } catch (_) {}
    if (!Array.isArray(L)) return { items: [], complete: false };
    const raiz = chaveCaminho(cwd);
    return { complete: false, items: L.filter((s) => s && ehUuid(s.sessionId) && typeof s.cwd === 'string' && chaveCaminho(s.cwd) === raiz).slice(0, 100)
      .map((s) => ({ id: s.sessionId, name: linha(s.name, 120) || 'Sessão do Claude Code', status: linha(s.status, 40), active: Number.isInteger(s.pid) })) };
  }

  // ---------- um turno ----------
  // ctx: { cwd, nativeSessionId, resume, modelId, effort, modeId, on: { native, mode, delta, final, tool, toolEnd, approval, approvalGone, background } }
  async function open(ctx) {
    const i = await probe();
    if (!i.exe) throw new ChatError(503, i.status === 'broken' ? 'cli_broken' : 'cli_missing', i.status === 'broken' ? 'Achei o Claude Code, mas ele não respondeu. Abra o terminal e rode "claude" para ver o erro.' : 'O Claude Code não está instalado neste computador.', true);
    if (i.status === 'login_required') throw new ChatError(503, ...classificar('not logged in'));
    if (ctx.conta === '' && !i.conta) throw new ChatError(409, 'account_identity_missing', 'O Claude Code não informou quem está conectado. Abra Contas e ferramentas e entre com uma conta identificável.');
    if (ctx.conta !== undefined && i.conta !== ctx.conta) throw new ChatError(409, 'account_changed', 'A conta do Claude Code mudou agora há pouco. Envie de novo para conferir.', true);
    const opcoes = ctx.effort == null || ctx.speed === 'fast' || ctx.ultracode === true ? await catalogo() : cat;
    const opcao = ctx.modelId ? opcoes?.models.find((m) => m.id === ctx.modelId) : opcoes?.inherited;
    if (ctx.speed === 'fast' && !opcao?.speeds.includes('fast')) throw new ChatError(422, 'speed_unavailable', 'Este modelo do Claude Code não oferece velocidade rápida.');
    if (ctx.ultracode === true && !opcao?.ultracode) throw new ChatError(422, 'ultracode_unavailable', 'Esta instalação do Claude Code não confirmou Ultracode.');
    conferir(ctx);
    const effort = ctx.effort ?? (opcao?.efforts.includes('medium') ? 'medium' : null);
    const args = ['--print', '--verbose', '--input-format', 'stream-json', '--output-format', 'stream-json', '--include-partial-messages', '--permission-prompts', 'host', '--permission-prompt-tool', 'stdio',
      (ctx.resume ? '--resume=' : '--session-id=') + ctx.nativeSessionId];
    if (ctx.modelId != null) args.push('--model=' + ctx.modelId);
    if (effort != null) args.push('--effort=' + effort);
    if (ctx.modeId != null) args.push('--permission-mode=' + ctx.modeId);
    const pastasAnexos = (ctx.attachments || []).map((a) => a.dir);
    const adicionais = [...(ctx.extraDirs || []), ...pastasAnexos];
    if (adicionais.length) args.push('--add-dir', ...adicionais);
    const settings = {};
    if (ctx.speed !== undefined) settings.fastMode = ctx.speed === 'fast';
    if (ctx.ultracode !== undefined) settings.ultracode = ctx.ultracode;
    if (pastasAnexos.length) {
      // No Windows as regras usam /c/..., e não C:/... . O código do anexo já é único: o resto do caminho fica fora da regra,
      // porque parênteses e colchetes no nome da pasta do MyLoot desfariam o bloqueio.
      const editar = ['Edit', 'Write', 'MultiEdit', 'NotebookEdit'];
      settings.permissions = { deny: pastasAnexos.flatMap((dir) => {
        const raiz = /^([a-z]):/i.exec(dir), alvo = '//' + (raiz ? raiz[1].toLowerCase() + '/' : '') + '**/' + path.basename(dir) + '/**';
        return editar.map((tool) => tool + '(' + alvo + ')');
      }) };
      settings.sandbox = { filesystem: { denyWrite: pastasAnexos } };
    }
    if (Object.keys(settings).length) args.push('--settings', JSON.stringify(settings));

    const on = ctx.on, pend = new Map(), itens = new Map(), textos = new Map(), tarefas = new Set();
    let estado = 'abrindo', cancelando = false, respondeu = false, erroApi = '', ultimo = null, acabou, quieto = null, relogio = null, apiMsg = '', aoAbrir = null, saiu = false;
    let modoInicializado = false, modoAtual, planoAprovado = false;
    const fim = new Promise((ok) => { acabou = ok; });
    const terminar = (r) => {
      if (estado === 'fim') return;
      clearTimeout(relogio); clearTimeout(quieto);
      for (const a of pend.keys()) on.approvalGone(a);
      pend.clear(); estado = 'fim';
      acabou(r);
    };
    const falhar = (code, message, retryable) => terminar(cancelando ? { status: 'cancelled' } : { status: 'failed', error: { code, message, retryable: !!retryable } });
    const responder = (rid, response) => p.mandar({ type: 'control_response', response: { subtype: 'success', request_id: rid, response } });
    // a ferramenta terminou: fecha a entrada e espera ela sair sozinha; se travar, encerra
    const esperarSaida = () => { clearTimeout(quieto); quieto = setTimeout(async () => { await p.matar(); conclui(); }, T.saida); };
    const encerrar = () => { if (estado === 'fim') return; estado = 'saindo'; p.fecharEntrada(); esperarSaida(); };
    const voltou = () => { if (estado === 'segundo') { clearTimeout(quieto); estado = 'turno'; on.background(false); } };

    // mensagens por bloco de texto: o texto que chega aos poucos é trocado pelo final, sem duplicar
    const blocos = (msg) => { if (!textos.has(msg)) textos.set(msg, []); return textos.get(msg); };
    function fluxo(ev) {
      if (!ev) return;
      if (ev.type === 'message_start') { apiMsg = String((ev.message && ev.message.id) || novoId()); return; }
      if (ev.type !== 'content_block_delta' || !apiMsg || !ev.delta || ev.delta.type !== 'text_delta' || typeof ev.delta.text !== 'string') return;
      const L = blocos(apiMsg);
      let b = L.find((x) => x.idx === ev.index);
      if (!b) { b = { idx: ev.index, id: novoId(), pronto: false }; L.push(b); }
      if (!b.pronto) on.delta(b.id, ev.delta.text);
    }
    function assistente(o) {
      const m = o.message || {};
      if (typeof o.error === 'string') erroApi = o.error;
      for (const b of Array.isArray(m.content) ? m.content : []) {
        if (b.type === 'text' && typeof b.text === 'string' && !o.parent_tool_use_id) {
          const L = blocos(String(m.id || ''));
          let x = L.find((y) => !y.pronto);
          if (!x) { x = { idx: -1, id: novoId() }; L.push(x); }
          x.pronto = true;
          if (b.text.trim()) { respondeu = true; on.final(x.id, b.text); }
        } else if (b.type === 'tool_use' && typeof b.id === 'string' && !itens.has(b.id)) {
          const nome = linha(b.name, 80), it = { id: novoId(), nome: NOMES[nome] || nome, fim: false };
          itens.set(b.id, it);
          on.tool({ itemId: it.id, name: it.nome, summary: resumo(b.input), status: 'running' });
        }
      }
    }
    function usuario(o) {
      for (const b of Array.isArray(o.message && o.message.content) ? o.message.content : []) {
        const it = b && b.type === 'tool_result' && itens.get(b.tool_use_id);
        if (it && !it.fim) { it.fim = true; on.toolEnd({ itemId: it.id, name: it.nome, summary: '', status: b.is_error ? 'error' : 'done' }); }
      }
    }
    function pedido(o) {
      const rq = o.request || {}, rid = o.request_id;
      if (typeof rid !== 'string') return;
      if (rq.subtype !== 'can_use_tool') { p.mandar({ type: 'control_response', response: { subtype: 'error', request_id: rid, error: 'Recurso não disponível no MyLoot.' } }); return; }
      voltou();
      if (cancelando || estado !== 'turno') { responder(rid, { behavior: 'deny', message: 'Turno encerrado.' }); return; }
      const nome = linha(rq.tool_name, 80) || 'ferramenta', input = rq.input && typeof rq.input === 'object' && !Array.isArray(rq.input) ? rq.input : {};
      const pq = nome === 'AskUserQuestion' ? perguntas(input) : null, titulo = proprio(NOMES, nome) || nome;
      // o texto inteiro do pedido, com todos os campos; nome de ferramenta cortado ou alterado também conta como "não dá para revisar"
      const cheio = pq ? '' : detalhe(input), cabe = cheio.length <= MOSTRA && rq.tool_name === nome && !(nome === 'AskUserQuestion' && !pq);
      const plano = nome === 'ExitPlanMode' && typeof input.plan === 'string';
      const a = { id: novoId(), rid, input, perguntas: pq, revisavel: cabe, plano };
      const it = itens.get(rq.tool_use_id);
      const description = cabe ? cheio : cheio.slice(0, PREVIA) + (cheio.length > PREVIA ? '\n… (o pedido tem ' + cheio.length + ' caracteres e não cabe inteiro na tela)' : '');
      pend.set(a.id, a);
      on.approval(Object.assign({ approvalId: a.id, kind: pq ? 'question' : plano ? 'plan' : 'tool', title: titulo, tool: nome, description, reviewable: cabe, chars: description.length,
        options: (pq || !cabe ? [] : [{ id: 'allow', label: plano ? 'Aprovar o plano' : 'Permitir uma vez' }]).concat({ id: 'deny', label: pq ? 'Não responder' : 'Negar' }) },
        it ? { itemId: it.id } : {}, pq ? { questions: pq } : {}));
    }
    function resultado(o) {
      ultimo = o;
      if (typeof o.result === 'string' && o.result.trim() && !o.is_error && !respondeu) { respondeu = true; on.final(novoId(), o.result); }
      if (tarefas.size && !cancelando) { estado = 'segundo'; on.background(true); return; } // a entrada fica aberta: a tarefa pode pedir permissão
      encerrar();
    }
    function conclui() {
      if (estado === 'fim') return;
      if (cancelando) { terminar({ status: 'cancelled' }); return; }
      if (!ultimo) {
        const err = p.stderr(), [c, m, r] = classificar(err + ' ' + erroApi, 'process_exit');
        falhar(c, c === 'process_exit' ? 'O Claude Code fechou antes de terminar a resposta.' + (err.trim() ? ' ' + limpar(err, 200) : '') : m, r);
      } else if (ultimo.is_error || (ultimo.subtype && ultimo.subtype !== 'success')) {
        falhar(...classificar([erroApi, typeof ultimo.result === 'string' ? ultimo.result : '', Array.isArray(ultimo.errors) ? ultimo.errors.join(' ') : ''].filter(Boolean).join(' ') || ultimo.subtype));
      } else terminar({ status: 'completed' });
    }
    function sistema(o) {
      if (o.subtype === 'init') {
        if (o.session_id !== ctx.nativeSessionId) { falhar('native_link', 'O Claude Code abriu uma conversa diferente da esperada. Parei por segurança; comece uma conversa nova.', false); p.matar(); return; }
        const actual = o.permissionMode === 'default' ? 'manual' : o.permissionMode;
        const transicaoAprovada = modoAtual === 'plan' && actual === 'manual' && planoAprovado;
        const incompativel = modoInicializado ? actual !== modoAtual && !transicaoAprovada : ctx.modeId && actual !== ctx.modeId;
        if (incompativel) {
          falhar('permission_unsupported', 'O Claude Code abriu com permissões diferentes das escolhidas. A resposta foi interrompida.', false);
          p.matar();
          return;
        }
        if (!modoInicializado) on.native();
        modoInicializado = true;
        modoAtual = actual;
        if (transicaoAprovada) planoAprovado = false;
        if (typeof o.permissionMode === 'string') on.mode(linha(o.permissionMode, 30), MODOS.find((m) => m.id === actual)?.id);
        voltou();
      } else if (o.subtype === 'task_started' && typeof o.task_id === 'string') tarefas.add(o.task_id);
      else if (o.subtype === 'task_notification' && typeof o.task_id === 'string') {
        tarefas.delete(o.task_id);
        if (estado === 'segundo' && !tarefas.size) { clearTimeout(quieto); quieto = setTimeout(() => { if (estado === 'segundo') encerrar(); }, 4000); } // pode vir mais um pedaço de resposta
      }
    }
    function ler(o) {
      if (estado === 'fim') return;
      if (estado === 'saindo' && (o.type === 'stream_event' || o.type === 'assistant')) esperarSaida();
      if (o.type === 'control_response') {
        const r = o.response || {};
        if (estado !== 'abrindo') return;
        if (r.request_id === 'ultracode') {
          clearTimeout(relogio);
          if (r.subtype === 'success') aoAbrir?.();
          else { falhar('ultracode_unavailable', 'O Claude Code não confirmou Ultracode para esta sessão.', false); p.matar(); }
          return;
        }
        if (r.request_id !== 'init') return;
        if (r.subtype !== 'success') { falhar(...classificar(String(r.error || ''), 'handshake_failed')); p.matar(); return; }
        if (r.response && typeof r.response.current_permission_mode === 'string') on.mode(linha(r.response.current_permission_mode, 30));
        if (ctx.speed === 'fast' && (r.response?.fast_mode_disabled_reason || r.response?.fast_mode_state === 'off')) {
          falhar('speed_unavailable', 'O Claude Code não confirmou velocidade rápida para esta sessão.', false); p.matar(); return;
        }
        if (ctx.ultracode === true) { p.mandar(ajustes('ultracode', { ultracode: true })); return; }
        clearTimeout(relogio);
        if (aoAbrir) aoAbrir();
      } else if (o.type === 'system') sistema(o);
      else if (o.type === 'stream_event') { if (!o.parent_tool_use_id) { voltou(); fluxo(o.event); } } // texto de ajudante interno não vira fala da conversa
      else if (o.type === 'assistant') { if (!o.parent_tool_use_id) voltou(); assistente(o); }
      else if (o.type === 'user') usuario(o);
      else if (o.type === 'control_request') pedido(o);
      else if (o.type === 'control_cancel_request') { for (const [id, a] of pend) if (a.rid === o.request_id) { pend.delete(id); on.approvalGone(id); } }
      else if (o.type === 'result') resultado(o);
    }

    const p = proc.abrir(i.exe, args, { cwd: ctx.cwd, env: env(), dono: nossos, aoLer: ler, aoErro: (e) => { falhar(e.status ? e.code : 'provider_error', e.status ? e.message : 'Erro ao falar com o Claude Code.', true); p.matar(); } });
    p.fim.then((r) => { saiu = true; if (r.erro) falhar('cli_missing', 'Não consegui abrir o Claude Code.', true); else conclui(); });

    return {
      fim, pid: p.pid, saida: p.livre,
      // a mensagem só sai depois do aperto de mão dar certo
      prompt(texto) {
        const guardado = p.rastrearDescendentes();
        if (bytes(texto) > 128 * 1024) { falhar('too_large', 'A mensagem é grande demais.', false); p.matar(); return; }
        aoAbrir = async () => {
          await guardado;
          if (estado === 'fim') return;
          if (cancelando) { encerrar(); return; }
          estado = 'turno';
          p.mandar({ type: 'user', message: { role: 'user', content: [{ type: 'text', text: texto }] }, parent_tool_use_id: null, session_id: '' });
        };
        relogio = setTimeout(() => { falhar('provider_timeout', 'O Claude Code demorou demais para abrir. Tente de novo.', true); p.matar(); }, T.abertura);
        p.mandar({ type: 'control_request', request_id: 'init', request: { subtype: 'initialize', hooks: null } });
      },
      // a decisão usa sempre o pedido original guardado aqui, nunca dados vindos da tela
      decide(id, d) {
        const a = pend.get(id);
        if (!a) return null;
        let r, decisao;
        if (d.decisionId !== 'deny' && !a.revisavel) throw new ChatError(422, 'not_reviewable', 'Esse pedido não cabe inteiro na tela, então não dá para permitir por aqui. Negue e peça para a IA dividir em partes menores.');
        if (d.answers) {
          if (!a.perguntas) throw new ChatError(400, 'invalid_body', 'Esse pedido não aceita respostas.');
          const answers = {};
          for (const q of a.perguntas) {
            const v = Object.prototype.hasOwnProperty.call(d.answers, q.question) ? d.answers[q.question] : null;
            if (typeof v !== 'string' || !v.trim() || v.length > 4000) throw new ChatError(400, 'invalid_body', 'Responda todas as perguntas.');
            answers[q.question] = v;
          }
          r = { behavior: 'allow', updatedInput: Object.assign({}, a.input, { answers }) }; decisao = 'answered';
        } else if (d.decisionId === 'deny') { r = { behavior: 'deny', message: 'Negado pelo usuário.' }; decisao = 'deny'; }
        else if (d.decisionId === 'allow' && !a.perguntas) { r = { behavior: 'allow', updatedInput: a.input }; decisao = 'allow'; }
        else throw new ChatError(400, 'invalid_body', 'Essa opção não existe neste pedido.');
        pend.delete(id);
        if (!responder(a.rid, r)) return 'expired';
        if (a.plano && decisao === 'allow' && modoAtual === 'plan') planoAprovado = true;
        return decisao;
      },
      // primeiro pelo protocolo; se não parar no prazo, encerra a árvore do processo que nós abrimos
      async cancel() {
        if (estado === 'fim') return;
        if (estado === 'segundo') { // a resposta já chegou; só a tarefa de fundo continuava
          p.fecharEntrada();
          const ok = await p.matar();
          if (ok) conclui(); else terminar({ status: 'interrupted', reason: 'Não consegui confirmar que a tarefa de fundo parou.' });
          return;
        }
        if (cancelando) return;
        cancelando = true;
        for (const a of pend.values()) { on.approvalGone(a.id); if (estado !== 'turno') responder(a.rid, { behavior: 'deny', message: 'Turno cancelado.' }); }
        pend.clear();
        if (estado === 'turno') p.mandar({ type: 'control_request', request_id: 'interrupt-' + novoId(), request: { subtype: 'interrupt' } });
        else p.fecharEntrada();
        if (!saiu) await Promise.race([p.fim, new Promise((ok) => setTimeout(ok, T.graca))]);
        if (await p.matar()) conclui();
        else terminar({ status: 'interrupted', reason: 'Não consegui confirmar que o Claude Code parou. Confira os arquivos da pasta.' });
      },
      async close() { await p.matar(); },
      matarJa: () => p.matarJa(),
    };
  }

  return { id: 'claude', label: 'Claude Code', capabilities: { nativeHistory: 'active', approvals: true, questions: true, models: true, modes: true, accounts: 'single', nativeDefault: 'manual' }, modes: MODOS, probe, conferirConta, sondarPasta, catalogo, conferir, listarNativas, open, fechar: (prazo) => nossos.fechar(prazo), matarJa: () => nossos.matarJa() };
};
module.exports.classificar = classificar;
