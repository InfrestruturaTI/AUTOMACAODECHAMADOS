/**
 * Copiar imagem para a area de transferencia, como no WhatsApp.
 *
 * Duas armadilhas que obrigam este ficheiro a existir:
 *
 * 1. A area de transferencia so aceita PNG de forma fiavel. As fotos que
 *    chegam do WhatsApp sao JPEG, entao e preciso passar por um `canvas` -
 *    escrever o blob JPEG direto falha em silencio no Chrome.
 *
 * 2. No Safari, o `write` tem de acontecer no mesmo gesto do utilizador. Se
 *    esperarmos o `fetch` com `await` ANTES de chamar `write`, o gesto ja
 *    expirou e a copia e recusada. Por isso passa-se a PROMESSA do blob ao
 *    `ClipboardItem` em vez do blob pronto - a API aceita e trata disso.
 */

/** Redesenha num canvas para sair PNG, seja qual for o formato de origem. */
function paraPng(blob) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();

    img.onload = () => {
      URL.revokeObjectURL(url);
      const canvas = document.createElement('canvas');
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      canvas.getContext('2d').drawImage(img, 0, 0);
      canvas.toBlob((png) => {
        if (png) resolve(png);
        else reject(new Error('não consegui converter a imagem'));
      }, 'image/png');
    };

    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('não consegui carregar a imagem'));
    };

    img.src = url;
  });
}

async function carregarComoPng(url) {
  const resposta = await fetch(url);
  if (!resposta.ok) throw new Error('não consegui baixar a imagem');
  const blob = await resposta.blob();
  return blob.type === 'image/png' ? blob : paraPng(blob);
}

export function podeCopiarImagem() {
  return typeof ClipboardItem !== 'undefined' && Boolean(navigator.clipboard?.write);
}

/**
 * Lanca com uma mensagem legivel - quem chama mostra-a ao atendente.
 *
 * O caso mais comum de falha nao e bug: a area de transferencia exige contexto
 * seguro, entao abrir o painel por `http://<ip-da-rede>` nao deixa copiar.
 * Por `localhost` ou pelo endereco HTTPS do tunel funciona.
 */
export async function copiarImagem(url) {
  if (!podeCopiarImagem()) {
    throw new Error('Copiar imagem exige HTTPS ou localhost neste navegador.');
  }
  await navigator.clipboard.write([new ClipboardItem({ 'image/png': carregarComoPng(url) })]);
}
