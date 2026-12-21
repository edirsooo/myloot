# MyLoot

**Seu inventário pessoal.** Guarde PDFs, prompts, links e notas. Organize tarefas, clientes e finanças no mesmo app, com seus dados no próprio computador.

[**Baixar o MyLoot (ZIP)**](https://github.com/edirsooo/myloot/archive/refs/heads/estavel.zip) · [Site do MyLoot](https://myloot.prestesdesign.com.br/) · [Instalação](#como-instalar) · [Migração da 2.x](#já-usa-a-2x-como-passar-para-a-30)

![Tela inicial do MyLoot no estilo Moderno, com mapa de conexões e tarefas](docs/site/telas/moderno-escuro.webp)

Grátis, de código aberto e sem conta no MyLoot. Para Windows, macOS e Linux.

## O que dá para fazer

- **Guardar e encontrar.** Biblioteca com pastas, etiquetas, prévias de anexos e mapa de conexões. Use **Ctrl+K** para buscar.
- **Organizar o dia.** Tarefas recorrentes, calendário, hábitos, metas e timer de foco.
- **Cuidar do trabalho.** CRM com fichas, funil de clientes e oportunidades. Financeiro com entradas, saídas, contas recorrentes e importação de CSV.
- **Conversar com IA e editar vídeos.** Use Claude Code, Codex ou Antigravity (Gemini) instalados no computador, com sua própria assinatura. Escreva, dite ou converse por voz, anexe arquivos e use **@** para pedir coisas diferentes a cada IA. Nos vídeos, escolha a pasta, marque os arquivos e peça a edição na conversa.
- **Acompanhar pelo celular.** O recurso vem desligado. Para usar, pareie pelo QR Code via Tailscale e mantenha o computador ligado. Os pedidos que exigem confirmação ficam no PC. [Guia de acesso pelo celular](docs/acesso-celular.md).
- **Conectar e personalizar.** Trabalhe com quadros do Trello e bases do Notion. Escolha o visual Voxel ou Moderno, com modo claro, escuro ou automático. Mascotes, XP e música são opcionais.

## Novidades da 3.5

- **Início no Moderno.** Veja o resumo do dia e registre uma tarefa, nota, prompt ou link. O guia fica no fim do painel padrão. Se você já organizou os quadros, sua disposição continua salva.
- **Biblioteca e tarefas.** Os filtros se adaptam à largura da janela. As prévias dos PDFs são geradas quando necessárias.
- **Financeiro.** Acompanhe cartões e faturas, registre baixas parciais e retome lançamentos em rascunho.

Escolha **Configurações → Aparência → Estilo → Moderno** para experimentar. O Voxel continua disponível.

**3.5.1 · Chat sem espera e busca com várias palavras.** No Windows, a resposta das IAs termina assim que o texto fica pronto e a próxima mensagem sai sem espera. O que elas deixarem rodando escondido fecha junto; documentos e sites que abriram continuam na tela. O Ctrl+K acha com várias palavras de lugares diferentes: título, etiqueta, pasta, nome do anexo e texto. Para filtrar, comece com `item:`, `tarefa:`, `cliente:` ou `comando:`.

## Novidades da 3.4

- **36 mascotes novos.** Claude, GPT, Gemini, Pinguim, Coruja e Slime ganham quatro opções cada. Gato, Cachorro e Coelho chegam com quatro cada. Os 12 de antes continuam, e a sua escolha também. Em **Configurações → Diversão**.
- **Mascote no Chat e na Edição de vídeo.** Ele anda por cima da caixa de escrever, sobe nas mensagens e nos cartões e evita parar na frente do que você está lendo.

![Escolha do mascote nas configurações](docs/site/telas/mascote.webp)

**3.4.1 · Menu que rola e Moderno caprichado.** O menu lateral rola em qualquer tela, então Configurações aparece mesmo em notebook ou com zoom. O botão Menu da janela estreita abre de primeira e o Esc fecha. O visual Moderno ganhou o anel da meta do dia com luz na cor do tema, números grandes e ícones de linha. O Voxel não mudou.

**3.4.0 · Voz que não trava a tela.** O mascote vira um controle pequeno: você navega, minimiza ou deixa ele por cima das outras janelas enquanto conversa, e ele fala enquanto a resposta chega. Para entender a voz, escolha o modo local (padrão e privado), o do navegador ou a sua chave da OpenAI (opcional e cobrada por ela). O Notion e o Trello se conectam por etapas, Dados e backup ficou em duas colunas e o app gasta menos processamento.

**3.3.1 · Edição de vídeo revisada.** Tira de quadros para escolher o instante exato de uma mudança, pedido da fila guardado mesmo com a tela fechada, vídeo pronto copiado para a sua pasta sem sobrescrever nada e janela de confiança na pasta dentro do app.

## Novidades da 3.2

- **Chat com uma caixa só.** IA, modelo, esforço, velocidade e permissão num botão. Anexos, microfone e voz ao vivo ao lado.
- **Várias IAs na mesma mensagem.** Use **@** para dizer o que cada uma faz.
- **Edição de vídeo em três passos.** Pasta pelo explorador, lista dos arquivos para marcar e pedido na conversa. A pasta do estúdio (logos, trilhas, skills) fica separada. As skills são lidas do seu computador e não vão no pacote.
- **Contraste corrigido.** Muda de verdade, sem trocar as cores do tema.

![Conversa com mais de uma IA no MyLoot](docs/site/telas/ia.webp)

| Escolha da IA | Edição de vídeo |
| --- | --- |
| ![Menu com modelos, esforço e permissão](docs/site/telas/ia-menu.webp) | ![Edição de vídeo em formato de conversa](docs/site/telas/video.webp) |

## Visual

Dois visuais, oito temas prontos, cores independentes para claro e escuro e opção de criar o seu. Tudo em **Configurações → Aparência**.

| Voxel claro | Moderno claro |
| --- | --- |
| ![MyLoot Voxel em um tema claro](docs/site/telas/voxel-claro.webp) | ![MyLoot Moderno em um tema claro](docs/site/telas/moderno-claro.webp) |

## Como instalar

1. Instale o [Node.js LTS](https://nodejs.org/) e [extraia o ZIP do MyLoot](https://github.com/edirsooo/myloot/archive/refs/heads/estavel.zip) para uma pasta.
2. **Windows** · Abra [Instalar.bat](Instalar.bat). **macOS** · Clique com o botão direito em [Instalar.command](Instalar.command) → **Abrir** → **Abrir**. **Linux** · Na pasta extraída, execute `sh instalar.sh`.
3. Nas próximas vezes, abra pelo atalho. No Windows, o baú perto do relógio permite reabrir a janela ou desligar o app.

[Vídeo de instalação no Windows](docs/video/myloot-como-instalar.mp4) · [Apresentação da 3.3 em vídeo](https://myloot.prestesdesign.com.br/#video). O MyLoot foi testado no Windows 11. As funções novas ainda precisam de validação em macOS, Linux e num celular físico.

## Já usa a 2.x? Como passar para a 3.0

A 3.0 **não chega pelo botão “Atualizar agora”** da 2.x: a sua versão continua como está até você querer mudar. Não há prazo para passar. Em cada computador:

1. No MyLoot que você usa hoje: **Configurações → Dados e backup → Backup completo (com anexos)**. Guarde o arquivo fora da pasta do app.
2. Desligue o MyLoot (no Windows: botão direito no baú perto do relógio → **Fechar MyLoot**).
3. [Baixe a versão atual](https://github.com/edirsooo/myloot/archive/refs/heads/estavel.zip) e extraia numa **pasta nova**. Não copie por cima da antiga.
4. **Antes de abrir**, copie a pasta `data` da instalação antiga para dentro da pasta nova.
5. Instale pela pasta nova (`Instalar.bat`, `Instalar.command` ou `sh instalar.sh`) e confira seus itens e anexos. Use só a instalação nova a partir daqui.
6. **Guarde a pasta antiga** até conferir tudo. Ela é a sua volta: o que você fizer na instalação nova não aparece nela.

- **Usava a sincronização?** Ela saiu na 3.0. Depois de abrir, vá em **Configurações → Dados e backup → Trazer todos os anexos para este computador** e não apague a pasta da nuvem antes de conferir todos os computadores. Para passar dados entre computadores: Backup completo num e **Trazer ou restaurar → Juntar** no outro.
- **Sem a pasta antiga à mão?** Instale a versão atual e restaure o backup completo do passo 1. O histórico de versões das fichas não vai nesse caminho.
- **Mexeu nos arquivos do app?** A pasta nova não leva essas mudanças. Elas continuam na antiga.
- **Instalou com `git clone`?** A versão atual está no ramo `estavel`: `git clone -b estavel https://github.com/edirsooo/myloot.git` numa pasta nova.

## Como atualizar

A partir da 3.0, o MyLoot avisa quando há uma versão nova. Clique em **Atualizar agora**. A versão é conferida e vai para uma pasta separada. Em **Configurações → Versão**, você também pode procurar uma atualização ou voltar à anterior.

## Dados e backup

Os itens e anexos ficam na pasta `data/`. Em **Configurações → Dados e backup**, faça um **Backup completo (com anexos)** e guarde-o fora da instalação. As chaves da IA, do Notion e do Trello ficam fora do backup.

Para passar dados de outro computador, abra **Trazer ou restaurar → Juntar** e confira a prévia. Juntar preserva os registros do computador de destino e marca cópias com conteúdo diferente. **Substituir tudo** restaura o backup sobre os dados locais.

## Licença e créditos

[MIT](LICENSE). Criado por [Prestes Design](https://prestesdesign.com.br/) com ajuda do Claude.
