const { PDFParse } = require('pdf-parse');

/**
 * Le uma Ordem de Servico de evento (o PDF que a coordenacao manda nos grupos)
 * e devolve os campos.
 *
 * Sem IA de proposito: estas OS sao geradas por um sistema, os rotulos sao
 * fixos, e casar rotulo e mais barato, mais rapido e - o que mais importa -
 * nunca inventa um valor que nao estava no documento. Um modelo que "acha" que
 * o evento e as 19h poe gente a trabalhar na hora errada.
 */

// Todos os rotulos do formulario. Servem de fronteira: o que vem a seguir a um
// rotulo e o seu valor, ate aparecer o rotulo seguinte.
const ROTULOS = new Set([
  'Unidade / Loja', 'Cidade / UF', 'Tipo de evento', 'Data do evento',
  'Início / Término', 'Nº de convidados', 'Salão / Área / Config.',
  'Nome / Responsável', 'CPF / CNPJ', 'Razão Social', 'Endereço',
  'Telefone', 'E-mail', 'Nome',
  'Pacote / Menu', 'CARDÁPIO CONTRATADO', 'Bebidas', 'Restrições alimentares',
  'Valor por pessoa', 'Subtotal', 'Taxa de serviço', 'TOTAL ESTIMADO',
  // "Sinal 50% / Saldo 50%" NAO entra aqui: a percentagem muda de contrato
  // para contrato, por isso e tratado como rotulo variavel (ver VARIAVEIS).
  'Forma de pagamento', 'Data do pagamento',
  'Condição de pagamento', 'Status do pagamento',
  'Observações / instruções',
]);

/**
 * Rotulos que trazem um numero variavel dentro do proprio texto -
 * "Taxa de servico (13%)", "Sinal 50% / Saldo 50%". Comparar por igualdade
 * falhava em todos, e era por isso que o subtotal, a taxa e o sinal nunca
 * chegavam a ser lidos.
 */
const VARIAVEIS = [
  [/^Taxa de serviço/i, 'Taxa de serviço'],
  [/^Sinal\b.*\bSaldo\b/i, 'Sinal / Saldo'],
];

/** O rotulo canonico desta celula, ou null se nao for um rotulo. */
function rotuloDe(celula) {
  if (ROTULOS.has(celula)) return celula;
  for (const [padrao, canonico] of VARIAVEIS) {
    if (padrao.test(celula)) return canonico;
  }
  return null;
}

const CABECALHO_SECAO = /^\s*(\d)\.\s+[A-ZÀ-Ú]/;

/**
 * Mapa "secao|rotulo" -> valor.
 *
 * A secao faz parte da chave porque o formulario repete rotulos: "Nome" e
 * "Telefone" aparecem no cliente (secao 2) e no coordenador (secao 3). Sem
 * isso, o telefone do coordenador sobrescrevia o do cliente.
 */
function pares(texto) {
  const achados = new Map();
  let secao = '0';

  for (const linha of texto.split('\n')) {
    const cabecalho = CABECALHO_SECAO.exec(linha);
    if (cabecalho) secao = cabecalho[1];

    // O extrator separa celula de celula por tabulacao - e por isso que da
    // para ler isto sem adivinhar larguras de coluna.
    const celulas = linha.split('\t').map((c) => c.trim()).filter(Boolean);
    for (let i = 0; i < celulas.length; i += 1) {
      const rotulo = rotuloDe(celulas[i]);
      if (!rotulo) continue;
      const valor = celulas[i + 1];
      // Rotulo seguido de outro rotulo = campo vazio no formulario.
      if (!valor || rotuloDe(valor)) continue;

      const chave = `${secao}|${rotulo}`;
      if (!achados.has(chave)) achados.set(chave, valor);
    }
  }
  return achados;
}

/** "R$ 21.082,52" -> 21082.52 */
function moeda(valor) {
  if (!valor) return null;
  const limpo = String(valor).replace(/[^\d,.]/g, '').replace(/\./g, '').replace(',', '.');
  const n = Number.parseFloat(limpo);
  return Number.isFinite(n) ? n : null;
}

/** "17/12/2026" -> "2026-12-17" (o que o Postgres espera). */
function data(valor) {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(String(valor ?? '').trim());
  return m ? `${m[3]}-${m[2]}-${m[1]}` : null;
}

function inteiro(valor) {
  const n = Number.parseInt(String(valor ?? '').replace(/\D/g, ''), 10);
  return Number.isFinite(n) ? n : null;
}

/**
 * "R$ 10.541,26 / R$ 10.541,26" -> { valorSinal, saldo }.
 *
 * Os dois valores vivem numa celula so, separados por barra - o formulario
 * trata sinal e saldo como um campo unico.
 */
function divididoEmDois(valor) {
  const partes = String(valor ?? '').split('/');
  if (partes.length < 2) return { valorSinal: moeda(valor), saldo: null };
  return { valorSinal: moeda(partes[0]), saldo: moeda(partes.slice(1).join('/')) };
}

/**
 * "Recebido por (Equipe): CAJU LIMAO ITAIM BIBI" -> o que vem depois do ":".
 *
 * Espaco e tabulacao, NUNCA `\s`: o `\s` inclui a quebra de linha, e num
 * documento onde o campo ficou por preencher ele saltava para a linha
 * seguinte e trazia o rodape ("Documento gerado automaticamente...") como se
 * fosse o nome de quem recebeu.
 */
function assinatura(texto, rotulo) {
  // Os dois-pontos sao OBRIGATORIOS e o valor opcional. Com `:?` e `+`, um
  // campo vazio fazia o motor recuar e capturar o proprio ":" como se fosse
  // o nome.
  const m = new RegExp(`${rotulo}[ \\t]*:[ \\t]*([^\\t\\n]*)`, 'i').exec(texto);
  return m ? m[1].trim() || null : null;
}

/** Sem estes campos o evento nao serve para nada numa agenda. */
const OBRIGATORIOS = ['numeroOs', 'unidade', 'dataEvento', 'inicio'];

/**
 * Devolve os campos do evento, ou null se o PDF nao for uma OS - e o mesmo
 * grupo recebe cardapios, relatorios e fotos, e nada disso e um evento.
 */
async function parseOS(buffer) {
  const leitor = new PDFParse({ data: buffer });
  let texto;
  try {
    texto = (await leitor.getText()).text;
  } finally {
    await leitor.destroy();
  }

  const numero = /\b(OS-\d{4}-\d{4})\b/.exec(texto);
  if (!numero) return null;

  const p = pares(texto);
  const v = (secao, rotulo) => p.get(`${secao}|${rotulo}`) ?? null;

  // As horas vem numa celula so ("19:00 as 23:00"), nao em duas.
  const horas = /(\d{1,2}:\d{2})\s*(?:as|às)\s*(\d{1,2}:\d{2})/i.exec(texto);

  const evento = {
    numeroOs: numero[1],
    unidade: v('1', 'Unidade / Loja'),
    cidadeUf: v('1', 'Cidade / UF'),
    tipo: v('1', 'Tipo de evento'),
    dataEvento: data(v('1', 'Data do evento')),
    inicio: horas ? horas[1] : null,
    termino: horas ? horas[2] : null,
    convidados: inteiro(v('1', 'Nº de convidados')),
    area: v('1', 'Salão / Área / Config.'),

    clienteNome: v('2', 'Nome / Responsável'),
    clienteDocumento: v('2', 'CPF / CNPJ'),
    clienteRazaoSocial: v('2', 'Razão Social'),
    clienteEndereco: v('2', 'Endereço'),
    clienteTelefone: v('2', 'Telefone'),
    clienteEmail: v('2', 'E-mail'),

    coordenadorNome: v('3', 'Nome'),
    coordenadorEmail: v('3', 'E-mail'),

    pacote: v('4', 'Pacote / Menu'),
    cardapio: v('4', 'CARDÁPIO CONTRATADO'),
    bebidas: v('4', 'Bebidas'),
    restricoes: v('4', 'Restrições alimentares'),

    valorPessoa: moeda(v('5', 'Valor por pessoa')),
    subtotal: moeda(v('5', 'Subtotal')),
    taxaServico: moeda(v('5', 'Taxa de serviço')),
    totalEstimado: moeda(v('5', 'TOTAL ESTIMADO')),
    ...divididoEmDois(v('5', 'Sinal / Saldo')),
    formaPagamento: v('5', 'Forma de pagamento'),
    dataPagamento: data(v('5', 'Data do pagamento')),
    condicaoPagamento: v('5', 'Condição de pagamento'),
    statusPagamento: v('5', 'Status do pagamento'),

    observacoes: v('6', 'Observações / instruções'),
    recebidoPor: assinatura(texto, 'Recebido por \\(Equipe\\)'),
  };

  // O saldo vem na mesma celula que o sinal e, quando a linha quebra no PDF,
  // chega cortado ("R$ 10.541,26 / R$"). Nesse caso e CALCULADO a partir do
  // total - nao e adivinhacao, e a mesma subtracao que esta no documento.
  if (evento.saldo === null && evento.totalEstimado !== null && evento.valorSinal !== null) {
    evento.saldo = Number((evento.totalEstimado - evento.valorSinal).toFixed(2));
  }

  // Documento que tem numero de OS mas nao os campos basicos esta truncado ou
  // mudou de formato - melhor recusar do que gravar um evento pela metade.
  const faltam = OBRIGATORIOS.filter((c) => !evento[c]);
  if (faltam.length) {
    console.warn(`[os:incompleta] ${evento.numeroOs} sem ${faltam.join(', ')}`);
    return null;
  }

  return evento;
}

module.exports = { parseOS };
