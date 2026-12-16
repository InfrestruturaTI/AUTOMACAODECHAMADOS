/**
 * A mesma aplicacao corre em dois sitios: dentro da extensao do Chrome e
 * como pagina web servida pela propria API. As APIs `chrome.*` so existem no
 * primeiro caso - este modulo e a unica parte do codigo que sabe disso.
 */
export const NA_EXTENSAO =
  typeof chrome !== 'undefined' &&
  typeof chrome.runtime?.id ===
    'string'; /** Endereco da API por omissao. Na web e a propria origem que serviu a pagina. */
export function apiPadrao() {
  if (!NA_EXTENSAO) return window.location.origin;
  return 'http://localhost:4400';
}
export function urlDoIcone() {
  return NA_EXTENSAO ? chrome.runtime.getURL('icon128.png') : '/icon128.png';
} /**
 * Notificacao do sistema. Na extensao usa chrome.notifications; na web usa a
 * Notification API do navegador, que precisa de permissao explicita.
 */
export function mostrarNotificacao({ id, titulo, corpo }) {
  if (NA_EXTENSAO) {
    chrome.notifications.create(id, {
      type: 'basic',
      iconUrl: urlDoIcone(),
      title: titulo,
      message: corpo,
      priority: 1,
    });
    return;
  }

  if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
  const n = new Notification(titulo, { body: corpo, icon: urlDoIcone(), tag: id });
  n.onclick = () => {
    window.focus();
    n.close();
  };
}

/** Na web, pede permissao uma vez. Na extensao ja vem na `permissions`. */
export async function pedirPermissaoNotificacao() {
  if (NA_EXTENSAO || typeof Notification === 'undefined') return;
  if (Notification.permission === 'default') await Notification.requestPermission();
}
