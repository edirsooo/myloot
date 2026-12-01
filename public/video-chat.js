// Adapta o painel de vídeo às rotas públicas do chat. Mantém uma conversa por edição.
(function () {
  M.videoChat = function () {
    let token, renovando;
    async function api(rota, dados, metodo = dados ? 'POST' : 'GET', repetir = true) {
      const enviado = token;
      const r = await fetch('/api/chat' + rota, {
        method: metodo, cache: 'no-store', credentials: 'same-origin',
        headers: { 'X-MyLoot-Chat': '1', ...(enviado && rota !== '/bootstrap' ? { 'X-MyLoot-Chat-Token': enviado } : {}), ...(dados ? { 'Content-Type': 'application/json', 'X-MyLoot': '1' } : {}) },
        body: dados ? JSON.stringify(dados) : undefined,
      });
      const d = await r.json().catch(() => ({}));
      if (r.status === 401 && repetir && rota !== '/bootstrap') {
        if (token === enviado || renovando) await bootstrap();
        return api(rota, dados, metodo, false);
      }
      if (!r.ok) {
        const erro = d.erro;
        throw Object.assign(new Error(erro?.message || (typeof erro === 'string' && erro) || 'O chat não pôde concluir esta ação.'), {
          status: r.status, code: erro?.code, participantId: erro?.participantId, folders: erro?.folders,
        });
      }
      return d;
    }
    async function bootstrap() {
      renovando ||= api('/bootstrap').then(({ token: novo }) => {
        if (!novo) throw new Error('O motor do Chat ainda não está disponível nesta instalação.');
        token = novo;
      }).finally(() => { renovando = null; });
      return renovando;
    }
    async function conectar(todas = false, procurar = false) {
      if (!token) await bootstrap();
      return (await api('/providers' + (procurar ? '?refresh=1' : ''))).providers.flatMap((p) => (p.profiles || [])
        .filter((pf) => todas || ['ready', 'unknown'].includes(pf.status))
        .map((pf) => ({ ...pf, label: (p.label || p.id) + ' · ' + pf.label, providerLabel: p.label || p.id, provider: p.id })));
    }
    function preferencias(j, e) {
      const { profileId, modelId, effort, modeId, confirmedWide, speed, ultracode } = e;
      return { profileId, modelId, effort, modeId, confirmedWide,
        ...(speed ? { speed } : {}), ...(ultracode ? { ultracode: true } : {}),
        ...(j.pastasExtras?.length ? { extraDirs: j.pastasExtras } : {}) };
    }
    return {
      conectar,
      pastas: (p, cursor) => api('/folders?path=' + encodeURIComponent(p) + (cursor ? '&cursor=' + encodeURIComponent(cursor) : '')),
      opcoes: (p) => api('/providers/' + encodeURIComponent(p.provider) + '/profiles/' + encodeURIComponent(p.id) + '/options'),
      async criar(j, opcoes) {
        const projeto = await api('/projects', { cwd: j.pastaTrabalho });
        return api('/sessions', { projectId: projeto.id, title: 'Vídeo · ' + j.titulo.slice(0, 110), participants: [preferencias(j, opcoes)] });
      },
      async escolher(j, s, escolha) {
        const ativos = s.participants.filter((p) => !p.inactive);
        if (!escolha?.profileId) return ativos.at(-1);
        const existente = ativos.find((p) => p.profileId === escolha.profileId);
        const { confirmedWide, ...preferidas } = preferencias(j, escolha);
        if (!existente) {
          const d = await api('/sessions/' + s.id, { revision: s.revision, participants: [{ ...preferidas, confirmedWide }] }, 'PATCH');
          return d.participants.find((p) => !p.inactive && p.profileId === escolha.profileId);
        }
        const alteracoes = { id: existente.id };
        for (const k of ['modelId', 'effort', 'modeId']) {
          if (preferidas[k] !== undefined && (preferidas[k] || null) !== (existente[k] || null)) alteracoes[k] = preferidas[k] || null;
        }
        if (existente.needsModeConfirmation && confirmedWide) alteracoes.modeId = preferidas.modeId;
        if ((escolha.speed || null) !== (existente.speed || null)) alteracoes.speed = escolha.speed || null;
        if (!!escolha.ultracode !== !!existente.ultracode) alteracoes.ultracode = !!escolha.ultracode;
        if (j.pastasExtras && JSON.stringify(j.pastasExtras) !== JSON.stringify(existente.extraDirs || [])) alteracoes.extraDirs = j.pastasExtras;
        if (Object.keys(alteracoes).length === 1) return existente;
        const d = await api('/sessions/' + s.id, { revision: s.revision, confirmedWide, participants: [alteracoes] }, 'PATCH');
        return d.participants.find((p) => p.id === existente.id);
      },
      async enviarAnexo(file, progresso, sinal) {
        if (!token) await bootstrap();
        for (let tentativa = 0; tentativa < 2; tentativa++) {
          const enviado = token;
          try {
            return await new Promise((resolve, reject) => {
              const xhr = new XMLHttpRequest();
              xhr.open('POST', '/api/chat/attachments?name=' + encodeURIComponent(file.name));
              xhr.setRequestHeader('X-MyLoot-Chat', '1');
              xhr.setRequestHeader('X-MyLoot-Chat-Token', enviado);
              xhr.setRequestHeader('X-MyLoot', '1');
              xhr.setRequestHeader('Content-Type', file.type || 'application/octet-stream');
              xhr.responseType = 'json';
              xhr.upload.onprogress = (ev) => { if (ev.lengthComputable) progresso?.(ev.loaded / ev.total); };
              xhr.onload = () => xhr.status === 201 ? resolve(xhr.response) :
                reject(Object.assign(new Error(xhr.response?.erro?.message || 'Não consegui anexar este arquivo.'), { status: xhr.status }));
              xhr.onerror = xhr.onabort = () => reject(new Error('Não consegui anexar este arquivo.'));
              if (sinal?.aborted) { reject(new Error('Anexo cancelado.')); return; }
              sinal?.addEventListener('abort', () => xhr.abort(), { once: true });
              xhr.send(file);
            });
          } catch (e) {
            if (e.status !== 401 || tentativa) throw e;
            if (token === enviado || renovando) await bootstrap();
          }
        }
      },
      async miniatura(a) {
        if (!token) await bootstrap();
        const r = await fetch('/api/chat/attachments/' + encodeURIComponent(a.id), { cache: 'no-store', credentials: 'same-origin', headers: { 'X-MyLoot-Chat': '1', 'X-MyLoot-Chat-Token': token } });
        return r.ok ? URL.createObjectURL(await r.blob()) : null;
      },
      enfileirar: (i, j) => api('/sessions/' + i.sid + '/video-espera', { jobId: j.id, rev: j.revisao, pedidoId: i.pedidoId,
        direcao: i.direcao, anexos: i.anexos || [], participantId: i.participante }),
      dados: (id) => api('/sessions/' + id),
      historico: (id, apos) => api('/sessions/' + id + '/history?limit=100&after=' + apos),
      mensagem: (id, texto, mid, participante, anexos) => api('/sessions/' + id + '/messages', { text: texto, clientMessageId: mid,
        ...(participante ? { participantIds: [participante] } : {}), ...(anexos?.length ? { attachments: anexos } : {}) }),
      confiar: (id, p) => api('/sessions/' + id + '/trust', { participantId: p.id, cwd: p.cwd,
        ...(p.extraDirs?.length ? { extraDirs: p.extraDirs } : {}) }),
      cancelar: (id) => api('/sessions/' + id + '/cancel', {}),
    };
  };
})();
