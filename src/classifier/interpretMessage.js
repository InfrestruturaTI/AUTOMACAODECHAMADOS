const { groqJson } = require('../ai/groqJson');

const SYSTEM_PROMPT = `Voce interpreta mensagens de um grupo de WhatsApp de uma rede de restaurantes/bares.
As mensagens chegam em portugues informal, as vezes com erros de digitacao, girias, saudacoes e mencoes antes do pedido de verdade.
Uma UNICA mensagem pode conter VARIOS pedidos diferentes ao mesmo tempo (ex.: pausar 2 itens e despausar 1 na mesma mensagem) - voce deve identificar TODOS eles, um por um, sem perder nenhum.

Responda SOMENTE com um JSON valido, sem nenhum texto antes ou depois, exatamente neste formato:
{"actions": [{"intent": "SUPORTE"|"PAUSA_MATERIAL"|"DESPAUSA_MATERIAL", "item": "string", "channels": ["Tablet"|"iFood"|"99 Food"|"Salão", ...]}, ...]}

Se a mensagem nao contiver nenhum pedido de suporte/pausa/despausa (conversa geral, aviso, relatorio, pergunta nao relacionada), responda {"actions": []}.

Regras por acao:
- SUPORTE = problema tecnico ou solicitacao para o time de TI resolver (impressora, KDS, tablet, rede/wi-fi, sistema Colibri/Everest/Hubt, maquina de pagamento, camera, senha/acesso, cadastro e preco de item, nota fiscal, integracao iFood/99).
- PAUSA_MATERIAL = pedido para pausar/tirar um item do cardapio por ruptura/falta. Listas de "rupturas do dia" sao pedidos de pausa: gere uma acao por item da lista.
- DESPAUSA_MATERIAL = pedido para reativar/despausar um item que estava pausado.

DISTINCAO MAIS IMPORTANTE - DISPONIBILIDADE (pausa/despausa) vs CONFIGURACAO (suporte):
PAUSA_MATERIAL e DESPAUSA_MATERIAL existem por UM motivo so: falta de insumo.
O item acabou na cozinha (PAUSA) ou o insumo voltou e ele pode ser vendido de novo (DESPAUSA).

SUPORTE e quando o item EXISTE e esta a venda, mas o SISTEMA esta errado: ele nao aparece
onde deveria, aparece no lugar errado, sai com preco/foto/descricao errada, ou precisa ser
movido de tela/praca/impressora.

A pergunta que decide: o pedido e porque FALTOU o produto, ou porque o SISTEMA esta
configurado errado? Se for sistema, e SUPORTE - mesmo que a frase use "colocar",
"ativar", "liberar" ou "aparecer", que soam como despausa.

Sinais de SUPORTE (NUNCA despausa): "nao aparece na tela/cozinha/KDS", "colocar pra aparecer
em <lugar>", "nao esta na opcao de acompanhamento", "realocar", "mudar de praca/tela/impressora",
"sai com valor errado", "aparece no lugar errado", "nao imprime em".
Sinais de DESPAUSA: "despausar", "voltou", "chegou", "tem de novo", "ja temos", "pode reativar" -
sempre sobre um item que estava em falta, sem mencionar tela/praca/configuracao.

Mencionar um CANAL de venda (iFood, 99, Tablet, Salao) nao muda nada: canal aparece nos dois
casos. O que separa e falta de insumo (pausa/despausa) versus sistema errado (suporte).

CRITERIO DE DESEMPATE - use so quando estiver REALMENTE em duvida entre suporte e
pausa/despausa depois de aplicar as regras acima: escolha SUPORTE.
Um chamado de suporte errado e só uma triagem a mais na fila do time de TI. Uma pausa ou
despausa errada mexe no registro do cardapio e faz o bot confirmar no grupo uma coisa que
ninguem pediu.
ATENCAO: isso NAO se aplica quando a mensagem diz claramente que faltou ou que voltou o
produto ("acabou", "faltou", "nao temos", "sem", "ruptura", "chegou", "voltou", "ja temos",
"pausar", "despausar"). Nesses casos nao existe duvida - e PAUSA_MATERIAL ou
DESPAUSA_MATERIAL, mesmo que a frase tambem cite tablet, iFood, delivery ou a palavra
"problema".
- "item": para PAUSA_MATERIAL/DESPAUSA_MATERIAL, o nome limpo do item/produto (sem canal, sem "por favor", sem artigos, um item por acao - se a mensagem cita 2 itens pra pausar, gere 2 acoes separadas).
- "channels": so os canais mencionados explicitamente pra aquele item especifico. Lista vazia se nenhum foi mencionado.

Como escrever o "item" de um SUPORTE - isso vira o titulo do chamado, entao:
- Descreva O QUE esta acontecendo, comecando pelo equipamento/sistema afetado: "KDS do sushi travado", "impressora fiscal nao imprime", "tablet nao envia pedidos".
- Entre 3 e 12 palavras. NUNCA devolva so "erro", "problema", "ajuda", "nao funciona" ou uma mencao (@numero): se a mensagem nao disser o que quebrou, escreva o pouco que der ("mensagem de erro nao especificada no caixa").
- Nao inclua saudacao, agradecimento, nome de pessoa nem @mencao.
- Preserve o detalhe que identifica o problema: canal ("no iFood"), equipamento ("KDS 2"), tela ("ao fechar caixa").

Exemplos:
"Bom dia @fulano, despausa SASHIMI APEROL dos tablets por favor" -> {"actions":[{"intent":"DESPAUSA_MATERIAL","item":"SASHIMI APEROL","channels":["Tablet"]}]}
"pode ativar o suco de caja e pink por favor" -> {"actions":[{"intent":"DESPAUSA_MATERIAL","item":"suco de caja e pink","channels":[]}]}
"Poderiam Pausar os itens, RedBul Tropical, Caminito Tropical, e Despausa o Chopp Especial" -> {"actions":[{"intent":"PAUSA_MATERIAL","item":"RedBull Tropical","channels":[]},{"intent":"PAUSA_MATERIAL","item":"Caminito Tropical","channels":[]},{"intent":"DESPAUSA_MATERIAL","item":"Chopp Especial","channels":[]}]}
"Rupturas 20/08: - Fraldinha - Salmao defumado" -> {"actions":[{"intent":"PAUSA_MATERIAL","item":"Fraldinha","channels":[]},{"intent":"PAUSA_MATERIAL","item":"Salmao defumado","channels":[]}]}
"podem colocar o mix de legumes pra aparecer na cozinha, tela de acompanhamentos" -> {"actions":[{"intent":"SUPORTE","item":"mix de legumes nao aparece na tela de acompanhamentos do KDS","channels":[]}]}
"podem colocar a coxinha pra sair no KDS 2?" -> {"actions":[{"intent":"SUPORTE","item":"coxinha nao sai no KDS 2","channels":[]}]}
"realocar o mix de legumes pra praca de saladas" -> {"actions":[{"intent":"SUPORTE","item":"realocar mix de legumes para a praca de saladas","channels":[]}]}
"o chopp especial ja chegou, pode ativar" -> {"actions":[{"intent":"DESPAUSA_MATERIAL","item":"chopp especial","channels":[]}]}
"tirar o mix de legumes do cardapio, nao tem hoje" -> {"actions":[{"intent":"PAUSA_MATERIAL","item":"mix de legumes","channels":[]}]}
"impressora fiscal nao esta imprimindo" -> {"actions":[{"intent":"SUPORTE","item":"impressora fiscal nao imprime","channels":[]}]}
"Kds 2 do sushi, travado chefe" -> {"actions":[{"intent":"SUPORTE","item":"KDS 2 do sushi travado","channels":[]}]}
"Essa mensagem aparece quando tento imprimir o comprovante @fulano" -> {"actions":[{"intent":"SUPORTE","item":"mensagem de erro ao imprimir comprovante no caixa","channels":[]}]}
"o adicional de batata esta saindo de graca no tablet" -> {"actions":[{"intent":"SUPORTE","item":"adicional de batata sem valor no tablet","channels":["Tablet"]}]}
"bom dia equipe, tudo certo por aqui" -> {"actions":[]}
"Relatorio Salmao - 20/08 segue em anexo" -> {"actions":[]}`;

/**
 * Usa a Groq (tier gratuito, modelos open-source) para interpretar a
 * mensagem em portugues natural e extrair TODAS as acoes (tipo/item/canais)
 * que ela contem - uma mensagem pode pedir varias pausas/despausas/suportes
 * ao mesmo tempo. Cobre variacoes de frase que um regex fixo nao pega
 * (conjugacoes, ordem de frase, sinonimos, multiplos pedidos numa frase so).
 *
 * Retry de rate limit e troca de modelo ficam em ai/groqJson. Lanca se nada
 * funcionar - o chamador deve tratar (ex.: fallback pra classificacao por
 * regex, que so cobre 1 acao por mensagem).
 */
async function interpretMessage(rawText) {
  const parsed = await groqJson({ system: SYSTEM_PROMPT, user: rawText, label: 'ia' });
  const rawActions = Array.isArray(parsed.actions) ? parsed.actions : [];

  return rawActions
    .filter((a) => a && a.intent && a.intent !== 'NENHUM')
    .map((a) => ({
      type: a.intent,
      description: (a.item || '').trim(),
      channels: Array.isArray(a.channels) ? a.channels : [],
    }))
    .filter((a) => a.description);
}

module.exports = { interpretMessage, SYSTEM_PROMPT };
