const waha = require('../waha/client');
const mediaService = require('./mediaService');
const { many, one, query } = require('../db/pool');

/**
 * Fotos de perfil, como no WhatsApp.
 *
 * Porque e em segundo plano e nunca no caminho de uma mensagem: cada foto e
 * um pedido ao WAHA que demora segundos (o engine vai mesmo buscar a imagem
 * ao WhatsApp). Buscar na hora de desenhar a lista deixaria a caixa de
 * entrada a carregar por minutos.
 *
 * Porque copiamos o ficheiro em vez de guardar o endereco: a URL do WhatsApp
 * vem assinada e expira em horas - no dia seguinte seria foto quebrada. E o
 * mesmo motivo de mediaService existir para os anexos.
 */

// Refaz a pergunta de sete em sete dias. Foto de perfil muda pouco, e cada
// verificacao custa um pedido - diario seria desperdicio, nunca seria foto
// velha para sempre.
const VALIDADE_DIAS = 7;

// So entre uma foto e outra. Ha uma sessao de WhatsApp a atender ao vivo do
// outro lado deste WAHA; varrer a lista a toda a velocidade atrasa-a.
const PAUSA_MS = 300;

// Teto por passagem: ao fim deste lote a tarefa para e volta mais tarde. Com
// centenas de participantes de grupo, sem teto a primeira execucao corria
// durante uma hora.
const POR_PASSAGEM = 80;

const INTERVALO_MIN_MS = 30 * 60 * 1000;

let ultimaPassagem = 0;
let aCorrer = false;

/**
 * Quem aparece na interface e ainda nao tem foto conhecida (ou tem-na velha).
 *
 * Sao duas origens: os contactos (conversas 1:1 e grupos) e os AUTORES de
 * mensagem em grupo - estes nunca foram contacto nosso, mas a bolha deles tem
 * uma cara ao lado, tal como no WhatsApp.
 */
function faltamFoto(limite) {
  return many(
    `SELECT alvo.id
       FROM (
            SELECT wa_chat_id AS id FROM contacts WHERE wa_chat_id IS NOT NULL
            UNION
            SELECT DISTINCT author_id FROM messages WHERE author_id IS NOT NULL
       ) alvo
       LEFT JOIN avatars a ON a.wa_chat_id = alvo.id
      WHERE a.wa_chat_id IS NULL
         OR a.checked_at < now() - ($2 || ' days')::interval
      LIMIT $1`,
    [limite, VALIDADE_DIAS]
  );
}

/**
 * Grava o resultado da pergunta.
 *
 * `caminho === undefined` quer dizer "nao consegui agora" - mantem-se a foto
 * antiga e tenta-se outra vez em breve. Distinguir isto de `null` (a pessoa
 * nao tem foto) importa de duas maneiras: sem a diferenca, uma falha de rede
 * apagava a foto de toda a gente, e uma falha passageira calava a pessoa
 * pelos sete dias inteiros de validade.
 */
async function registar(id, caminho) {
  if (caminho === undefined) {
    // Recua o relogio para faltar so um dia - assim a linha nao bloqueia o
    // lote de hoje mas volta a ser tentada amanha, e nao daqui a uma semana.
    await query(
      `INSERT INTO avatars (wa_chat_id, media_url, checked_at)
       VALUES ($1, NULL, now() - (($2 - 1) || ' days')::interval)
       ON CONFLICT (wa_chat_id)
         DO UPDATE SET checked_at = now() - (($2 - 1) || ' days')::interval`,
      [id, VALIDADE_DIAS]
    );
    return;
  }

  const anterior = await one('SELECT media_url FROM avatars WHERE wa_chat_id = $1', [id]);
  await query(
    `INSERT INTO avatars (wa_chat_id, media_url, checked_at) VALUES ($1, $2, now())
     ON CONFLICT (wa_chat_id) DO UPDATE SET media_url = EXCLUDED.media_url, checked_at = now()`,
    [id, caminho]
  );

  // A imagem antiga nao serve mais a ninguem - sem isto o disco so cresce.
  if (anterior?.media_url && anterior.media_url !== caminho) {
    mediaService.apagar(anterior.media_url);
  }
}

async function sincronizar({ forcar = false } = {}) {
  if (aCorrer) return { estado: 'ja-a-correr' };
  if (!forcar && Date.now() - ultimaPassagem < INTERVALO_MIN_MS) {
    return { estado: 'muito-cedo' };
  }

  const pendentes = await faltamFoto(POR_PASSAGEM);
  if (pendentes.length === 0) return { estado: 'nada-a-fazer' };

  aCorrer = true;
  ultimaPassagem = Date.now();

  let comFoto = 0;
  try {
    for (const { id } of pendentes) {
      let caminho;
      try {
        const url = await waha.profilePicture(id);
        // null = nao tem foto, e e uma resposta definitiva: grava-se como tal
        // para nao voltar a perguntar antes do prazo.
        caminho = url ? await mediaService.guardarLocalmente(url, 'image/jpeg') : null;
        if (caminho) comFoto += 1;
      } catch {
        // Pedido falhou - fica para a proxima passagem, com a foto atual.
        caminho = undefined;
      }

      await registar(id, caminho);
      await new Promise((r) => setTimeout(r, PAUSA_MS));
    }

    console.log(`[avatares] ${comFoto} com foto em ${pendentes.length} verificados`);
    return { estado: 'ok', comFoto, verificados: pendentes.length };
  } catch (err) {
    console.error('[avatares:falhou]', err.message);
    return { estado: 'erro', erro: err.message };
  } finally {
    aCorrer = false;
  }
}

/** Dispara sem esperar - para quem nao pode atrasar a resposta. */
function sincronizarEmSegundoPlano() {
  sincronizar().catch(() => {});
}

module.exports = { sincronizar, sincronizarEmSegundoPlano };
