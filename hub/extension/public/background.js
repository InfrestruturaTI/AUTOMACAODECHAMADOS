/**
 * Service worker da extensao.
 *
 * Fica de proposito quase vazio. A tentacao e manter aqui o socket pra avisar
 * de mensagem nova com o painel fechado - mas em Manifest V3 o service worker
 * e morto apos ~30s sem trabalho, e um WebSocket nao o mantem vivo de forma
 * confiavel. Entao quem segura a ligacao e o Side Panel, e as notificacoes
 * saem de la. Com o painel fechado nao ha aviso: ver README > "Limitacoes".
 *
 * Nao e bundlado pelo Vite (vive em public/), por isso nao tem imports.
 */

// Clicar no icone abre o Side Panel em vez de um popup.
chrome.runtime.onInstalled.addListener(() => {
  chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(console.error);
});

// Clicar na notificacao traz o painel pra frente na janela de onde ela saiu.
chrome.notifications.onClicked.addListener(async (notificationId) => {
  chrome.notifications.clear(notificationId);
  const [aba] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  if (aba?.windowId !== undefined) {
    chrome.sidePanel.open({ windowId: aba.windowId }).catch(console.error);
  }
});
