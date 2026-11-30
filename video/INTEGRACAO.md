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

O botão **Abrir conversa** leva à conversa da edição para responder perguntas e revisar permissões pelo fluxo normal do Chat. O painel monta `M.compositor` com anexos e ditado, sem menções ou voz ao vivo. Se a caixa compartilhada estiver ausente, o formulário simples continua disponível. Cada envio mira um participante, com as opções da caixa. A confirmação de confiança mostra as pastas pendentes e envia a pasta do vídeo e as pastas adicionais conforme a API do Chat.

Edições da 3.2 indicam `pastaVideo` ao criar o trabalho, com `pastaEstudio` opcional e `arquivosSelecionados` como caminhos escolhidos. A pasta do vídeo continua registrada em `pastaMateriais` e `pastaTrabalho` para leitura na 3.1. O estúdio e as pastas dos arquivos avulsos escolhidos entram como `extraDirs` no Chat, até oito ao todo. Abrir um trabalho legado não altera o arquivo salvo.

- `POST /api/video/pasta/arquivos` lista metadados e limites. Com `recursivo: false`, lista apenas arquivos diretamente na pasta. Com `fora`, pula a subpasta informada (a do estúdio). Pasta grande não é recusada: a lista traz até 1.000 arquivos, com as mídias primeiro, e `cortes` diz o que ficou de fora. Pastas de sistema, `.git` e `node_modules` são ignoradas e o MP4 que o MyLoot entregou vem desmarcado.
- `GET /api/video/jobs/:id` informa `pastaExiste`. `estado.semVideo` traz como a conversa terminou quando nenhum render começou: nesse caso a próxima mensagem continua na mesma revisão.
- Lista escolhida com mais de 24 KB vai em `arquivos.json`, na pasta da edição, e a mensagem só cita o caminho.
- `POST /api/video/arquivos/validar` resolve os arquivos avulsos. O inventário não lê o conteúdo nem serve arquivos do disco.
- `POST /api/video/arquivos/escolher` oferece seleção múltipla. Usa o mesmo bloqueio de `POST /api/video/pasta/escolher` e o mesmo cancelamento em `POST /api/video/pasta/cancelar-seletor`, pelo ID da solicitação. A janela pode ficar aberta por até dez minutos.
- `M.escolherPasta` e `M.escolherArquivos` usam `GET /api/chat/folders` para navegar no app quando o seletor nativo está indisponível.
- `POST /api/video/jobs/:id/entregar` copia o MP4 concluído para a pasta do vídeo sem sobrescrever. A versão da prévia permanece disponível na pasta da revisão.

Ao começar ou aplicar uma correção, o painel chama `/api/video/jobs/:id/iniciar` para obter a revisão, o identificador da mensagem e o prompt. O prompt contém a direção, a referência da correção, a skill e os caminhos locais de `contexto.json`, `originais/manifesto.json` e `saida.mp4`. O painel envia esse prompt em `POST /api/chat/sessions/:id/messages`, registra o turno e lê as respostas na mesma conversa. Cancelar sinaliza o runner pelo arquivo `cancelar.json` e cancela o turno pela API do Chat, quando vinculado.

Na tela, a lista fica à esquerda, a conversa e a caixa no centro e o vídeo à direita, quando há o que mostrar. Em largura menor, a lista e o vídeo viram gavetas (`data-l` e `data-gaveta` no painel). O cartão depois da conversa (`data-v="passo"`) diz a situação e o próximo passo. Mensagem enviada depois de a revisão terminar vira um pedido de escopo geral e abre a revisão seguinte; enquanto a IA ainda conclui a resposta anterior, o envio espera. Texto, anexos, pasta, ajustes e marcações ficam em `localStorage` (`ml-video-rascunho`), separados por edição. A confirmação de confiança é o diálogo nativo do navegador.

Só uma edição é feita por vez. Quem espera recebe `fila` e `donos` (as edições que estão na frente). A tela confere no Chat se a resposta de cada uma ainda está em andamento e, se ela já acabou sem ser anotada (tela fechada no meio), registra o fim e libera a vez.

Ao reservar a revisão seguinte, o servidor marca como aplicado o pedido da revisão que já entregou o MP4, caso a IA não o tenha marcado.

## Contrato do render

Cada revisão grava em `revisoes/rev-NNN`. O runner usa `--dir <caminho-da-revisão> --rev <número>` ou as variáveis `MYLOOT_VIDEO_REV_DIR` e `MYLOOT_VIDEO_REV`. O contexto do turno fornece os argumentos absolutos, sem depender de alteração no ambiente da CLI.

- `state --progresso 0.3 --t 9` atualiza o estado.
- `frame --arquivo <quadro.jpg> --t 9` publica a imagem e, depois, seus metadados com SHA-256. O observador usa `fs.watch` e polling, limita a frequência e só oferece os bytes correspondentes aos metadados. O navegador também decodifica o quadro antes de exibi-lo.
- `done` anuncia `saida.mp4` na pasta da revisão. O servidor reutiliza o streaming de arquivos com Range do MyLoot. O wrapper `ffmpeg` recebe os argumentos do motor depois de `--`, mede progresso e fecha a saída antes de anunciá-la. Passe `--previa <imagem>` se o motor produzir um quadro intermediário atualizado. Sem esse arquivo, o wrapper tenta publicar o primeiro quadro quando terminar.
- `pedidos` lista as correções pendentes. `feito <id> "<nota>"` marca a correção após concluir a revisão que a aplicou. O pedido conserva a revisão e o instante originais.
- `test --segundos 8 --mp4 <arquivo-sintético>` publica quadros PNG sintéticos, aceita cancelamento cooperativo e entrega o MP4 de teste.

As skills vêm das pastas locais do usuário, do projeto e do estúdio. Quem mantém outros diretórios de skills pode informar seus caminhos absolutos em `settings.videoSkillDirs`.

## Teste isolado

Execute da pasta temporária. Os argumentos são o caminho absoluto do teste neste checkout, o ajudante do projeto e, opcionalmente, o navegador para os testes visuais:

```powershell
node "<checkout>\_ferramentas\teste-video.js" "<repo>\_ferramentas\teste_leve.js" "C:\Program Files\Google\Chrome\Application\chrome.exe"
```

O teste ocupa as portas 6541 e 6542, cria dados de exemplo abaixo de `%TEMP%` e simula API de origem, downloads, seletor nativo e Chat. Os prints saem na pasta da rodada. `MYLOOT_TEST_CHROME_LOCAL=1` permite executar o Chrome em modo de teste quando a sessão do terminal impede a inicialização do processo gráfico. `MYLOOT_TEST_VIDEO_CAIXA=1` carrega a caixa compartilhada na cópia de teste mesmo que seu script ainda esteja ausente do HTML no checkout.
