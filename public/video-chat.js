// Adapta o painel de vídeo às rotas públicas do chat. Mantém uma conversa por edição.
(function () {
  M.videoChat = function () {
    let token, renovando;
    async function api(rota, dados, repetir = true) {
      const enviado = token;
      const r = await fetch('/api/chat' + rota, {
        method: dados ? 'POST' : 'GET', cache: 'no-store', credentials: 'same-origin',
        headers: { 'X-MyLoot-Chat': '1', ...(enviado && rota !== '/bootstrap' ? { 'X-MyLoot-Chat-Token': enviado } : {}), ...(dados ? { 'Content-Type': 'application/json', 'X-MyLoot': '1' } : {}) },
        body: dados ? JSON.stringify(dados) : undefined,
      });
      const d = await r.json().catch(() => ({}));
      if (r.status === 401 && repetir && rota !== '/bootstrap') {
        if (token === enviado || renovando) await bootstrap();
        return api(rota, dados, false);
      }
      if (!r.ok) {
        const erro = d.erro;
        throw Object.assign(new Error(erro?.message || (typeof erro === 'string' && erro) || 'O chat não pôde concluir esta ação.'), {
          status: r.status, code: erro?.code, participantId: erro?.participantId,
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
    async function conectar() {
      if (!token) await bootstrap();
      return (await api('/providers')).providers.flatMap((p) => (p.profiles || [])
        .filter((pf) => ['ready', 'unknown'].includes(pf.status))
        .map((pf) => ({ id: pf.id, label: (p.label || p.id) + ' · ' + pf.label, provider: p.id })));
    }
    return {
      conectar,
      opcoes: (p) => api('/providers/' + encodeURIComponent(p.provider) + '/profiles/' + encodeURIComponent(p.id) + '/options'),
      async criar(j, opcoes) {
        const projeto = await api('/projects', { cwd: j.pastaTrabalho });
        return api('/sessions', { projectId: projeto.id, title: 'Vídeo · ' + j.titulo.slice(0, 110), participants: [opcoes] });
      },
      dados: (id) => api('/sessions/' + id),
      historico: (id, apos) => api('/sessions/' + id + '/history?limit=100&after=' + apos),
      mensagem: (id, texto, mid) => api('/sessions/' + id + '/messages', { text: texto, clientMessageId: mid }),
      confiar: (id, p) => api('/sessions/' + id + '/trust', { participantId: p.id, cwd: p.cwd }),
      cancelar: (id) => api('/sessions/' + id + '/cancel', {}),
    };
  };
})();
