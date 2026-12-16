const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const axios = require('axios');
const config = require('../config');

/**
 * Traz a midia recebida para o nosso disco.
 *
 * O WAHA devolve um endereco tipo http://localhost:3000/api/files/... que so
 * existe DENTRO da maquina e so enquanto ele quiser guardar o ficheiro.
 * Guardar esse endereco no historico dava dois problemas:
 *
 *   1. Quem abre o painel de fora (pelo tunel) nunca conseguia ver a imagem;
 *   2. Quando o WAHA limpa os ficheiros, o historico perde os anexos.
 *
 * Por isso copiamos o ficheiro para /app/media e guardamos um caminho nosso.
 * Se a copia falhar, fica o endereco original - meia midia e melhor que
 * mensagem sem registo nenhum.
 */

// Extensoes dos tipos que o WhatsApp realmente manda.
const EXTENSAO = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/gif': '.gif',
  'audio/ogg': '.ogg',
  'audio/ogg; codecs=opus': '.ogg',
  'audio/mpeg': '.mp3',
  'audio/mp4': '.m4a',
  'audio/amr': '.amr',
  'video/mp4': '.mp4',
  'application/pdf': '.pdf',
};

const TAMANHO_MAXIMO = 64 * 1024 * 1024;

function extensaoDe(mimetype, urlOriginal) {
  const limpo = String(mimetype ?? '').split(';')[0].trim();
  if (EXTENSAO[limpo]) return EXTENSAO[limpo];
  const daUrl = path.extname(new URL(urlOriginal, 'http://x').pathname);
  return /^\.[a-z0-9]{2,5}$/i.test(daUrl) ? daUrl.toLowerCase() : '.bin';
}

/**
 * Troca o host do endereco da midia pelo host do WAHA configurado.
 *
 * O WAHA anuncia os ficheiros como "http://localhost:3000/api/files/..."
 * porque e assim que ELE se ve. Dentro do container da API, "localhost" e a
 * propria API - baixar dali dava ECONNREFUSED e todas as imagens e audios
 * ficavam quebrados. O caminho e mantido; so a origem muda.
 *
 * SO para o que o WAHA anuncia como dele. Nem toda a midia passa por la: a
 * foto de perfil vem direta da CDN do WhatsApp, e reescrever o host dessa
 * mandava-nos buscar a imagem ao servidor errado - resultado, toda a gente
 * sem foto e nenhum erro obvio a dizer porque.
 */
function doWaha(url) {
  try {
    return /^(localhost|127\.0\.0\.1|\[::1\])$/i.test(new URL(url).hostname);
  } catch {
    return false;
  }
}

function alcancavelDaqui(url) {
  if (!doWaha(url)) return url;
  try {
    const base = new URL(config.waha.baseUrl);
    const alvo = new URL(url);
    alvo.protocol = base.protocol;
    alvo.hostname = base.hostname;
    alvo.port = base.port;
    return alvo.toString();
  } catch {
    return url;
  }
}

/**
 * Devolve o caminho RELATIVO ("/media/xxx.jpg") para gravar na mensagem.
 * Relativo de proposito: o endereco da API muda (localhost, tunel, dominio) e
 * o cliente monta o absoluto na hora de mostrar.
 */
async function guardarLocalmente(urlOriginal, mimetype) {
  fs.mkdirSync(config.mediaDir, { recursive: true });

  const nome = `${crypto.randomUUID()}${extensaoDe(mimetype, urlOriginal)}`;
  const destino = path.join(config.mediaDir, nome);

  const resposta = await axios.get(alcancavelDaqui(urlOriginal), {
    responseType: 'arraybuffer',
    timeout: 60000,
    maxContentLength: TAMANHO_MAXIMO,
    // A midia do WAHA exige a mesma chave da API - e so ele: a chave nao tem
    // nada que fazer num pedido a CDN do WhatsApp.
    headers:
      config.waha.apiKey && doWaha(urlOriginal) ? { 'X-Api-Key': config.waha.apiKey } : {},
  });

  fs.writeFileSync(destino, resposta.data);
  return `/media/${nome}`;
}

/**
 * Nunca lanca: o anexo e importante, mas nao a ponto de impedir a mensagem de
 * ser gravada. Em caso de falha devolve o endereco original.
 */
async function trazerParaCa(media) {
  if (!media?.url) return media;

  try {
    return { ...media, url: await guardarLocalmente(media.url, media.mimetype) };
  } catch (err) {
    console.warn('[media:download-falhou]', media.url, err.message);
    return media;
  }
}

/**
 * Resgata a midia das mensagens que ficaram com o endereco externo gravado -
 * seja de antes desta funcionalidade existir, seja de quando o download
 * falhava. Sem isto o historico fica cheio de imagem quebrada para sempre.
 *
 * Corre em serie de proposito: e uma tarefa de fundo, nao vale sufocar o
 * WAHA que esta a atender mensagens ao vivo.
 */
async function resgatarPendentes({ limite = 200 } = {}) {
  const { many, query } = require('../db/pool');

  const pendentes = await many(
    `SELECT id, media_url, media_mimetype
       FROM messages
      WHERE media_url LIKE 'http%'
      ORDER BY created_at DESC
      LIMIT $1`,
    [limite]
  );

  let resgatadas = 0;
  for (const m of pendentes) {
    try {
      const caminho = await guardarLocalmente(m.media_url, m.media_mimetype);
      await query('UPDATE messages SET media_url = $2 WHERE id = $1', [m.id, caminho]);
      resgatadas += 1;
    } catch (err) {
      // Ficheiro ja apagado no WAHA - nao ha o que fazer, segue para o proximo.
      console.warn('[media:resgate-falhou]', m.id, err.message);
    }
  }

  console.log(`[media] resgatadas ${resgatadas}/${pendentes.length}`);
  return { resgatadas, total: pendentes.length };
}

/**
 * Apaga um ficheiro nosso. Usado ao trocar a foto de perfil de alguem - sem
 * isto cada atualizacao deixava a imagem antiga no disco para sempre.
 * Nunca lanca: ficheiro que ja nao existe nao e problema de ninguem.
 */
function apagar(caminho) {
  if (typeof caminho !== 'string' || !caminho.startsWith('/media/')) return;
  try {
    fs.unlinkSync(path.join(config.mediaDir, path.basename(caminho)));
  } catch {
    // Ja tinha sido apagado, ou nunca chegou a existir.
  }
}

module.exports = { trazerParaCa, resgatarPendentes, guardarLocalmente, apagar };
