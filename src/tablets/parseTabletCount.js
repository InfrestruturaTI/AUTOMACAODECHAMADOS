const { normalize, matchAlias, marcaExata } = require('./storeAliases');

// Teto de sanidade. A maior loja da rede tem 84 tablets; 300 ja e absurdo e
// qualquer numero acima disso e outra coisa (mesa, comanda, valor, data).
const QTD_MAXIMA = 300;

// Palavras que provam que a mensagem NAO e contagem de tablets. Os mesmos
// grupos de caixa recebem vale, desconto, comanda e contagem de chopp - tudo
// no formato "algo: numero", que e exatamente o formato da contagem.
const ASSUNTO_ALHEIO =
  /\b(desconto|descontos|ficha|chopp|barril|barris|comanda|comandas|venda|vendas|encerradas|mesa|vale|cancelament\w*|fritadeira|oleo|escala|checklist|ifood|99food|pix|troco|sangria|R\$|reais)\b/i;

// A propria mensagem de lembrete traz "Exemplo: NZ AS: 22". Se ela entrasse na
// extracao, TODA loja apareceria com 22 tablets - o numero do exemplo viraria a
// contagem oficial de quem nao respondeu.
const LINHA_EXEMPLO = /\b(exemplo|formato|modelo)\b/i;

/**
 * Palavras de enfeite que a loja poe em volta do nome no rotulo ("Segue a
 * contagem de tablets da loja CP AS: 57"). Tiradas essas, o que sobra tem que
 * ser exatamente o nome da loja - e assim que uma frase qualquer terminada em
 * numero deixa de virar contagem.
 */
// "HOJE" saiu da lista: com ela, "NAZO GYN HOJE - 99" virava contagem de 99
// tablets (o rotulo limpo dava exatamente o apelido da loja). O formato pedido
// e "Nome da Loja: Quantidade" - nao tem "hoje" no meio.
const RUIDO_ROTULO =
  /\b(CONTAGEM|CONTAGENS|TABLETS?|TABLETES?|SEGUE|SEGUEM|BOM|BOA|DIA|TARDE|NOITE|LOJA|UNIDADE|ATUALIZADA|ATUALIZADO|DE|DA|DO|DAS|DOS|E|O|A)\b/g;

function rotuloLimpo(normalizado) {
  return normalizado.replace(RUIDO_ROTULO, ' ').replace(/\s+/g, ' ').trim();
}

const PALAVRA_TABLET = /\btablet\w*|\btablete\w*/i;
const PALAVRA_CONTAGEM = /\bcontagem\b|\bcontando\b|\bcontei\b/i;

// Nos grupos de suporte, "tablet" + numero quase sempre e relato de defeito
// ("2 tablets estao com esse problema"), nao contagem. Sem este corte, todo
// chamado de tablet viraria inventario - e o numero de tablets com defeito
// entraria no lugar do total da loja.
const RELATO_OU_PEDIDO =
  /\b(problema\w*|travad\w*|travou|quebrad\w*|erro|falha\w*|defeito|n[aã]o\s+(aparece|abre|carrega|funciona|liga|sai)|sumiu|caiu|desligou|reinicia\w*|reiniciar|pausa\w*|despausa\w*|ativa[r]?|alocar|foto|imagem|imagens|atualiza\w*|verifica\w*|conferir|testa\w*|sem\s+(internet|conex[aã]o|sinal))\b/i;

/**
 * Horario escrito na mensagem ("11:46", "17h00", "17h").
 *
 * Tem que sumir ANTES de procurar numero: "Contagem tablets 11:46 / Foster Asa
 * Sul / 13 unidades" foi lido como 11 tablets - o relogio virou a contagem, e a
 * contagem de verdade (13) foi ignorada. Achado auditando a extracao de
 * setembro; a loja aparecia no relatorio com 11 tablets em vez de 13.
 */
const HORARIO = /\b\d{1,2}\s*[:h]\s*\d{2}\b|\b\d{1,2}\s*h\b/gi;

// "59 tablets + 1 do som + 1 suflex": o total de tablets e 59, o resto e
// equipamento avulso que a loja faz questao de citar. Vira observacao, nao soma.
const EXTRAS = /([+e]\s*\d{1,2}\s*(?:do\s+)?(?:som|suflex|sulflex|reserva|quebrado|backup)\w*)/gi;

/**
 * Linha no formato que o lembrete pede: "<apelido> : <numero>".
 * O separador e opcional porque metade das lojas manda "CP AS 57".
 */
/**
 * O `(?<![\d.,])(\d{1,3})(?!\d)` existe por causa de "* pao 1.020 und": sem
 * ele, o "020" do milhar virava contagem de 20 tablets. O numero so vale se
 * estiver inteiro - nada de digito, ponto ou virgula colado antes.
 */
const LINHA_CONTAGEM =
  /^\W*(.*?)\W*[:\-–=]?\s*(?<![\d.,])(\d{1,3})(?!\d)\s*(tablets?|tabletes?|unidades?|unid\.?|und|aparelhos?)?\W*$/i;

// "26 tablets" / "tablets: 26" em qualquer lugar do texto.
const NUMERO_COM_PALAVRA = /(?<![\d.,])(\d{1,3})(?!\d)\s*(?:tablets?|tabletes?)\b/i;
const PALAVRA_COM_NUMERO = /(?:tablets?|tabletes?|contagem)\s*[:\-–=]?\s*(?<![\d.,])(\d{1,3})(?!\d)\b/i;

function limparObservacao(texto) {
  const extras = texto.match(EXTRAS);
  if (!extras) return null;
  return extras
    .map((e) => e.replace(/^\s*[+e]\s*/i, '').trim())
    .join(', ');
}

/**
 * Le uma mensagem e devolve a contagem que ela informa, ou null.
 *
 * Deliberadamente conservador: prefere deixar passar uma contagem mal escrita a
 * inventar um numero. Uma contagem faltando aparece no painel como "sem
 * contagem" e alguem cobra no grupo; um numero errado vira inventario errado e
 * ninguem descobre.
 */
function parseTabletCount(body) {
  const original = String(body ?? '').trim();
  if (!original || original.length > 400) return null;
  if (ASSUNTO_ALHEIO.test(original)) return null;
  if (RELATO_OU_PEDIDO.test(original)) return null;

  // Relogio nao e contagem. Vira espaco pra nao deslocar as linhas.
  const texto = original.replace(HORARIO, ' ');

  const temPalavraTablet = PALAVRA_TABLET.test(texto);
  const temPalavraContagem = PALAVRA_CONTAGEM.test(texto);
  const observacao = limparObservacao(texto);

  const linhas = texto
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .filter((l) => !LINHA_EXEMPLO.test(l));

  // 1) Linha "<apelido>: <numero>" - o formato oficial do lembrete.
  for (const linha of linhas) {
    // Linha que e SO o nome da loja ("Fb03", "Nazo sudoeste") e cabecalho: o
    // numero vem na linha seguinte. Sem esta saida, o "03" de "Fb03" seria
    // lido como a contagem e a loja apareceria com 3 tablets.
    const normLinha = normalize(linha);
    const aliasDaLinha = matchAlias(normLinha);
    if (aliasDaLinha && normLinha === aliasDaLinha.alias) continue;

    const m = linha.match(LINHA_CONTAGEM);
    if (!m) continue;

    const [, rotuloBruto, numeroBruto, unidade] = m;
    const quantidade = Number(numeroBruto);
    if (!Number.isInteger(quantidade) || quantidade <= 0 || quantidade > QTD_MAXIMA) continue;

    const rotulo = normalize(rotuloBruto);
    const limpo = rotuloLimpo(rotulo);

    // O rotulo tem que ser o nome da loja e mais nada. "CP AS" vale; "valor
    // correto 34" nao - e essa diferenca que separa contagem de conversa.
    const alias = limpo ? matchAlias(limpo) : null;
    const ehApelido = Boolean(alias) && limpo === alias.alias;
    // "NZ : 39" - a marca sozinha nao diz a unidade, mas dentro do grupo da
    // loja diz. Quem resolve isso e o resolveStore, com as lojas do grupo.
    const ehMarca = !ehApelido && Boolean(marcaExata(limpo));

    // "Contagem: 10" - sem loja no rotulo, mas dizendo o que e. A loja vem do
    // grupo ou de outra linha da mensagem.
    const ehRotuloContagem = limpo === '' && /CONTAGEM|TABLET/.test(rotulo);
    // "57 tablets" - a unidade tem que ser tablet mesmo. "1.020 und" e pao.
    const ehUnidadeTablet = /^(tablets?|tabletes?)$/i.test(unidade ?? '');
    // "13 unidades" numa mensagem que ja disse "tablets": a unidade generica so
    // vale com a palavra TABLET no texto. "Contagem" sozinha nao serve - as
    // lojas usam a mesma palavra pra contagem de insumo e de chopp, e foi assim
    // que "* pao 240 und" virou 240 tablets.
    const ehUnidadeGenerica = /^(unidades?|unid\.?|und|aparelhos?)$/i.test(unidade ?? '') && temPalavraTablet;

    if (!ehApelido && !ehMarca && !ehRotuloContagem && !ehUnidadeTablet && !ehUnidadeGenerica) continue;

    return {
      quantidade,
      textoLoja: ehApelido || ehMarca ? rotuloBruto.trim() : null,
      observacao,
      confianca: ehApelido ? 'alta' : 'media',
      trecho: linha.slice(0, 120),
    };
  }

  // 2) "26 tablets" / "Contagem: 10" em texto corrido.
  if (temPalavraTablet || temPalavraContagem) {
    const corrido = texto.replace(EXTRAS, ' ');
    const m = corrido.match(NUMERO_COM_PALAVRA) ?? corrido.match(PALAVRA_COM_NUMERO);
    if (m) {
      const quantidade = Number(m[1]);
      if (Number.isInteger(quantidade) && quantidade > 0 && quantidade <= QTD_MAXIMA) {
        return {
          quantidade,
          textoLoja: null,
          observacao,
          confianca: temPalavraTablet ? 'alta' : 'media',
          trecho: texto.replace(/\n+/g, ' ').slice(0, 120),
        };
      }
    }
  }

  return null;
}

module.exports = { parseTabletCount, QTD_MAXIMA };
