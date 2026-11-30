<p align="center"><img src="docs/img/logo.png" width="140" alt="MyLoot"></p>

# MyLoot

**Seu inventário pessoal.** Um app que roda no seu próprio computador para guardar e achar rápido PDFs, prompts, comandos, links, notas, tarefas, clientes e o seu financeiro — com cara de joguinho: XP, níveis, missões, sons e confete.

Sem conta, sem nuvem, sem mensalidade. Seus dados ficam numa pasta sua. Funciona no **Windows, Mac e Linux** e abre só no seu computador.

🌐 **Site:** https://myloot.prestesdesign.com.br · ![Versão atual](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fraw.githubusercontent.com%2Fedirsooo%2Fmyloot%2Festavel%2Fversao.json&query=%24.versao&label=vers%C3%A3o&color=ff7e00)

⬇️ **[Baixar o MyLoot 3.0 (ZIP)](https://github.com/edirsooo/myloot/archive/refs/heads/estavel.zip)** · Já usa a 2.x? Leia [como passar para a 3.0](#já-usa-a-2x-como-passar-para-a-30) antes.

[![Veja o MyLoot 2.15 apresentado pelos mascotes](docs/site/video/apresentacao-2-15.jpg)](docs/site/video/apresentacao-2-15.mp4)

▶️ **[Apresentação da versão 2.15, com os mascotes](docs/site/video/apresentacao-2-15.mp4)** · [Como instalar no Windows (55 s)](docs/video/myloot-como-instalar.mp4) · [tutorial das versões anteriores (3 min 28)](docs/video/myloot-tutorial.mp4)

⭐ Curtiu? Deixe uma estrela no repositório: ajuda outras pessoas a encontrarem o projeto.

![Tela inicial](docs/site/telas/inicio.webp)

## Já usa a 2.x? Como passar para a 3.0

A 3.0 **não chega pelo botão “Atualizar agora”** da 2.x: a sua versão continua como está até você querer mudar. Não há prazo para passar. Em cada computador:

1. No MyLoot que você usa hoje: **Configurações → Dados e backup → Backup completo (com anexos)**. Guarde o arquivo fora da pasta do app.
2. Desligue o MyLoot (no Windows: botão direito no baú perto do relógio → **Fechar MyLoot**).
3. [Baixe a 3.0](https://github.com/edirsooo/myloot/archive/refs/heads/estavel.zip) e extraia numa **pasta nova**. Não copie por cima da antiga.
4. **Antes de abrir**, copie a pasta `data` da instalação antiga para dentro da pasta nova.
5. Instale pela pasta nova (`Instalar.bat`, `Instalar.command` ou `sh instalar.sh`) e confira seus itens e anexos. Só pela 3.0 a partir daqui.
6. **Guarde a pasta antiga** até conferir tudo. Ela é a sua volta: o que você fizer na 3.0 não aparece nela.

- **Usava a sincronização?** Ela saiu na 3.0. Depois de abrir, vá em **Configurações → Dados e backup → Trazer todos os anexos para este computador** e não apague a pasta da nuvem antes de conferir todos os computadores. Para passar dados entre computadores: Backup completo num e **Trazer ou restaurar → Juntar** no outro.
- **Sem a pasta antiga à mão?** Instale a 3.0 e restaure o backup completo do passo 1. O histórico de versões das fichas não vai nesse caminho.
- **Mexeu nos arquivos do app?** A pasta nova não leva essas mudanças. Elas continuam na antiga.
- **Instalou com `git clone`?** A 3.0 está no ramo `estavel`: `git clone -b estavel https://github.com/edirsooo/myloot.git` numa pasta nova.

## Novidades da versão 3.0

- 💬 Aba IA: converse com o Claude Code, o Codex e o Antigravity instalados no seu computador, com pastas, arquivar e apagar, vários agentes e a escolha de acesso, modelo e esforço
- 👥 O MyLoot procura sozinho outras contas do Claude e do Codex neste computador e avisa quando há mais de uma
- 🎬 Edição de vídeo: escolha um quadro do Trello ou uma pasta, veja os quadros enquanto o vídeo é feito e peça correções durante e depois
- 📱 Pelo celular (com o Tailscale): acompanhe e mande pedidos com o computador ligado. Começa desligado ([guia](docs/acesso-celular.md))
- 📓 Notion com rolagem lateral, blocos e pastas
- 🐾 Mascotes com versões feminina e masculina e personalização
- 🤝 CRM com oportunidades e 💰 Financeiro com importação de CSV e filtros salvos
- 📚 Biblioteca, Tarefas, Calendário (.ics) e modo foco ampliados
- 🔀 Trazer do outro computador: junta o backup de outro PC com o daqui sem trocar nem apagar o que você tem
- 🛟 Atualização mais segura: a versão nova vai para uma pasta separada e dá para voltar
- ☁️ A sincronização entre computadores saiu

Testada só no **Windows 11**. No Mac e no Linux as telas e ferramentas novas ainda não foram testadas, e o acesso pelo celular ainda não foi testado num aparelho de verdade.

## Novidades da versão 2.30

- 🎨 Novo estilo Moderno: escolha em Configurações → Aparência → Estilo. O Voxel continua disponível.
- 🌗 Os dois estilos têm tema claro, escuro ou automático.
- 📱 Botões, ícones e disposição das telas ajustados para janelas de vários tamanhos.
- 🛠️ Correção: um PDF dos Guias que você editou e salvou não é mais trocado pelo original quando o app abre.
- ☁️ Aviso: a sincronização entre computadores vai sair numa próxima versão. Nada muda agora. Em cada computador, faça um Backup completo (com anexos) em Configurações → Dados e backup e guarde o arquivo.

## Novidades da versão 2.29

- 📘 Guia 06 novo nos Guias de IA: todas as ferramentas da aba Ferramentas com os créditos do plano grátis de cada uma e a conta de quanto rende com várias contas (ex.: 5 Gmails + 10 e-mails)
- 🧰 Ferramentas com os limites grátis de hoje: Veo 3.1 agora aponta para o Flow (50 créditos por dia), Grok Imagine, Pika, Luma e Udio passaram para Pago, e os cartões mostram quanto rende e o que mudou (ex.: o Suno grátis não baixa mais as músicas)
- ⚖️ Os cartões também avisam quando o grátis não permite uso comercial (ElevenLabs, Suno, Krea, PixVerse, Recraft)

## Novidades da versão 2.28

- 🛡️ Revisão geral de segurança e confiabilidade: backup de fora não consegue mais pôr código no menu nem nos anexos, e o título de links nunca consulta a sua rede de casa
- 🔒 Mais privacidade: a opção "Usar no celular" saiu. O MyLoot agora abre só no computador onde está instalado, e nenhum outro aparelho da rede consegue entrar
- 📋 Trello mais confiável: salvar só a descrição não move mais o cartão, clique duplo não duplica comentário, criar cartão e trocar de quadro ao mesmo tempo não confunde a tela, a capa salva junto com o resto e a ficha fica travada enquanto algo está sendo enviado (nada de envio duplicado)
- 📓 Notion mais confiável: renomear uma linha não mexe mais na data, o filtro não perde o cursor, cancelar a lixeira devolve a ficha como estava e sair sem salvar sempre avisa antes
- 🔑 Trocar a chave do Trello ou do Notion: a chave nova só é guardada se funcionar (a antiga continua ligada) e nada da conta anterior fica na tela
- 🗒️ Bloco de notas do Início não desfaz mais uma edição feita em outro aparelho
- 📕 Guias atualizados chegam certinho: quando um PDF ou vídeo dos guias muda, o seu MyLoot recebe a versão nova (antes, um arquivo do mesmo tamanho passava batido)
- 📱 Tela estreita: filtros da Biblioteca recolhidos num botão (os itens aparecem logo), prioridade da tarefa sem corte, e o Organizar Início mostra também os widgets de outro aparelho
- 🧰 Ferramentas: a ferramenta recém-salva aparece mesmo com o filtro de preço ligado, e o "Nada encontrado" tem botão para limpar os filtros

## Novidades da versão 2.27

- 🎬 Videoaulas nos Guias de IA: cada um dos 5 guias agora tem a sua aula em vídeo (2 a 3 minutos), anexada ao lado do PDF. Abra o guia na Biblioteca e toque no vídeo
- 📚 As aulas explicam o guia com exemplos e comparações simples: custos do estúdio de Reels, qual IA usar, editar vídeo com o Claude Code, IAs de imagem e vídeo grátis e segundo cérebro com Obsidian
- 🧹 Se você apagar um vídeo ou PDF dos guias, ele não volta nas próximas atualizações

## Novidades da versão 2.26

- 🧰 Ferramentas: o banco passou de 42 para 80 recomendadas, com Higgsfield, Magnific, Artlist, Meta AI, HappyHorse, FLUX, Pika, PixVerse, HeyGen, CapCut e outras
- 🎙️ Dois grupos novos: Voz e música (ElevenLabs, Suno, Whisper) e Assistentes de IA (ChatGPT, Claude, Gemini, NotebookLM, Perplexity e mais)
- 🟢 Etiqueta “é grátis?” em destaque em cada cartão: Grátis, Grátis no PC, Grátis limitado ou Pago, com o detalhe ao lado
- 🆓 Filtro novo: veja só o que dá para usar sem pagar, ou só o que é grátis de verdade
- 🧲 Hubs como Higgsfield e Magnific aparecem tanto em vídeo quanto em imagem. Nos Extras entrou o MarkItDown, da Microsoft
- 📕 Guia 04 (PDF de ferramentas) atualizado com a lista nova

## Novidades da versão 2.25

- 📋 Trello no padrão do Trello: listas com a mesma largura (o título quebra em linhas), cartões compactos e capas com imagem aparecendo, como no quadro original
- 🔄 Sincronização sozinha: o que muda no Trello aparece no MyLoot a cada 30 segundos, sem a tela pular. O que você muda aqui vai na hora para o Trello
- 🛠️ Mais controle: mudar a ordem das listas, mandar o cartão para o começo ou o fim, marcar como concluído pelo menu e desfazer um arquivamento
- 🗂️ Ficha do cartão mais completa: membros, cor da capa, novo checklist, apagar item e anexar link. Só o que você mudou é enviado, e o MyLoot avisa se o cartão mudou no Trello enquanto você editava
- ⚡ Filtro instantâneo e, se a internet cair ao salvar, o que você escreveu continua na ficha

## Novidades da versão 2.24

- 📓 Notion dentro do MyLoot: nova tela Notion no menu. Veja as suas bases como quadro (arraste entre os status) ou tabela, abra as páginas, marque tarefas, acrescente texto e crie linhas e subpáginas
- 🗂️ Abra uma linha do Notion para mudar título, status, etiquetas, data, caixinhas e links, sem sair do MyLoot. “Guardar no MyLoot” traz a página para a Biblioteca
- 🔑 Passo a passo para cada pessoa conectar o próprio Notion. O segredo fica só no seu computador. Use o Trello, o Notion ou os dois
- 📋 Trello arrumado: os cartões não ficam mais espremidos nas listas longas, capas coloridas aparecem como no Trello e o quadro abre mais leve (sem os cartões de listas arquivadas)
- 🗂️ Ficha do cartão do Trello: checklist legível, campo de prazo no tema escuro e, ao trocar de lista, o cartão vai para o fim da lista nova

## Novidades da versão 2.23.1

- 🧭 Novo quadro no Início: “Para que serve cada tela”, com Biblioteca, Tarefas, Rotina, Calendário e Clientes explicados em uma linha. Toque para ir; “Entendi” esconde
- 📱 Celular: o botão ← do topo agora sempre leva a algum lugar (sem tela anterior, volta ao Início) e some quando não há para onde voltar
- 📱 Celular: o ? do tutorial ficou mais limpo, sem o círculo grande, e o contorno laranja não fica mais preso depois de tocar num botão
- ⌨️ Celular: ao entrar em Tarefas o teclado não abre mais sozinho cobrindo a tela
- 📕 Biblioteca: a prévia dos PDFs mostra o título da capa (antes as capas escuras pareciam todas iguais) e nunca mais aparece imagem quebrada enquanto a prévia é feita
- 🕸️ Mapa de conexões: não fica mais em branco no iPhone depois de usar o app por um tempo

## Novidades da versão 2.23

- 📋 Trello dentro do MyLoot: nova tela Trello no menu com os seus quadros, listas e cartões do jeitinho do app. Arraste cartões entre listas, crie cartões e listas, renomeie e arquive
- 🗂️ Abra um cartão para mudar nome, lista, prazo, etiquetas e descrição, marcar itens do checklist e comentar, sem sair do MyLoot
- 📥 “Guardar no MyLoot”: o cartão do Trello vira uma nota na Biblioteca, com checklist e link para o cartão
- 🔑 Passo a passo para cada pessoa conectar o próprio Trello, com o botão “Gerar token”. A chave fica só no seu computador

## Novidades da versão 2.22.2

- 📕 PDF no cartão agora é uma miniatura da 1ª página, criada uma vez só e guardada: a Biblioteca fica leve mesmo com muitos PDFs
- 👁️ O botão Ver dos anexos abre e fecha: clique de novo (ou em “Fechar prévia”) e a prévia volta a ficar pequena

## Novidades da versão 2.22.1

- 🖼️ Prévia dos anexos no cartão da Biblioteca: imagem, vídeo, a primeira página do PDF ou o começo do texto (.txt e .md) aparecem antes de abrir a ficha. Na Lista e em Pastas vira uma miniatura. Dá para desligar no botão “🖼️ Prévias”
- ⤢ Ficha minimizada que volta agora segue a sua escolha atual de Expandir

## Novidades da versão 2.22

- 📁 Pastas na Biblioteca: crie pastas dentro de pastas, em quantos níveis quiser, recolha e expanda cada uma (ou todas de uma vez) e arraste itens e pastas para organizar. A Categoria continua igual
- 🕸️ Mapa na Biblioteca: veja os itens como no grafo do Obsidian, ligados por etiqueta, categoria, pasta ou quando um cita o título do outro (escreva [[Nome do item]]). Respeita os filtros
- ⤢ Expandir a caixa de Conteúdo: para quem escreve muito, a ficha fica larga e a caixa de escrita alta. O MyLoot lembra da sua escolha
- ➖ Várias fichas abertas: minimize uma ficha e ela fica na barra de baixo, do jeitinho que estava. Abra outra, copie de uma para a outra e volte com um clique

## Novidades da versão 2.21

- 🧱 Tipos de item do seu jeito: mude nome, emoji, cor e ordem, ou esconda os que não usa (⚙️ nas abas da Biblioteca)
- ✋ “Minha ordem” na Biblioteca: escolha a ordem e arraste os cartões para onde quiser (no celular, pelo ⋯)
- 🗂️ Listas de tarefas (Casa, Trabalho, Cliente X…): filtre por lista, agrupe por lista e escolha a lista de cada tarefa
- 🪪 Campos seus na ficha do cliente (CNPJ, aniversário, link do contrato…) e esconda os campos prontos que não usa
- 🗓️ Calendário: escolha o que aparece nos dias (tarefas, compromissos, concluídas, contas, hábitos, itens)
- 🎯 Missões do dia escolhidas por você, com os números que quiser
- 🧭 Menu do seu jeito: mude a ordem, esconda telas e escolha os atalhos da barra do celular
- 🕘 Versões das fichas: item e cliente guardam as últimas versões salvas, e dá para voltar a qualquer uma
- 📝 Rascunho também nas janelas de tarefa, lançamento, hábito e meta: saia sem salvar e recupere depois
- ↩ O histórico de ações agora fica guardado por 30 dias (antes sumia ao fechar a aba)
- 😀 Rotina: qualquer emoji e qualquer unidade nos hábitos

## Novidades da versão 2.20

- 🧩 Monte o seu Início como quiser: em “✏️ Organizar Início” você arrasta os quadros (com o mouse ou o dedo), muda o tamanho, oculta, tira e põe de volta. Dá para desfazer e voltar ao padrão
- ＋ Quadros novos para o Início: contas a pagar e receber, próximos compromissos, bloco de notas, atalhos para telas e links, metas, funil de clientes, hábitos de hoje e modo foco
- 🏷️ Status dos itens do seu jeito: crie (ex.: Ideia, Gravando, Publicado), renomeie, mude a cor, a ordem ou apague, no ⚙️ ao lado do filtro da Biblioteca
- 🚦 Prioridades das tarefas personalizáveis: crie a sua (ex.: Urgente), mude nome, cor e ordem
- 💰 Financeiro: categorias e formas de pagamento suas (ex.: Cartão Nubank). Renomear muda também os lançamentos que já usam
- 🧰 Grupos próprios para organizar “Minhas ferramentas”
- ⚙️ Tudo isso também em Configurações → Personalizar

## Novidades da versão 2.19

- ▥ Clientes com colunas do seu jeito, como no Trello: crie, renomeie, troque emoji e cor, arraste para reordenar e apague colunas do funil
- ＋ "Cliente aqui" no pé de cada coluna e 🗑️ lixeira direto no cartão do cliente

## Novidades da versão 2.18

- 🔎 Busca (Ctrl+K) por palavras, em qualquer ordem e sem ligar para pontuação: "dra marina" acha "Dra. Marina". Também acha lançamentos, hábitos, metas e ferramentas, e tem os comandos Nova tarefa, Fazer backup, Usar no celular e Guardar o link copiado
- 🗓️ Data e hora do jeito que você fala: "Ligar para o contador amanhã às 9h", "reunião sexta 14:30", "pagar aluguel dia 10", "entregar 20/11"
- 🔗 Link guardado pelo Início ganha o título real da página
- 🔥 Tarefas atrasadas com o botão "Todas para hoje"; repetida concluída com atraso gera a próxima a partir de hoje
- 💰 Calendário com as contas a pagar e a receber; cartão do cliente com o valor a receber; "Adicionar recebimento" já vem como recebido
- 📎 Anexar pelo topo da ficha, com aviso de arquivo repetido; lembrete de backup no Início
- 🛡️ Mais proteção dos dados (sincronização, arquivo danificado, anexos) e mais rapidez com milhares de itens

## Novidades da versão 2.17

- 🔵 Gemini: além do Claude Code e do Codex, o MyLoot agora usa o Gemini CLI, que entra com a sua conta Google (a mesma do Antigravity) e tem uso gratuito
- 🔑 Chaves de API do Gemini e do ChatGPT: para quem não tem nenhuma IA instalada, dá para colar uma chave do Gemini (grátis no Google AI Studio), do ChatGPT ou do Claude em Configurações → IA
- 🪐 Tem o Antigravity? O MyLoot avisa que o Gemini CLI usa a mesma conta e mostra como instalar
- ⬇️ (2.17.1) Atualizar com um clique também para quem instalou pelo Git ou pediu para a IA instalar; o aviso de versão nova no menu ficou laranja e piscando

## Novidades da versão 2.16

- 🔄 **Recurso encerrado** (saiu depois da 2.30; para passar dados de um computador para o outro, use Configurações → Dados e backup → “Trazer ou restaurar”). Era assim: Sincronizar entre computadores: usa o MyLoot em mais de um PC? Ligava-se em Configurações → Google Drive e os dois ficavam com os mesmos itens, tarefas, clientes, lançamentos e anexos, pela pasta do Google Drive (ou OneDrive, Dropbox). Se os dois mudassem o mesmo item, ficava a mudança mais nova, campo a campo, e o que fosse apagado ia para a Lixeira do outro

## Novidades da versão 2.15.2

- 🤖 Codex: se você tem o app do ChatGPT (ou do Codex) para computador, o MyLoot agora acha e usa o Codex que vem dentro dele, já logado na sua conta, sem instalar nada pelo terminal

## Novidades da versão 2.15.1

- 🪟 Janela própria: no Windows, o MyLoot abre numa janela só dele, sem abas nem barra de endereço, e deixa um baú perto do relógio para abrir e fechar (dá para voltar ao navegador em Configurações → Servidor)
- 🤖 IA: o MyLoot agora acha o Claude Code e o Codex mesmo instalados depois de abrir o app ou fora do caminho padrão, e “Procurar de novo” funciona sem reiniciar
- 🧩 Sem a IA instalada, a chave fica desligada e aparece “como instalar”, com os comandos para copiar

## Novidades da versão 2.15
Esta versão aplica uma revisão completa das funções do app (o que dá para criar, mudar, desfazer e recuperar em cada tela).
- **Início:** o bloco "O que você quer guardar?" ficou maior, em duas colunas: à esquerda você escolhe Tarefa, Nota, Prompt ou Link; à direita escreve num campo claro, fala no microfone e guarda.
- **Compromissos:** no Calendário e em Tarefas dá para criar um compromisso com hora de início e fim. Ele não vira "atrasado": depois que passa, continua no dia do calendário.
- **Tarefas que repetem:** "Pular esta vez" leva para a próxima data sem concluir; "Encerrar repetição" mantém a tarefa e para de repetir. A repetição mensal guarda o dia certo (dia 31 volta a ser 31 depois de fevereiro). Todas as concluídas ficam visíveis em "Mostrar mais".
- **Financeiro:** ao mudar ou apagar um lançamento de conta fixa ou parcela, o app pergunta "só este" ou "este e os próximos". Conta fixa mostra até quando está prevista e tem "Renovar por mais 12 meses". O gráfico separa o que já foi pago ou recebido do que é previsão. Na ficha do cliente, cada pagamento abre o lançamento e pode ser marcado como recebido.
- **Arquivar e pausar:** itens, metas e ferramentas podem ser arquivados (saem da lista do dia a dia e continuam guardados). Hábitos podem ser pausados sem perder a sequência.
- **Lixeira:** hábitos, metas e ferramentas apagados agora vão para a Lixeira e podem ser restaurados.
- **Biblioteca:** botão "⋯" em cada cartão com as ações (duplicar, arquivar, mover, enviar), "Selecionar vários" para agir em muitos itens de uma vez e "Renomear etiqueta".
- **Ficha do item:** links e passos do checklist podem ser editados e mudar de ordem, anexos podem ser renomeados e o que ficou digitado entra ao salvar.
- **Backup completo:** um arquivo `.zip` com os registros e os anexos, que restaura tudo em outro computador. A tela também lista as cópias automáticas de cada dia, com "Restaurar esta cópia".
- **Google Drive:** arquivo que você editou direto na pasta do Drive não é mais sobrescrito nem apagado: vai para a pasta `_substituidos`.
- **Não perder nada:** se a gravação falhar, aparece uma faixa que não some, o app tenta de novo sozinho e guarda as mudanças no navegador. Dois computadores mudando campos diferentes da mesma ficha ficam com as duas mudanças. O aviso de "você não salvou" cobre mais janelas.
- **Teclado e toque:** as janelas seguram o foco do teclado, cartões abrem com Enter, o mapa tem botões de zoom e os botões pequenos ganharam área de toque maior. O texto da página não é mais selecionado ao arrastar o mouse.

## Novidades da versão 2.14
- **Mascotes:** agora um bichinho voxel mora na sua tela (já vem ligado): Claude, GPT, Gemini, Pinguim, Coruja ou Slime. Em Configurações → Diversão → Mascote você troca, dá nome, escolhe o tamanho ou desliga.
- **Boas-vindas:** na primeira vez, os seis aparecem numa abertura animada e você escolhe o seu.
- **Ele reage ao que você faz:** abre o notebook quando você digita, comemora tarefa concluída e XP, faz festa no level up, pensa enquanto a IA trabalha, dança com a música e dorme quando você para.
- **Dá para brincar:** um clique é carinho; segure para levantar e balançar; chacoalhe e ele fica tonto; solte em cima de uma tarefa, de um cartão ou de um quadro e ele pisa ali; segure o clique em outro lugar e ele corre atrás. O botão direito troca, põe para dormir ou guarda.

## Novidades da versão 2.13
- **Minhas ferramentas:** a tela de Ferramentas tem duas abas. Em "Minhas ferramentas" você adiciona qualquer site ou programa (nome, link, para que serve, grupo), edita e remove. Em "Recomendadas" ficam as sugestões que vêm com o MyLoot; "Salvar" copia uma delas para as suas.
- **Histórico de ações:** o botão 🕘 no topo mostra o que você fez desde que abriu o app (criou, mudou, concluiu, apagou, anexou), com Desfazer e Refazer em cada linha. `Ctrl + Z` desfaz a última ação e `Ctrl + Y` refaz. No celular o histórico fica no menu "Mais" e na Lixeira. A lista vale enquanto o app está aberto; a Lixeira continua guardando o que foi apagado.
- **Desfazer em 5 segundos:** todo aviso que aparece depois de uma ação tem o botão Desfazer, com uma barrinha mostrando o tempo.
- **Repetir a música:** botão 🔁 no player para ficar na mesma faixa.

## Novidades da versão 2.12
- **Tutoriais em vídeo:** em Configurações → Tutorial há 3 vídeos de 30 a 40 segundos: backup, IA e contas fixas e parcelas.
- **iPhone:** o topo respeita a área do relógio e da ilha, e o app ocupa a altura toda quando aberto pela tela inicial.

## Novidades da versão 2.11
- **Player de música:** clicar (ou passar o mouse) no 🔈 do topo abre um pop-up com tocar/pausar, faixa anterior e próxima e o volume, que começa em 20%.
- **Configurações em seções:** menu agrupado em Geral, Conectar e Sistema; a tela mostra uma seção por vez, com título e explicação.
- **Menu lateral em grupos:** Organização, Gestão, Extras e Sistema, sem barra de rolagem (ele encolhe em telas baixas).
- **Sem perder o que digitou:** nas janelas de tarefa, lançamento, hábito e meta, sair pelo ✕, Esc ou clicando fora depois de mudar algo mostra “Continuar editando” ou “Sair sem salvar”. Itens e clientes continuam com rascunho automático.

## Novidades da versão 2.10
- **Mais fácil saber onde clicar:** as abas da Biblioteca (Tipo), dos Clientes (Status) e das Ferramentas (Grupo) têm rótulo e sublinhado; cada cartão mostra “Abrir →” e cada cliente “Abrir ficha →”. A Biblioteca ganhou uma frase dizendo para que serve, e a troca Grade/Lista/Tabela/Quadro fica separada dos filtros.
- **Tarefas:** título em cima, data e prioridade embaixo, ✕ na mesma linha; as colunas Atrasadas, Hoje e Próximas têm cor e contador. Em **Repetir** dá para escolher os dias da semana (ex.: seg, qua e sex).
- **Financeiro:** saldo do mês em destaque, entradas e saídas agrupadas, cabeçalho com a coluna “Pago?” e valores no gráfico.
- **Início:** “O que você quer guardar?” na barra rápida, “Para hoje” em destaque e “Meta do dia 0/50 XP” no topo.
- **Música de fundo:** o botão 🔈 do topo liga e desliga uma trilha instrumental. As faixas ficam em `public/musica` e o volume em Configurações → Diversão.

## Novidades da versão 2.9

- 🎯 **Rotina (hábitos)**: uma tela nova, inspirada no HabitNow. Crie hábitos com ícone, frequência (todo dia, dias da semana ou X vezes por semana), quantidade por dia (8 copos, 30 minutos) e lembrete. Um clique marca como feito; o 🔥 conta os dias seguidos e as bolinhas mostram os últimos 7 dias. Dá para voltar o dia e marcar o que esqueceu.
- 🏆 **Metas com progresso**: um número com prazo (faturar 10 mil no mês, fechar 5 clientes). Vá somando o que avançou; a barra enche e, em 100%, tem comemoração.
- 🗓️ **Mapa do mês**: cada dia fica mais forte conforme os hábitos cumpridos. O resumo também aparece no Calendário (🎯 2/3) e no Início, onde dá para marcar os hábitos de hoje.
- 🔢 **Números com ponto**: “10.000” agora é entendido como dez mil nas metas e no Financeiro.
- 👀 **Monitor grande sem cansar a vista (2.9.1)**: a Lixeira virou painéis por tipo, as Configurações têm um menu de seções e cartões em até três colunas, e as Tarefas e a Biblioteca em lista se dividem em colunas. O botão fica sempre perto do nome, sem linha atravessando a tela.

## Novidades da versão 2.8

- 📝 **Rascunho, como no Trello**: ao mudar um item ou um cliente que já existia, as mudanças ficam guardadas como rascunho até você clicar em “Salvar e fechar”. Se fechar sem salvar, o cartão continua com a versão antiga e ganha o selo “📝 rascunho”; ao abrir de novo, o que você tinha escrito está lá, com os botões “Salvar” e “Descartar alterações”.
- ↩️ **Voltar e avançar**: setas no topo (e os botões do navegador, ou Alt + setas) levam para a tela anterior. Se havia uma ficha aberta, ela reabre.
- 🧷 **Nada some no meio do cadastro**: uma janela aberta de dentro da ficha do cliente (tarefa, lançamento, modelos) volta para a ficha ao ser fechada, mesmo com Esc ou clique fora.

## Novidades da versão 2.7

- ✅ **Nova tarefa numa caixa só**: campo, microfone e botão Adicionar lado a lado; embaixo, data (Hoje, Amanhã ou calendário), hora do lembrete, prioridade e repetição. Cada opção tem um “?” que explica para que serve.
- 💾 **Salvar e fechar**: as fichas de item e de cliente continuam salvando sozinhas, mas agora têm o botão no rodapé; em cadastro novo aparece também “Descartar”.
- ⏱️ **Modo foco com a bolinha do mouse**: role em cima do timer (ou dentro da janela do foco) para mudar o tempo de 5 em 5 minutos, de 5 a 180. A janela traz 6 tempos prontos.
- 🧹 **Começo limpo**: uma instalação nova não vem mais com tarefas nem itens de exemplo, só a nota de boas-vindas e os materiais prontos.
- 👀 **Mais fácil de enxergar**: calendário e relógio dos campos com ícone claro, botão “? Tutorial” no lugar do emoji escuro, “＋ Novo cliente” e “＋ Entrada” perto do começo da tela.

## Novidades da versão 2.6

- 🎙️ **Microfone ao lado dos campos**: no título, na descrição e no conteúdo de um item, na tarefa nova, nas anotações do cliente e no lançamento do financeiro. Clique, fale, clique de novo: o texto entra no campo. (No computador; no celular use o microfone do teclado.)
- 🧩 **Novo item em 3 colunas**: os modelos cabem numa tela só, sem rolar, com os atalhos “Em branco” e “Por voz” no topo.

## Novidades da versão 2.5

- 🎙️ **Crie falando**: aperte o microfone (ou a tecla `V`), fale, e o que você disse vira nota, tarefa ou conta. Também aceita áudio do WhatsApp. A transcrição roda no seu computador (Whisper no navegador); na primeira vez ele baixa o motor de voz, uns 80 MB.
- ✨ **A IA organiza a fala**: “ligar pro Rafael amanhã às 10, paguei 120 de internet e anotar a ideia do post” vira uma tarefa com data e hora, uma conta paga e uma nota. Usa o Claude Code, o Codex ou a chave da API que você já ligou.
- 🐞 **Reportar um problema**: no menu e nas Configurações. Abre um formulário já preenchido com o que você escreveu, a versão e os últimos erros.
- 🎓 **Rever o tutorial**: o botão ao lado do nome de cada tela mostra de novo o passo a passo daquela tela.
- 🔌 **Conexões**: em Configurações, gere um código para outro programa do seu computador mandar itens para o MyLoot. Ele só acrescenta itens; não lê nem apaga o que você guardou.

## Novidades da versão 2.4

| Clientes |
|---|
| ![Clientes](docs/img/novidades/03-clientes.png) |

| Financeiro | Kit do negócio |
|---|---|
| ![Financeiro](docs/img/novidades/06-financeiro.png) | ![Kit do negócio](docs/img/novidades/08-kit-do-negocio.png) |

## O que tem dentro

- **Mapa de conexões** na tela inicial, no estilo do Obsidian: cada item vira uma bolinha colorida pelo tipo e se liga sozinho a outros por etiquetas, categoria e menções (`[[Título]]`). Passe o mouse para ver as ligações, clique para abrir e amplie em tela cheia.
- **Biblioteca** com 6 tipos de item (Estudo/PDF, Prompt, Instrução, Comando, Link, Nota), categorias, etiquetas e favoritos.
- **4 jeitos de ver:** grade, lista, tabela e quadro estilo Trello (arrastando os cartões).
- **Busca em tudo** com `Ctrl+K` — títulos, textos, etiquetas e nome dos anexos.
- **Anexos:** arraste um arquivo para a janela e ele vira um item. Dá para pré-visualizar e abrir no programa do computador.
- **Clientes (mini CRM):** contato, WhatsApp, e-mail, Instagram, funil com colunas que você cria e organiza (começa com prospect, ativo, pausado, encerrado), link do quadro do Trello e a pasta do cliente com um clique. As tarefas e os itens de cada cliente ficam juntos na ficha dele. Ótimo para social media e freelancer.
- **Financeiro:** fluxo de caixa do mês com entradas e saídas, o que já foi pago/recebido e o que falta, contas que repetem todo mês, parcelas, pagamentos por cliente, gráfico dos últimos 6 meses, calculadora de valor da hora e planilha em CSV. O computador avisa das contas do dia.
- **Kit do negócio e Kit de lançamento:** 23 materiais prontos, cada um com texto editável e um PDF: briefings (social media, posts, identidade visual, site), contratos, proposta comercial, roteiro de call de vendas, mensagens de WhatsApp, onboarding, debriefing, relatório mensal, planejamento de conteúdo, avatar, objeções, oferta, cronograma e roteiro de lançamento. São **exemplos de referência** (os PDFs levam a identidade da Prestes Design): adapte para a sua marca, e cada material traz uma dica de como fazer isso com IA.
- **Tutorial guiado:** na primeira vez em cada tela, o MyLoot destaca os pontos principais passo a passo. Dá para pular e rever depois nas Configurações.
- **Modelos:** briefing de cliente, roteiro de Reels, checklist de post e reunião. Qualquer item pode virar modelo.
- **Instruções prontas:** prompts para o Claude Code ou o Codex organizarem seus arquivos (Downloads, fotos, repetidos, área de trabalho, pastas de clientes), sempre mostrando o plano antes e sem apagar nada.
- **Leitor em blocos:** arquivos `.md` e `.txt` abrem formatados em cartões fáceis de ler, com botão de copiar nos trechos de código.
- **Tarefas e calendário:** escreva "pagar conta amanhã" e a data entra sozinha. Tarefas podem **repetir** (todo dia, dias úteis, semana, mês) e ter **lembrete com horário**, que avisa no computador mesmo com o navegador fechado.
- **Modo foco:** timer que continua contando com o navegador fechado e avisa na área de trabalho.
- **Joguinho:** XP, níveis, meta do dia, missões, sequência de dias e conquistas. Tudo pode ser desligado.
- **IA (opcional): Claude, Codex ou Gemini.** Peça para melhorar, corrigir ou resumir qualquer texto. O MyLoot acha sozinho o [Claude Code](https://claude.com/claude-code), o [Codex](https://developers.openai.com/codex) e o [Gemini CLI](https://github.com/google-gemini/gemini-cli) instalados no seu PC e usa a sua própria assinatura, sem chave e sem custo extra. Na primeira vez, ele pergunta quais você quer usar. Sem nenhum deles, dá para colar uma chave de API do Claude, do Gemini ou do ChatGPT.
- **Acesso pelo celular (opcional, via Tailscale):** com o computador ligado e o MyLoot aberto, acompanhe conversas e quadros da edição de vídeo, mande pedidos e, nas respostas que você pediu pelo celular, responda perguntas e negue ações. Vem desligado, usa a sua rede privada do Tailscale, pareia por código e cada aparelho só vê o que você escolher. Permitir ferramentas, confirmar certos pedidos e começar ou cancelar uma correção de vídeo continuam no computador. [Guia passo a passo](docs/acesso-celular.md).
- **Notion e Trello (opcional):** veja e mexa nos seus quadros do Trello e nas bases do Notion dentro do MyLoot, e envie qualquer item para eles com um clique.
- **Google Drive (opcional):** copia tudo como arquivos `.md` para a sua pasta do Drive. O que você editar direto no Drive não é apagado: vai para a pasta `_substituidos`.
- **Trazer do outro computador:** quem usa o MyLoot em dois ou mais PCs passa os dados por um arquivo. No PC 1, Configurações → Dados e backup → *Backup completo (com anexos)*. No PC 2, no mesmo lugar, *Trazer ou restaurar* e escolha o arquivo. **Juntar** (o padrão) acrescenta o que falta e nunca apaga nem troca nada do PC 2: o mesmo registro com conteúdo diferente fica nas duas versões, a que veio marcada com “(do outro computador)” (no Financeiro ela não entra nas contas até você conferir). Trazer o mesmo arquivo duas vezes não duplica, e a prévia mostra o que vai entrar antes de confirmar. **Substituir tudo** é o restaurar, com cópia automática antes. As chaves (IA, Notion, Trello) não vão no backup. *A sincronização automática entre computadores, que existiu até a 2.30, saiu.*
- **Quem usava a sincronização (até a 2.30):** ela acabou no computador atualizado. O MyLoot não grava, não apaga e não junta mais nada pela pasta da nuvem, e o que mudar no outro computador não chega mais sozinho: baixe o backup lá e use *Trazer ou restaurar*. Antes de atualizar ou logo depois, confira o outro computador. O anexo que só existe na pasta antiga continua abrindo, baixando e entrando no Backup completo, só por leitura. Em Configurações → Dados e backup, **Trazer todos os anexos para este computador** copia cada um com conferência, sem trocar nenhum arquivo daqui, e mostra o resultado. **Não apague a pasta da nuvem** antes disso e de conferir todos os computadores.
- **Arquivos da antiga sincronização:** o `.json` em `MyLoot-sync/aparelhos` traz os registros de um computador que não abre mais. O anexo de um registro trazido assim não é ligado sozinho: o MyLoot mostra onde há um arquivo com o mesmo nome, e você confere e anexa. Se o outro computador abrir, prefira o **Backup completo (com anexos)** dele.
- **Backup que não conseguiu incluir algum anexo:** o MyLoot avisa antes de baixar e põe a lista em `ANEXOS-QUE-FALTARAM.txt`, dentro do .zip.
- **Exportar para o Obsidian:** baixa um ZIP com tudo em Markdown (itens, anexos, clientes e tarefas), pronto para abrir como cofre.
- **Backup:** completo (`.zip` com os registros e os anexos, restaurável em outro computador), só dos registros (`.json` ou `.myloot` com senha, AES-256) e cópias automáticas de cada dia, restauráveis pela tela.
- **Central de ferramentas:** 80 recomendadas (IAs de vídeo, imagem, voz e música, assistentes, código aberto e o pacote ArtCraft), cada uma com o que dá para usar de graça, mais as suas próprias ferramentas, com busca e filtro de preço.
- **Já vem com 6 guias em PDF** sobre IA, edição de vídeo, organização e quanto dá para usar de graça em cada ferramenta.

| Biblioteca | Ficha do item |
|---|---|
| ![Biblioteca](docs/site/telas/biblioteca.webp) | ![Ficha do item](docs/site/telas/ficha.webp) |

| Tarefas | Calendário |
|---|---|
| ![Tarefas](docs/site/telas/tarefas.webp) | ![Calendário](docs/site/telas/calendario.webp) |

| Financeiro | Rotina e metas |
|---|---|
| ![Financeiro](docs/site/telas/financeiro.webp) | ![Rotina](docs/site/telas/rotina.webp) |

| IA (Claude, Codex ou Gemini) | Central de ferramentas |
|---|---|
| ![IA](docs/site/telas/ia.webp) | ![Ferramentas](docs/site/telas/ferramentas_rec.webp) |

| Mascotes | Conquistas |
|---|---|
| ![Mascotes](docs/site/telas/mascote.webp) | ![Conquistas](docs/site/telas/conquistas.webp) |

| Backup |
|---|
| ![Backup](docs/site/telas/backup.webp) |

## Como instalar (Windows)

▶️ **[Veja o vídeo de instalação passo a passo (55 s)](docs/video/myloot-como-instalar.mp4)** (gravado antes da 2.15.1: no fim ele abre no navegador; hoje abre numa janela própria, como explicado abaixo)

1. Instale o **Node.js** (versão LTS): https://nodejs.org — é só avançar até o fim.
2. [Baixe o ZIP da 3.0](https://github.com/edirsooo/myloot/archive/refs/heads/estavel.zip) e extraia a pasta onde quiser.
3. Dê dois cliques em **`Instalar.bat`**. Ele cria o atalho "MyLoot" na área de trabalho e abre o app.

Pronto. Nas próximas vezes, é só abrir pelo atalho.

O MyLoot abre **numa janela só dele**, como um programa (sem abas nem barra de endereço), e deixa um **baú perto do relógio**:

- **Clique no baú** para abrir a janela de novo.
- **Fechar a janela não desliga o MyLoot**: lembretes e o timer de foco continuam.
- Para desligar: botão direito no baú → **Fechar MyLoot**.
- No Windows 11, o baú pode começar escondido na setinha **^** perto do relógio. Arraste para fora se quiser ele sempre à vista.
- Prefere abrir numa aba do navegador? **Configurações → Servidor → Abrir o MyLoot: No navegador**.

Usa o Edge, que já vem no Windows (ou o Chrome, se não tiver o Edge). Não instala nada além do atalho.

## Como instalar (Mac)

1. Instale o **Node.js** (versão LTS): https://nodejs.org
2. [Baixe o ZIP da 3.0](https://github.com/edirsooo/myloot/archive/refs/heads/estavel.zip) e extraia.
3. Clique com o **botão direito** em **`Instalar.command`** → **Abrir** → **Abrir** de novo (o Mac pede essa confirmação na primeira vez porque o arquivo veio da internet).

Ele cria o app **MyLoot** na Mesa, com o ícone do baú, e já abre.

## Como instalar (Linux)

1. Instale o **Node.js** (versão LTS) pelo site ou pelo gerenciador de pacotes.
2. [Baixe o ZIP da 3.0](https://github.com/edirsooo/myloot/archive/refs/heads/estavel.zip) e extraia.
3. No terminal, dentro da pasta: `sh instalar.sh`

Ele coloca o MyLoot no menu de aplicativos e na área de trabalho.

> Antes se chamava **Mochila**. Se você já usava, siga [como passar para a 3.0](#já-usa-a-2x-como-passar-para-a-30): seus dados continuam iguais.

> Não precisa de `npm install`: o app usa só o que já vem com o Node.

## Como usar

| Tecla | O que faz |
|---|---|
| `Ctrl+K` ou `/` | Buscar em tudo ou dar um comando |
| `N` | Novo item |
| `V` | Criar por voz |
| `H` `B` `T` `R` `C` `L` `M` | Início, Biblioteca, Tarefas, Rotina, Calendário, Clientes, Financeiro |
| `F` | Começar ou parar o foco |
| Clique direito no cartão | Abrir, copiar, favoritar, enviar ao Notion/Trello, mover, duplicar, lixeira |

Para desligar: **Configurações → Desligar**.

## Onde ficam os meus dados?

Tudo fica na pasta `data/`, dentro da pasta do app:

- `data/db.json` — itens, tarefas e progresso
- `data/anexos/` — os arquivos que você anexou
- `data/backups/` — uma cópia automática por dia (guarda as 20 mais novas), restauráveis em Configurações → Dados e backup

As chaves de API da IA (Claude, Gemini, ChatGPT) e as do Notion e do Trello ficam em `data/segredos.json`, fora do backup e do GitHub.

Nada sai do seu computador, a não ser que você ligue a cópia para o Drive, use a IA ou envie um item para o Notion/Trello.

## Como atualizar

A partir da 3.0, quando sai versão nova **o próprio MyLoot avisa**: clique em **Atualizar agora**. A versão nova é baixada para uma pasta separada, conferida e só então ligada, sem mexer nos seus itens nem nos arquivos que você alterou. Dá para voltar à anterior e para procurar na hora em **Configurações → Versão**.

Se você tem a 2.x (ou ainda a Mochila), siga [como passar para a 3.0](#já-usa-a-2x-como-passar-para-a-30).

## Por dentro

- Servidor: Node.js puro (`server.js`, `atualizar.js`, `celular.js`, `conexoes.js`, `exportar.js`, `integracoes.js`, `juntar.js`, `saida-nuvem.js`), sem dependências. Só em `127.0.0.1:4321`: nenhum outro aparelho da rede alcança o MyLoot (o acesso pelo celular, desligado por padrão, abre outra porta, também só em `127.0.0.1`, que o Tailscale Serve entrega à sua rede privada; veja o [guia](docs/acesso-celular.md)).
- Interface: HTML, CSS e JavaScript puros em `public/`.
- Conteúdo inicial: arquivos em `exemplos/` (cada `.json` é um pacote que entra uma vez só).

### Conexões (para programadores)

Outro programa do seu computador pode mandar itens para o MyLoot. Crie um código em Configurações → Conexões e use:

- `GET http://127.0.0.1:4321/api/entrada/ping` com o cabeçalho `X-MyLoot-Conexao: <código>` → `{ok, app:'myloot', versao, formato}`.
- `POST http://127.0.0.1:4321/api/entrada` com o mesmo cabeçalho e o corpo `{"formato":"myloot-entrada-1","app":"Nome do programa","itens":[{"id":"id-estável-no-programa","tipo":"link|nota|prompt|instrucao|comando|estudo","titulo":"","descricao":"","conteudo":"","url":"https://…","rotulo":"","etiquetas":[],"checklist":[],"links":[{"url":"","label":""}],"cliente":"nome do cliente","data":"AAAA-MM-DD"}]}` (até 200 itens, 8 MB).
- Resposta: `{ok, criados, atualizados, itens:[{id, item, novo}]}`. O mesmo `app` + `id` atualiza o item em vez de duplicar. Etiquetas, checklist e links só acrescentam. `cliente` liga ao cliente de mesmo nome, se existir.
- Sem código válido: 401. Só responde a pedidos do próprio computador.

## Novidades

O repositório vai sendo atualizado: quando houver material novo (guias, links, melhorias), ele entra aqui e o app avisa você.

## Licença

[MIT](LICENSE) — use, mude e compartilhe à vontade.

Feito por [Prestes Design](https://prestesdesign.com.br) com ajuda do Claude.
