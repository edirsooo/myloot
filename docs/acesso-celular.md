# Usar o MyLoot pelo celular

Acompanhe conversas com a IA e edições de vídeo, e mande pedidos, de qualquer lugar. A ligação passa pelo **Tailscale**, uma rede privada só dos seus aparelhos: nada fica aberto na internet.

> **O computador precisa ficar ligado, acordado, com o Tailscale conectado e o MyLoot aberto.** Quem trabalha é ele. Com o computador desligado ou dormindo, o celular não abre a página ou mostra "Sem conexão com o computador".

## 1. No computador (uma vez só)

1. Instale o Tailscale ([tailscale.com/download](https://tailscale.com/download)) e entre na sua conta.
2. No painel do Tailscale, em **DNS**, ative o **MagicDNS** e os **HTTPS Certificates**. Antes, dê ao computador um nome sem dados pessoais: ele aparece num registro público de certificados.
3. No terminal do computador, rode:
   ```sh
   tailscale serve --bg --https=443 http://127.0.0.1:4340
   ```
   O Tailscale mostra um endereço que começa com `https://` e termina em `.ts.net`. Se a porta 443 já estiver em uso no Tailscale, troque por 8443. Não use o **Funnel**: ele publica na internet, e o MyLoot recusa.
4. No MyLoot, abra **Configurações → Acesso pelo celular → Conta e endereço do Tailscale** e preencha:
   - **Conta autorizada no Tailscale:** a conta que você usa, como aparece no painel (por exemplo, o e-mail).
   - **Endereço que o Tailscale mostrou:** cole o endereço inteiro (com `:8443` no fim, se trocou a porta).
   - **Porta neste computador:** deixe `4340`. Se mudar, rode de novo o comando que aparece nessa tela.
5. Clique em **Salvar** e em **Ligar**.

## 2. No celular

1. Instale o app **Tailscale** (App Store ou Google Play), entre na **mesma conta** e aceite a VPN.
2. No computador, em **Acesso pelo celular**, clique em **Parear aparelho**. Aparecem um QR Code e um código de 8 números, que vale 5 minutos.
3. Aponte a câmera para o QR Code (ou digite o endereço no navegador), escreva o código, dê um nome ao celular e toque em **Parear aparelho**.
4. No computador, clique em **Confirmar este aparelho**. O celular entra sozinho.
5. Ainda no computador, clique em **O que ele vê**. O celular começa sem ver nada: para cada conversa ou vídeo, escolha **Acompanhar** ou **Acompanhar e mandar pedidos**.

O pareamento vale até 30 dias e termina antes se o celular ficar 7 dias sem usar. Depois é só parear de novo.

## 3. Ícone na tela inicial (opcional)

- **iPhone:** abra o endereço no Safari, toque em **Compartilhar → Adicionar à Tela de Início**. O ícone pode pedir um pareamento próprio, separado do Safari.
- **Android:** abra o endereço no Chrome, toque em **⋮ → Adicionar à tela inicial**.

## 4. O que dá para fazer

| Pelo celular | Só no computador |
|---|---|
| Acompanhar conversas e o último quadro do vídeo | Permitir ferramentas, comandos e mudanças |
| Mandar pedidos para a IA | Confirmar os pedidos que aparecem em **Pedidos esperando você** |
| Responder perguntas e negar ações das respostas que você pediu pelo celular | Decidir sobre as respostas pedidas no computador |
| Cancelar o seu pedido na conversa | Começar, mudar ou cancelar uma correção de vídeo |
| Pedir correção de um instante, de um trecho ou do vídeo inteiro | Liberar ou retirar conversas e vídeos |

Se a conexão cair, o texto escrito fica guardado naquela aba, mesmo que a página recarregue, e pode ser enviado de novo sem repetir o pedido. Ele se perde se você fechar a aba ou desconectar o aparelho.

**Apareceu "Sem conexão"?** Confira, nesta ordem: Tailscale ligado no celular, computador ligado e acordado, Tailscale conectado no computador, MyLoot aberto e acesso ligado.

## 5. Desligar e retirar

- **Um aparelho só:** em **Acesso pelo celular**, clique em **Revogar** ao lado dele. Perdeu o celular? Retire-o também no painel do Tailscale.
- **Pelo próprio celular:** **Aparência → Desconectar este aparelho** (dois toques).
- **Tudo:** clique em **Desligar**. Todos os aparelhos saem e, para voltar, precisam parear de novo. O mesmo acontece se você mudar a conta, o endereço ou a porta. Para desfazer também no Tailscale:
  ```sh
  tailscale serve --https=443 off
  ```
  Se no passo 3 você usou a porta 8443, troque `443` por `8443` aqui também: com `443` você desligaria o outro serviço que já usava essa porta.

---

Quem usa o Claude Code também pode conhecer o [Remote Control](https://code.claude.com/docs/en/remote-control), um recurso da Anthropic separado do MyLoot.
