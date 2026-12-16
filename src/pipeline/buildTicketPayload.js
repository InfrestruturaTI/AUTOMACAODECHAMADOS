/**
 * Junta o resultado da extracao (waha/extractPayload) com o resultado da
 * classificacao (classifier/classifyMessage) no JSON intermediario padrao
 * que sera consumido pela FASE 2 (envio ao sistema de chamados).
 */
function buildTicketPayload(extracted, classification, clientId) {
  return {
    ticket: {
      type: classification.type, // SUPORTE | PAUSA_MATERIAL | DESPAUSA_MATERIAL
      requester: {
        phone: extracted.phone,
        waId: extracted.waId,
        name: extracted.requesterName,
      },
      message: {
        id: extracted.messageId,
        timestamp: extracted.timestamp,
        rawText: extracted.rawText,
        description: classification.description,
      },
      metadata: {
        source: 'whatsapp-waha',
        session: extracted.session,
        groupId: extracted.waId,
        clientId: clientId ?? null,
        receivedAt: new Date().toISOString(),
      },
    },
  };
}

module.exports = { buildTicketPayload };
