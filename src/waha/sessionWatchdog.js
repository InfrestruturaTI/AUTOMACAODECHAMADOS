const config = require('../config');
const { getSessionStatus, restartSession, invalidateMeCache } = require('./wahaClient');

/**
 * VIGIA DA SESSAO DO WHATSAPP.
 *
 * Sem isso, a morte da sessao e INVISIVEL: o WAHA para de mandar webhook e, pro
 * app, isso e identico a "os grupos estao quietos" - nenhum erro, nada no
 * painel. Em 20/08 a sessao deslogou as 17:49 e ninguem soube por 1h15.
 *
 * Sessao de WhatsApp Web cai por motivo rotineiro (atualizacao do app, reinicio
 * do celular, alguem removendo o aparelho em "Dispositivos conectados"), entao
 * isso vai acontecer de novo - a questao e so quanto tempo leva pra alguem ver.
 */

// Estados que o WAHA reporta.
const WORKING = 'WORKING';
// Da pra tentar consertar sozinho reiniciando a sessao.
const RECUPERAVEL = ['FAILED', 'STOPPED'];
// Precisa de gente com o celular na mao - reiniciar nao resolve.
const PRECISA_QR = 'SCAN_QR_CODE';
// Transitorio: esta a caminho, so esperar.
const TRANSITORIO = ['STARTING'];

const MAX_RESTARTS = 3;
const BACKOFF_BASE_MS = 2 * 60 * 1000;

let state = {
  status: 'DESCONHECIDO',
  healthy: false,
  needsQr: false,
  checkedAt: null,
  lastWorkingAt: null,
  detail: 'ainda nao verificado',
};

let restartCount = 0;
let proximoRestartEm = 0;
let timer = null;
let onChange = null;

function getSessionHealth() {
  return { ...state, session: config.waha.session };
}

function describe(next) {
  if (next.healthy) return 'conectado';
  if (next.needsQr) return 'precisa ler o QR code no painel do WAHA';
  if (next.status === 'UNREACHABLE') return 'nao consegui falar com o WAHA';
  if (TRANSITORIO.includes(next.status)) return 'reconectando';
  return 'sessao caida';
}

async function check() {
  let status;

  try {
    const result = await getSessionStatus();
    status = result.status ?? 'DESCONHECIDO';

    // Sessao no ar mas sem conta vinculada nao esta funcional de verdade.
    if (status === WORKING && !result.me) status = PRECISA_QR;
  } catch (err) {
    status = 'UNREACHABLE';
    console.error('[waha:vigia-erro]', err.response?.data ?? err.message);
  }

  const anterior = state.status;
  const healthy = status === WORKING;

  const next = {
    status,
    healthy,
    needsQr: status === PRECISA_QR,
    checkedAt: new Date().toISOString(),
    lastWorkingAt: healthy ? new Date().toISOString() : state.lastWorkingAt,
    detail: '',
  };
  next.detail = describe(next);
  state = next;

  if (status !== anterior) {
    if (healthy) {
      // Depois de reconectar o `lid` pode ser outro - sem limpar o cache o bot
      // ignoraria as mencoes (ver invalidateMeCache).
      invalidateMeCache();
      restartCount = 0;
      proximoRestartEm = 0;
      console.log(`[waha:sessao-ok] sessao "${config.waha.session}" conectada`);
    } else if (status === PRECISA_QR) {
      console.error(
        `[waha:PRECISA_QR] sessao "${config.waha.session}" foi deslogada. ` +
          `NENHUMA mensagem vai chegar ate alguem reler o QR code em ${config.waha.baseUrl} ` +
          `(ou no painel do WAHA em http://127.0.0.1:3000).`
      );
    } else {
      console.error(
        `[waha:SESSAO-CAIDA] status=${status} - o app parou de receber mensagens ` +
          `(ultima vez conectado: ${state.lastWorkingAt ?? 'desconhecido'})`
      );
    }

    onChange?.(getSessionHealth());
  }

  // Autocura so no que reiniciar resolve, e com limite: entrar em loop de
  // restart atrapalharia mais do que ajuda (e nunca em SCAN_QR_CODE, que
  // depende de gente).
  if (RECUPERAVEL.includes(status)) {
    if (restartCount >= MAX_RESTARTS) {
      console.error(`[waha:desisti] ${restartCount} restarts sem sucesso - precisa de intervencao manual`);
      return;
    }

    // Espera dobrada a cada tentativa. Reiniciar NAO conserta o caso em que o
    // WhatsApp esta devolvendo 429 pro web.whatsapp.com - cada restart e mais
    // um carregamento de pagina, ou seja, alimenta o proprio bloqueio. Com o
    // recuo as 3 tentativas se espalham por ~14min em vez de 6, que e tempo
    // suficiente pra um rate limit curto passar sozinho.
    const agora = Date.now();
    if (agora < proximoRestartEm) return;
    proximoRestartEm = agora + BACKOFF_BASE_MS * 2 ** restartCount;

    restartCount += 1;
    console.warn(`[waha:reiniciando] tentativa ${restartCount}/${MAX_RESTARTS} de reiniciar a sessao`);
    try {
      await restartSession();
    } catch (err) {
      console.error('[waha:restart-erro]', err.response?.data ?? err.message);
    }
  }
}

/**
 * Comeca a vigiar. `notify` recebe o estado a cada MUDANCA (nao a cada
 * checagem), pra empurrar pro painel via SSE sem floodar.
 */
function startWatchdog(notify) {
  onChange = notify;
  if (timer) return;

  check();
  timer = setInterval(check, config.waha.watchdogIntervalMs);
  timer.unref?.();
}

function stopWatchdog() {
  if (timer) clearInterval(timer);
  timer = null;
}

module.exports = { startWatchdog, stopWatchdog, getSessionHealth };
