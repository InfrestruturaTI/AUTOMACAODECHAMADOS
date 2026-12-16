import { FileText, Pencil } from 'lucide-react';
import { urlDeMedia } from '../api/client';
import { cn } from '../lib/cn';
import { telefone } from '../lib/format';

/**
 * A ficha do evento, aberta.
 *
 * Desenhada como uma TABELA de rótulo/valor, não como cartões soltos: são
 * trinta campos que o leitor percorre procurando um - e para procurar, o olho
 * precisa de uma coluna de rótulos alinhada, não de caixas espalhadas pela
 * largura toda. As secções seguem a ordem da própria OS, para quem tem o PDF
 * ao lado encontrar no mesmo sítio.
 *
 * Campo vazio aparece como "—" em vez de desaparecer: num documento
 * contratual, "não foi preenchido" é informação, e um campo que some deixa
 * quem lê sem saber se não existe ou se o sistema perdeu.
 */

const DINHEIRO = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const DIA = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' });

function dinheiro(v) {
  return v === null || v === undefined || v === '' ? null : DINHEIRO.format(Number(v));
}

function dataCurta(iso) {
  if (!iso) return null;
  const [a, m, d] = String(iso).slice(0, 10).split('-').map(Number);
  return DIA.format(new Date(a, m - 1, d));
}

/** Uma linha rótulo → valor. `largo` ocupa a largura toda (textos longos). */
function Linha({ rotulo, valor, largo = false, destaque = false, mono = false }) {
  const vazio = valor === null || valor === undefined || valor === '';
  return (
    <div
      className={cn(
        'flex min-w-0 gap-3 border-b border-border/40 py-1.5 last:border-0',
        largo ? 'col-span-full flex-col gap-0.5' : 'items-baseline',
      )}
    >
      <span
        className={cn(
          'shrink-0 text-2xs font-semibold uppercase tracking-wide text-muted',
          !largo && 'w-[38%] max-w-[170px]',
        )}
      >
        {rotulo}
      </span>
      <span
        className={cn(
          'min-w-0 flex-1 break-words text-xs',
          largo && 'whitespace-pre-wrap leading-relaxed',
          destaque ? 'font-bold text-text' : 'font-medium',
          mono && 'font-mono',
          vazio && 'text-muted/60',
        )}
      >
        {vazio ? '—' : valor}
      </span>
    </div>
  );
}

function Secao({ titulo, children }) {
  return (
    <section className="min-w-0">
      <h4 className="mb-1 border-b-2 border-accent/30 pb-1 text-2xs font-bold uppercase tracking-[.12em] text-accent">
        {titulo}
      </h4>
      <div className="grid grid-cols-1 gap-x-6 xl:grid-cols-2">{children}</div>
    </section>
  );
}

export default function FichaEvento({ evento, onEditar }) {
  const pdf = urlDeMedia(evento.os_media_url);
  const e = evento;

  return (
    <div className="space-y-3.5 border-t border-border bg-surface-2/40 px-3 py-3 lg:px-4">
      <Secao titulo="Evento">
        <Linha rotulo="Loja" valor={e.unidade} />
        <Linha rotulo="Cidade / UF" valor={e.cidade_uf} />
        <Linha rotulo="Espaço" valor={e.area} destaque />
        <Linha rotulo="Tipo" valor={e.tipo} />
        <Linha rotulo="Data" valor={dataCurta(e.data_evento)} destaque />
        <Linha
          rotulo="Horário"
          valor={
            e.inicio
              ? `${String(e.inicio).slice(0, 5)}${e.termino ? ` às ${String(e.termino).slice(0, 5)}` : ''}`
              : null
          }
          destaque
        />
        <Linha rotulo="Convidados" valor={e.convidados} destaque />
        <Linha rotulo="Nº da OS" valor={e.numero_os} mono />
      </Secao>

      <Secao titulo="Cliente">
        <Linha rotulo="Nome / responsável" valor={e.cliente_nome} />
        <Linha rotulo="CPF / CNPJ" valor={e.cliente_documento} mono />
        <Linha rotulo="Razão social" valor={e.cliente_razao_social} />
        <Linha rotulo="Telefone" valor={e.cliente_telefone ? telefone(e.cliente_telefone) : null} />
        <Linha rotulo="E-mail" valor={e.cliente_email} />
        <Linha rotulo="Endereço" valor={e.cliente_endereco} largo />
      </Secao>

      <Secao titulo="Coordenação">
        <Linha rotulo="Responsável" valor={e.coordenador_nome} />
        <Linha rotulo="Telefone" valor={e.coordenador_telefone} />
        <Linha rotulo="E-mail" valor={e.coordenador_email} />
        <Linha rotulo="Recebido pela equipe" valor={e.recebido_por} />
      </Secao>

      <Secao titulo="Serviço e cardápio">
        <Linha rotulo="Pacote / menu" valor={e.pacote} />
        <Linha rotulo="Restrições alimentares" valor={e.restricoes} />
        <Linha rotulo="Cardápio contratado" valor={e.cardapio} largo />
        <Linha rotulo="Bebidas" valor={e.bebidas} largo />
      </Secao>

      <Secao titulo="Caixa e faturamento">
        <Linha rotulo="Valor por pessoa" valor={dinheiro(e.valor_pessoa)} />
        <Linha rotulo="Subtotal" valor={dinheiro(e.subtotal)} />
        <Linha rotulo="Taxa de serviço" valor={dinheiro(e.taxa_servico)} />
        <Linha rotulo="Total estimado" valor={dinheiro(e.total_estimado)} destaque />
        <Linha rotulo="Sinal" valor={dinheiro(e.valor_sinal)} />
        <Linha rotulo="Saldo" valor={dinheiro(e.saldo)} />
        <Linha rotulo="Forma de pagamento" valor={e.forma_pagamento} />
        <Linha rotulo="Data do pagamento" valor={dataCurta(e.data_pagamento)} />
        <Linha rotulo="Status" valor={e.status_pagamento} />
        <Linha
          rotulo="Sinal pago em"
          valor={e.sinal_pago_em ? dataCurta(e.sinal_pago_em) : null}
        />
        <Linha rotulo="Condição de pagamento" valor={e.condicao_pagamento} largo />
      </Secao>

      <Secao titulo="Observações">
        <Linha rotulo="Observações / instruções" valor={e.observacoes} largo />
      </Secao>

      <div className="flex items-center justify-between gap-3 pt-0.5 text-xs">
        <span className="truncate text-2xs text-muted">
          {e.origem === 'OS_PDF' ? 'Importado da OS enviada no WhatsApp' : 'Cadastrado no painel'}
          {e.enviado_por ? ` · por ${e.enviado_por}` : ''}
        </span>
        <div className="flex shrink-0 items-center gap-2">
          {pdf && (
            <a
              href={pdf}
              target="_blank"
              rel="noreferrer"
              className="flex items-center gap-1.5 rounded-md border border-border bg-surface px-2 py-1 font-semibold text-accent hover:bg-surface-2"
            >
              <FileText size={12} />
              Abrir a OS
            </a>
          )}
          <button
            onClick={() => onEditar(e)}
            className="flex items-center gap-1.5 rounded-md border border-border bg-surface px-2 py-1 font-semibold text-accent hover:bg-surface-2"
          >
            <Pencil size={12} />
            Editar
          </button>
        </div>
      </div>
    </div>
  );
}
