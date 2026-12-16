const { GROUP_INFO } = require('../config/storeMapping');

/**
 * Apelidos de loja usados nas mensagens de contagem de tablets.
 *
 * As lojas mandam a contagem no formato que o proprio lembrete pede
 * ("Nome da Loja: Quantidade"), mas "Nome da Loja" na pratica e a sigla interna
 * - e cada pessoa escreve de um jeito: "CP AS", "CPAS", "CP ASS", "Caminito
 * sul". Por isso a lista e generosa: e mais barato reconhecer uma grafia a mais
 * do que perder a contagem do dia.
 *
 * `name` casa com o `name` de storeMapping.js - e a chave que amarra contagem,
 * pausa e chamado na mesma loja.
 */
const STORES = [
  { name: 'Caminito Águas Claras', sigla: 'CP AC', marca: 'CAMINITO', aliases: ['CP AC', 'CPAC', 'CAMINITO AC', 'CAMINITO AGUAS CLARAS', 'CAMINITO AGUAS', 'CP AGUAS CLARAS'] },
  { name: 'Caminito Asa Norte', sigla: 'CP ASN', marca: 'CAMINITO', aliases: ['CP ASN', 'CPASN', 'CP AN', 'CAMINITO ASN', 'CAMINITO ASA NORTE', 'CAMINITO NORTE'] },
  { name: 'Caminito Asa Sul', sigla: 'CP AS', marca: 'CAMINITO', aliases: ['CP ASS', 'CPASS', 'CP AS', 'CPAS', 'CAMINITO ASS', 'CAMINITO ASA SUL', 'CAMINITO SUL'] },
  { name: 'Caminito SIG', sigla: 'CP SIG', marca: 'CAMINITO', aliases: ['CP SIG', 'CPSIG', 'CP SG', 'CPSG', 'CAMINITO SIG', 'CAMINITO SUDOESTE', 'CAMINITO PARRILLA SUDOESTE', 'CP SUDOESTE'] },
  { name: 'Nazo Águas Claras', sigla: 'NZ AC', marca: 'NAZO', aliases: ['NZ AC', 'NZAC', 'NAZO AC', 'NAZO AGUAS CLARAS', 'NAZO AGUAS'] },
  { name: 'Nazo Asa Sul', sigla: 'NZ AS', marca: 'NAZO', aliases: ['NZ ASS', 'NZASS', 'NZ AS', 'NZAS', 'NAZO ASS', 'NAZO ASA SUL', 'NAZO SUL'] },
  { name: 'Nazo SIG', sigla: 'NZ SIG', marca: 'NAZO', aliases: ['NZ SIG', 'NZSIG', 'NZ SG', 'NZSG', 'NAZO SIG', 'NAZO SUDOESTE'] },
  { name: 'Nazo Goiânia', sigla: 'NZ GYN', marca: 'NAZO', aliases: ['NZ GYN', 'NZGYN', 'NZ GO', 'NZGO', 'NAZO GYN', 'NAZO GOIANIA', 'NAZO GO'] },
  { name: 'Responsa', sigla: 'RESPONSA', marca: 'RESPONSA', aliases: ['RESPONSA'] },
  // "Foster" sem o S aparece tanto quanto "Fosters" nas mensagens das lojas -
  // foi assim que "Foster Asa Sul: 13 unidades" deixou de ser reconhecido.
  { name: 'Fosters Asa Sul', sigla: 'FB01', marca: 'FOSTERS', aliases: ['FB01', 'FB 01', 'FB1', 'FBAS', 'FB AS', 'FOSTERS ASA SUL', 'FOSTER ASA SUL', 'FOSTERS SUL', 'FOSTER SUL'] },
  { name: 'Fosters Bosque', sigla: 'FB02', marca: 'FOSTERS', aliases: ['FB02', 'FB 02', 'FB2', 'FBBOSQUE', 'FB BOSQUE', 'FOSTERS BOSQUE', 'FOSTER BOSQUE'] },
  { name: 'Fosters Águas Claras', sigla: 'FB03', marca: 'FOSTERS', aliases: ['FB03', 'FB 03', 'FB3', 'FBAC', 'FB AC', 'FOSTERS AGUAS CLARAS', 'FOSTER AGUAS CLARAS', 'FOSTERS AGUAS', 'FOSTER AGUAS'] },
  { name: 'Fosters SIG', sigla: 'FB04', marca: 'FOSTERS', aliases: ['FB04', 'FB 04', 'FB4', 'FBSG', 'FB SG', 'FOSTERS SIG', 'FOSTER SIG', 'FOSTERS SUDOESTE', 'FOSTER SUDOESTE'] },
  { name: 'Fosters Asa Norte', sigla: 'FB05', marca: 'FOSTERS', aliases: ['FB05', 'FB 05', 'FB5', 'FBAN', 'FB AN', 'FOSTERS ASA NORTE', 'FOSTER ASA NORTE', 'FOSTERS NORTE', 'FOSTER NORTE'] },
  { name: 'Fosters Noroeste', sigla: 'FB06', marca: 'FOSTERS', aliases: ['FB06', 'FB 06', 'FB6', 'FBNO', 'FB NO', 'FOSTERS NOROESTE', 'FOSTER NOROESTE'] },
  { name: 'Fosters Guará', sigla: 'FB07', marca: 'FOSTERS', aliases: ['FB07', 'FB 07', 'FB7', 'FBGU', 'FB GU', 'FOSTERS GUARA', 'FOSTER GUARA'] },
];

/**
 * Lojas que NAO entram na contagem: as unidades Caju Limao nao usam tablet.
 *
 * Ficam aqui em vez de simplesmente sumirem da lista porque a ausencia
 * precisa ser ativa: sem isso, "CJ SIG: 12" escrito num grupo de uma loja so
 * cairia na regra "grupo de uma loja resolve sem apelido" e viraria contagem
 * da loja errada. Reconhecer e descartar e mais seguro que nao reconhecer.
 */
const LOJAS_SEM_TABLET = [
  { name: 'Boteco Caju Limão Asa Norte', sigla: 'CJ ASN', aliases: ['CJ ASN', 'CJASN', 'CJ AN', 'CAJU ASN', 'CAJU ASA NORTE', 'CAJU LIMAO ASA NORTE', 'CAJU NORTE'] },
  { name: 'Boteco Caju Limão SIG', sigla: 'CJ SIG', aliases: ['CJ SIG', 'CJSIG', 'CJ SG', 'CAJU SIG', 'CAJU SUDOESTE', 'CAJU LIMAO SIG'] },
  { name: 'Boteco Caju Limão Itaim SP', sigla: 'CJ ITAIM', aliases: ['CJ ITAIM', 'CJITAIM', 'CAJU ITAIM', 'CAJU LIMAO ITAIM', 'ITAIM'] },
  { name: 'Boteco Caju Limão (geral)', sigla: 'CJ', aliases: ['CAJU LIMAO', 'CAJU', 'CJ', 'BOTECO'] },
];

// Marca isolada ("Caminito 26 tablets"): sozinha nao diz a unidade, mas dentro
// do grupo da loja diz - o grupo ja restringe o local.
const MARCAS = {
  CAMINITO: 'CAMINITO',
  CP: 'CAMINITO',
  NAZO: 'NAZO',
  NZ: 'NAZO',
  FOSTERS: 'FOSTERS',
  FOSTER: 'FOSTERS',
  FB: 'FOSTERS',
  RESPONSA: 'RESPONSA',
};

/** Caixa alta, sem acento, sem pontuacao, espacos colapsados. */
function normalize(text) {
  return String(text ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9/+]+/g, ' ')
    .trim();
}

// Aliases do mais longo pro mais curto: "CP ASN" tem que ser testado antes de
// "CP AS", senao "CP ASN: 61" viraria Caminito Asa Sul com um "N" sobrando.
const ALIAS_INDEX = STORES.flatMap((store) => store.aliases.map((alias) => ({ alias: normalize(alias), store })))
  .sort((a, b) => b.alias.length - a.alias.length);

const MARCA_INDEX = Object.entries(MARCAS)
  .map(([token, marca]) => ({ token: normalize(token), marca }))
  .sort((a, b) => b.token.length - a.token.length);

const IGNORADO_INDEX = LOJAS_SEM_TABLET.flatMap((loja) =>
  loja.aliases.map((alias) => ({ alias: normalize(alias), loja }))
).sort((a, b) => b.alias.length - a.alias.length);

function escapeRegex(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Acha o apelido de loja dentro de um texto ja normalizado.
 * Devolve a loja e o pedaco de texto que casou (quem chama usa pra saber onde
 * o numero comeca).
 */
function matchAlias(normalized) {
  for (const { alias, store } of ALIAS_INDEX) {
    const re = new RegExp(`(^|[^A-Z0-9])${escapeRegex(alias)}([^A-Z0-9]|$)`);
    if (re.test(normalized)) return { store, alias };
  }
  return null;
}

function matchMarca(normalized) {
  for (const { token, marca } of MARCA_INDEX) {
    const re = new RegExp(`(^|[^A-Z0-9])${escapeRegex(token)}([^A-Z0-9]|$)`);
    if (re.test(normalized)) return marca;
  }
  return null;
}

/**
 * Marca quando o texto e SO a marca ("NZ", "Caminito") - nada em volta.
 *
 * Diferente do matchMarca, que acha a marca no meio de qualquer frase: numa
 * mensagem de contagem o rotulo tem que ser o nome da loja e mais nada, senao
 * "Caipi caju vodka, valor correto 34,90" viraria "Caju = 90".
 */
function marcaExata(texto) {
  const norm = normalize(texto);
  return MARCA_INDEX.find(({ token }) => token === norm)?.marca ?? null;
}

/** Loja que nao usa tablet, se o texto citar uma. */
function matchIgnorado(normalized) {
  for (const { alias, loja } of IGNORADO_INDEX) {
    const re = new RegExp(`(^|[^A-Z0-9])${escapeRegex(alias)}([^A-Z0-9]|$)`);
    if (re.test(normalized)) return loja;
  }
  return null;
}

/** Loja pelo `name` exato de storeMapping.js. */
function findByName(name) {
  return STORES.find((s) => s.name === name) ?? null;
}

/**
 * Lojas que um grupo atende, deduzidas do NOME do grupo.
 *
 * Os grupos onde a contagem chega ("CP ASS - CAIXA...", "NAZO GYN - QUADRO
 * OPERACIONAL", "FB03 - OPERACIONAL FB AGUAS CLARAS") nao estao no
 * storeMapping - ele so conhece os "SUPORTE E TI". Como o nome do grupo segue a
 * mesma convencao de sigla, da pra resolver por ele, e o mapeamento explicito
 * ganha quando existe.
 *
 * "CP/NZ AC" e o caso de dois: um grupo, duas lojas do mesmo endereco.
 */
function storesForGroup(groupId, groupName) {
  const norm = normalize(groupName);

  // Grupo de loja que nao usa tablet sai fora: nao recebe lembrete e nem entra
  // na varredura. Testado antes de tudo pra "CJ ASN - SUPORTE E TI" nao ter
  // nenhuma chance de casar com outra coisa.
  const prefixoDoNome = norm.split(/\s[-–]\s|,/)[0].trim();
  if (matchIgnorado(prefixoDoNome) || matchIgnorado(norm)) return [];

  const mapped = GROUP_INFO[groupId]?.stores ?? [];
  const doMapa = mapped.map((s) => findByName(s.name)).filter(Boolean);
  if (doMapa.length > 0) return doMapa;

  // O nome da loja vem antes do primeiro "-": "CP ASS - CAIXA, CANCELAMENTOS".
  const prefixo = prefixoDoNome;

  // "CP/NZ AC" e "CP/NZ SIG": duas marcas dividindo a mesma unidade.
  const duplo = prefixo.match(/^([A-Z]{2})\s*\/\s*([A-Z]{2})\s+(.+)$/);
  if (duplo) {
    const [, m1, m2, unidade] = duplo;
    return [m1, m2]
      .map((sigla) => matchAlias(`${sigla} ${unidade}`)?.store)
      .filter(Boolean);
  }

  const direto = matchAlias(prefixo) ?? matchAlias(norm);
  return direto ? [direto.store] : [];
}

/**
 * Decide de qual loja e uma contagem.
 *
 * Ordem: apelido completo no texto > marca no texto + lojas do grupo > grupo de
 * uma loja so. E essa ordem porque o texto e sempre mais especifico que o
 * grupo: em "CP/NZ AC" chegam as duas contagens, e so o "CP"/"NZ" da mensagem
 * separa uma da outra.
 */
function resolveStore(texto, lojasDoGrupo = []) {
  const norm = normalize(texto);

  // A mensagem nomeia uma loja que nao usa tablet: descarta em vez de deixar
  // cair na regra do grupo, que atribuiria o numero a loja vizinha.
  if (matchIgnorado(norm)) return null;

  const porAlias = matchAlias(norm);
  if (porAlias) return { store: porAlias.store, via: 'apelido' };

  const marca = matchMarca(norm);
  if (marca) {
    const candidatas = lojasDoGrupo.filter((s) => s.marca === marca);
    if (candidatas.length === 1) return { store: candidatas[0], via: 'marca+grupo' };
  }

  if (lojasDoGrupo.length === 1) return { store: lojasDoGrupo[0], via: 'grupo' };

  return null;
}

module.exports = {
  STORES,
  LOJAS_SEM_TABLET,
  normalize,
  matchAlias,
  matchMarca,
  marcaExata,
  resolveStore,
  storesForGroup,
  findByName,
};
