// Service worker da tela do celular: existe só para o atalho na tela inicial. Não guarda nada: toda resposta vem do computador.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
