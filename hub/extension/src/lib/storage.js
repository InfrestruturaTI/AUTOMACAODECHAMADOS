import { NA_EXTENSAO, apiPadrao } from './plataforma'; /**
 * Guarda o token JWT e o endereco da API.
 *
 * Na extensao usa chrome.storage.local (visivel ao Side Panel e ao service
 * worker, que sao contextos diferentes). Servida como pagina web, cai no
 * localStorage - mesma interface assincrona, para quem chama nao mudar.
 */
const CHAVE_WEB = 'atendimento-caju';
function padroes() {
  return { apiBaseUrl: apiPadrao(), token: null, notificacoes: true };
}

export async function lerConfig() {
  const base = padroes();

  if (NA_EXTENSAO) {
    const dados = await chrome.storage.local.get(Object.keys(base));
    return { ...base, ...dados };
  }

  try {
    return { ...base, ...JSON.parse(localStorage.getItem(CHAVE_WEB) ?? '{}') };
  } catch {
    return base;
  }
}

export async function gravarConfig(parcial) {
  if (NA_EXTENSAO) {
    await chrome.storage.local.set(parcial);
    return;
  }
  const atual = await lerConfig();
  localStorage.setItem(CHAVE_WEB, JSON.stringify({ ...atual, ...parcial }));
}

export async function limparSessao() {
  if (NA_EXTENSAO) {
    await chrome.storage.local.remove(['token']);
    return;
  }
  await gravarConfig({ token: null });
}
