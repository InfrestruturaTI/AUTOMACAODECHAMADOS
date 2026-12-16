const waha = require('../waha/client');
const contactService = require('./contactService');

/**
 * Descobre o NOME dos grupos.
 *
 * O webhook nao traz o nome do grupo - o `pushName` que vem la e de quem
 * falou, nao do grupo. O nome so existe na lista de conversas do WAHA, e essa
 * lista e cara (algumas centenas de conversas, dezenas de segundos).
 *
 * Por isso: nunca durante o webhook, nunca a bloquear resposta. Isto corre em
 * segundo plano, no maximo uma vez a cada 10 minutos, e so quando ha grupo
 * sem nome. Ate ser preenchido, a interface mostra o id do grupo.
 */
const INTERVALO_MIN_MS = 10 * 60 * 1000;

let ultimaSincronizacao = 0;
let aCorrer = false;

async function sincronizarNomes({ forcar = false } = {}) {
  if (aCorrer) return { estado: 'ja-a-correr' };
  if (!forcar && Date.now() - ultimaSincronizacao < INTERVALO_MIN_MS) {
    return { estado: 'muito-cedo' };
  }

  const semNome = await contactService.gruposSemNome();
  if (semNome.length === 0) return { estado: 'nada-a-fazer' };

  aCorrer = true;
  ultimaSincronizacao = Date.now();

  try {
    const chats = await waha.listChats({ limit: 500 });
    const porId = new Map(chats.map((c) => [c.id, c.name]));

    let preenchidos = 0;
    for (const grupo of semNome) {
      const nome = porId.get(grupo.wa_chat_id);
      if (nome) {
        await contactService.definirNome(grupo.id, nome);
        preenchidos += 1;
      }
    }

    console.log(`[grupos] nomes preenchidos: ${preenchidos}/${semNome.length}`);
    return { estado: 'ok', preenchidos, total: semNome.length };
  } catch (err) {
    console.error('[grupos:sincronizar-falhou]', err.message);
    return { estado: 'erro', erro: err.message };
  } finally {
    aCorrer = false;
  }
}

/** Dispara sem esperar - usado pelo webhook, que nao pode atrasar. */
function sincronizarEmSegundoPlano() {
  sincronizarNomes().catch(() => {});
}

module.exports = { sincronizarNomes, sincronizarEmSegundoPlano };
