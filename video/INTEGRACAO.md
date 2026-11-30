# IA → Edição de vídeo

O painel usa Node e as APIs do MyLoot. As edições ficam em `MYLOOT_DATA/video-jobs`, com pasta de trabalho, originais, contexto, pedidos e uma pasta por revisão. O runner e a prévia funcionam também numa instalação sem o estúdio.

## Encaixe no checkout do Hub

1. Leve `video/`, `public/video.js`, `public/video-chat.js`, `public/video.css` e `_ferramentas/video-runner.js`. Preserve o registro de `/api/video/` em `server.js` e a extração de anexos em `integracoes.js`.
2. Em `public/index.html`, carregue `video.css` e os scripts `video-chat.js` e `video.js` antes de `main.js`. A entrada provisória em `public/main.js` só aparece se `M.pages.ia` ainda estiver ausente.
3. Em `pinta()` de `public/chat.js`, imediatamente depois de `pintaAbas()` e antes do bloco existente que mostra o aviso da subaba, monte o painel:

```js
if (S.aba === 'video' && M.videoPanel) {
  M.videoPanel(corpo, {
    abrirConversa(id) {
      S.aba = 'chat';
      gravar(LS.aba, 'chat');
      pinta();
      abrir(id);
    },
  });
  return;
}
```

O botão **Abrir conversa** leva à conversa da edição para responder perguntas e revisar permissões pelo fluxo normal do Chat. O painel de vídeo usa a API `/api/chat` existente para descobrir perfis e modelos, criar o projeto na pasta de trabalho, vincular uma conversa por edição, enviar turnos com identificador idempotente e acompanhar seu histórico. Quando a API pede confirmação de confiança, ela vale para a pasta mostrada no diálogo.

Ao começar ou aplicar uma correção, o painel chama `/api/video/jobs/:id/iniciar` para obter a revisão, o identificador da mensagem e o prompt. O prompt contém a direção, a referência da correção, a skill e os caminhos locais de `contexto.json`, `originais/manifesto.json` e `saida.mp4`. O painel envia esse prompt em `POST /api/chat/sessions/:id/messages`, registra o turno e lê as respostas na mesma conversa. Cancelar sinaliza o runner pelo arquivo `cancelar.json` e cancela o turno pela API do Chat, quando vinculado.

## Contrato do render

Cada revisão grava em `revisoes/rev-NNN`. O runner usa `--dir <caminho-da-revisão> --rev <número>` ou as variáveis `MYLOOT_VIDEO_REV_DIR` e `MYLOOT_VIDEO_REV`. O contexto do turno fornece os argumentos absolutos, sem depender de alteração no ambiente da CLI.

- `state --progresso 0.3 --t 9` atualiza o estado.
- `frame --arquivo <quadro.jpg> --t 9` publica a imagem e, depois, seus metadados com SHA-256. O observador usa `fs.watch` e polling, limita a frequência e só oferece os bytes correspondentes aos metadados. O navegador também decodifica o quadro antes de exibi-lo.
- `done` anuncia `saida.mp4` na pasta da revisão. O servidor reutiliza o streaming de arquivos com Range do MyLoot. O wrapper `ffmpeg` recebe os argumentos do motor depois de `--`, mede progresso e fecha a saída antes de anunciá-la. Passe `--previa <imagem>` se o motor produzir um quadro intermediário atualizado. Sem esse arquivo, o wrapper tenta publicar o primeiro quadro quando terminar.
- `pedidos` lista as correções pendentes. `feito <id> "<nota>"` marca a correção após concluir a revisão que a aplicou. O pedido conserva a revisão e o instante originais.
- `test --segundos 8 --mp4 <arquivo-sintético>` publica quadros PNG sintéticos, aceita cancelamento cooperativo e entrega o MP4 de teste.

As skills vêm das pastas do usuário e da pasta de materiais. Quem mantém outras pastas pode informar seus caminhos absolutos em `settings.videoSkillDirs`. A pasta de materiais também pode ser informada diretamente no painel.

## Teste isolado

Execute da pasta temporária. Os argumentos são o caminho absoluto do teste neste checkout, o ajudante do projeto e, opcionalmente, o navegador para os testes visuais:

```powershell
node "<checkout>\_ferramentas\teste-video.js" "<repo>\_ferramentas\teste_leve.js" "C:\Program Files\Google\Chrome\Application\chrome.exe"
```

O teste ocupa as portas 6541 e 6542, cria dados de exemplo abaixo de `%TEMP%` e simula API de origem, downloads e Chat. Os prints saem na pasta da rodada. `MYLOOT_TEST_CHROME_LOCAL=1` permite executar o Chrome em modo de teste quando a sessão do terminal impede a inicialização do processo gráfico. Use esse modo com o servidor de dados simulados.
