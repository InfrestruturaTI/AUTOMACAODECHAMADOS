/**
 * Mapeia o group_id do WhatsApp (grupos "SUPORTE E TI") para a(s) loja(s)
 * que aquele grupo atende. A maioria dos grupos atende 1 loja so; os
 * grupos "CP/NZ" atendem DUAS lojas ao mesmo tempo (Caminito + Nazo do
 * mesmo local) - por isso `stores` e sempre uma lista, e pra esses toda
 * pausa/despausa/chamado e replicado pras duas lojas.
 *
 * `name` = texto usado no campo `store` de sales_pauses (pausas).
 * `clientId` = UUID da tabela `clients`, usado em tickets.client_id (chamados).
 *
 * Convencao observada nos nomes dos grupos: CP=Caminito, NZ/NAZO=Nazo,
 * CJ=Caju Limao (loja "Boteco Caju Limao"), ASN=Asa Norte, ASS=Asa Sul,
 * SIG=SIG, GYN=Goiania, ITAIM=Itaim.
 *
 * ATENCAO: "AC" foi assumido como "Aguas Claras" por eliminacao (ja existem
 * grupos proprios para ASN/ASS, entao AC e um terceiro local) - CONFIRMAR.
 */
const GROUP_INFO = {
  '120363426214294240@g.us': {
    // CP/NZ AC - SUPORTE E TI
    stores: [
      { name: 'Caminito Águas Claras', clientId: '94faa871-6526-42ab-83d4-f8efa3f96279' },
      { name: 'Nazo Águas Claras', clientId: '548d0aa1-d998-4791-ae49-e3db1937dd49' },
    ],
  },
  '120363423175872347@g.us': {
    // CP ASN - SUPORTE E TI
    stores: [{ name: 'Caminito Asa Norte', clientId: 'd6ce7e8d-6b71-4949-aaec-5bdab0460081' }],
  },
  '120363405161046156@g.us': {
    // SUPORTE E TI - NAZO SUL
    stores: [{ name: 'Nazo Asa Sul', clientId: 'f7098900-a0b4-47b1-b63b-fc6d31a1d73f' }],
  },
  '120363408560633233@g.us': {
    // CP ASS - SUPORTE TI
    stores: [{ name: 'Caminito Asa Sul', clientId: '8ad2bfe5-baa9-4387-acfa-e3d1637aec58' }],
  },
  '120363406851497488@g.us': {
    // CP/NZ SIG - SUPORTE E TI
    stores: [
      { name: 'Caminito SIG', clientId: '1629792a-0c5d-475a-9191-c0ce3840a0cc' },
      { name: 'Nazo SIG', clientId: 'fedff125-ac00-452d-8557-004df6801588' },
    ],
  },
  '120363406820480222@g.us': {
    // CJ ASN - SUPORTE E TI
    stores: [{ name: 'Boteco Caju Limão Asa Norte', clientId: 'a76dfc7f-3746-4ad6-8462-4f6ab26f770f' }],
  },
  '120363406011550758@g.us': {
    // NAZO GYN - SUPORTE E TI
    stores: [{ name: 'Nazo Goiânia', clientId: 'ece6d9f6-3c8b-4021-977c-6067a239d425' }],
  },
  '120363413707052584@g.us': {
    // NAZO BH - SUPORTE E TI
    stores: [{ name: 'Nazo BH', clientId: 'e9c7266b-c29e-4f2b-87cd-0864b0d69c0f' }],
  },
  '120363408285063413@g.us': {
    // CJ ITAIM - SUPORTE E TI
    stores: [{ name: 'Boteco Caju Limão Itaim SP', clientId: 'ad1541c8-eb37-42f9-948d-f5e5d66cecc1' }],
  },
  '120363405638506164@g.us': {
    // CJ SIG - SUPORTE E TI
    stores: [{ name: 'Boteco Caju Limão SIG', clientId: 'a149b228-3741-46c0-8ef0-b747cc91cd91' }],
  },
  '120363426360286481@g.us': {
    // RESPONSA - SUPORTE E TI
    stores: [{ name: 'Responsa', clientId: '5aba76c3-3ef2-4cae-afc4-9b09aee81dff' }],
  },

  // Grupos "FB0X - OPERACIONAL FB <UNIDADE>" da rede Fosters - diferente dos
  // outros grupos, aqui nao existe um grupo "SUPORTE E TI" separado: o
  // proprio grupo operacional e onde pausas/despausas/chamados sao pedidos.
  '120363422437023830@g.us': {
    // FB05 - OPERACIONAL FB ASA NORTE
    stores: [{ name: 'Fosters Asa Norte', clientId: '51c44cec-85cc-4fc4-9aab-ed455489b65e' }],
  },
  '120363424339619535@g.us': {
    // FB02 - OPERACIONAL FB BOSQUE
    stores: [{ name: 'Fosters Bosque', clientId: 'bfe54f82-f8de-46d8-85bf-646b1d5b19c8' }],
  },
  '120363422904190895@g.us': {
    // FB03 - OPERACIONAL FB ÁGUAS CLARAS
    stores: [{ name: 'Fosters Águas Claras', clientId: 'ee031bfb-7122-46d6-b301-0d63001bb4a6' }],
  },
  '556193140500-1607961517@g.us': {
    // FB01 - OPERACIONAL FB ASA SUL
    stores: [{ name: 'Fosters Asa Sul', clientId: 'bb0d3f07-8509-422f-b1bd-e24a3a77e7eb' }],
  },
  '120363404956901066@g.us': {
    // FB04 - OPERACIONAL FB SUDOESTE ("Sudoeste" = apelido do grupo SIG)
    stores: [{ name: 'Fosters SIG', clientId: '810fbf62-de36-4edf-b557-7f94c6e9a7ab' }],
  },
  '120363414415766547@g.us': {
    // FB06 - OPERACIONAL FB NOROESTE. Existe um grupo gêmeo quase identico
    // ("OPERACIONAL FB NOROESTE", sem o prefixo "FB06 -", criado 3 min depois
    // deste) que ficou de fora de proposito: esta aqui e quem tem mensagem de
    // hoje (inclusive o aviso automatico de encerramento do suporte) - o outro
    // esta mudo desde 18/11, so com uma midia solta. Se um dia o atendimento
    // sumir deste grupo, o primeiro lugar a checar e se a loja trocou pro
    // grupo gemeo.
    stores: [{ name: 'Fosters Noroeste', clientId: '40575c65-e7bf-4251-9aad-6e299cf90310' }],
  },
  '120363431744763723@g.us': {
    // FB07 - OPERACIONAL FB GUARA. Loja nova (cliente criado em 10/12/2026).
    // Mesmo padrao do FB06: existem DOIS grupos gemeos "OPERACIONAL FB GUARA"
    // sem o prefixo "FB 07 -" (um mudo desde 18/11, outro sem nenhuma mensagem)
    // - fora de proposito. Este aqui e o unico com mensagem de hoje.
    stores: [{ name: 'Fosters Guará', clientId: '8734d1ba-797b-4a2f-a15b-d8040d1635b5' }],
  },

  // Grupo de teste usado durante o desenvolvimento desta automacao.
  '120363428396669899@g.us': {
    stores: [{ name: 'Loja Teste (grupo aiin)', clientId: null }],
  },
};

function getStoresForGroup(groupId) {
  return GROUP_INFO[groupId]?.stores ?? [];
}

/**
 * Caminho inverso do GROUP_INFO: de um `clientId` (o que o chamado tem) pro
 * grupo do WhatsApp daquela loja (o que precisa pra ler a conversa real - ver
 * suggestResolution.js). Grupo "CP/NZ" que atende duas lojas devolve o MESMO
 * grupo pras duas - a conversa la dentro pode ter as duas misturadas, e isso
 * e limite de dado, nao bug desta funcao.
 */
function getGroupIdForClient(clientId) {
  if (!clientId) return null;
  const entry = Object.entries(GROUP_INFO).find(([, info]) => info.stores.some((s) => s.clientId === clientId));
  return entry?.[0] ?? null;
}

module.exports = { GROUP_INFO, getStoresForGroup, getGroupIdForClient };
