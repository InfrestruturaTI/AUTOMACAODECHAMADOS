import { useEffect, useState } from 'react';
import { AlertTriangle, Loader2, X } from 'lucide-react';
import { api } from '../api/client';
import { cn } from '../lib/cn';

/**
 * Cadastro de reserva de espaço.
 *
 * O choque de horário é a razão de este formulário existir: quem reserva
 * precisa de saber na hora que o salão já está ocupado, e por quem. Por isso
 * o erro de conflito que vem do servidor é mostrado inteiro, com o nome do
 * cliente que está no caminho - "espaço indisponível" obrigaria o atendente a
 * ir procurar na agenda qual era o evento.
 */

function Campo({ rotulo, children, largo = false }) {
  return (
    <label className={cn('block min-w-0', largo && 'sm:col-span-2')}>
      <span className="mb-1 block text-2xs font-bold uppercase tracking-wide text-muted">
        {rotulo}
      </span>
      {children}
    </label>
  );
}

const ENTRADA =
  'h-9 w-full rounded-md border border-border bg-surface px-2.5 text-sm outline-none focus:border-accent';

export default function ReservaForm({ evento = null, onFechar, onGravado }) {
  const editando = Boolean(evento);
  const [f, setF] = useState(() => ({
    unidade: evento?.unidade ?? '',
    area: evento?.area ?? '',
    dataEvento: String(evento?.data_evento ?? '').slice(0, 10),
    inicio: String(evento?.inicio ?? '').slice(0, 5),
    termino: String(evento?.termino ?? '').slice(0, 5),
    tipo: evento?.tipo ?? '',
    convidados: evento?.convidados ?? '',
    clienteNome: evento?.cliente_nome ?? '',
    clienteRazaoSocial: evento?.cliente_razao_social ?? '',
    clienteDocumento: evento?.cliente_documento ?? '',
    clienteTelefone: evento?.cliente_telefone ?? '',
    clienteEmail: evento?.cliente_email ?? '',
    clienteEndereco: evento?.cliente_endereco ?? '',
    coordenadorNome: evento?.coordenador_nome ?? '',
    coordenadorTelefone: evento?.coordenador_telefone ?? '',
    coordenadorEmail: evento?.coordenador_email ?? '',
    valorPessoa: evento?.valor_pessoa ?? '',
    subtotal: evento?.subtotal ?? '',
    taxaServico: evento?.taxa_servico ?? '',
    totalEstimado: evento?.total_estimado ?? '',
    valorSinal: evento?.valor_sinal ?? '',
    saldo: evento?.saldo ?? '',
    formaPagamento: evento?.forma_pagamento ?? '',
    condicaoPagamento: evento?.condicao_pagamento ?? '',
    statusPagamento: evento?.status_pagamento ?? '',
    pacote: evento?.pacote ?? '',
    cardapio: evento?.cardapio ?? '',
    bebidas: evento?.bebidas ?? '',
    restricoes: evento?.restricoes ?? '',
    status: evento?.status ?? 'PRE_RESERVA',
    sinalPago: Boolean(evento?.sinal_pago_em),
    observacoes: evento?.observacoes ?? '',
  }));
  const [unidades, setUnidades] = useState([]);
  const [espacos, setEspacos] = useState([]);
  const [erro, setErro] = useState(null);
  const [gravando, setGravando] = useState(false);

  const def = (campo) => (e) => setF((v) => ({ ...v, [campo]: e.target.value }));

  useEffect(() => {
    api.unidadesEventos().then(({ units }) => setUnidades(units)).catch(() => {});
  }, []);

  // Os espaços dependem da loja escolhida - não faz sentido oferecer o
  // "Salão Garden" da SP a quem está a reservar no Itaim.
  useEffect(() => {
    api
      .espacosEventos(f.unidade || null)
      .then(({ spaces }) => setEspacos(spaces))
      .catch(() => {});
  }, [f.unidade]);

  async function gravar(e) {
    e.preventDefault();
    if (gravando) return;
    setGravando(true);
    setErro(null);
    try {
      const corpo = { ...f };
      const { event } = editando
        ? await api.atualizarEvento(evento.id, corpo)
        : await api.criarEvento(corpo);
      onGravado(event);
    } catch (err) {
      setErro(err.message);
    } finally {
      setGravando(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-40 flex items-start justify-center overflow-y-auto bg-black/50 p-3"
      onClick={onFechar}
      data-camada="reserva"
    >
      <form
        onSubmit={gravar}
        onClick={(e) => e.stopPropagation()}
        className="my-4 w-full max-w-2xl rounded-lg border border-border bg-bg p-4 shadow-pop"
      >
        <div className="mb-3 flex items-center justify-between">
          <h3 className="text-sm font-bold">
            {editando ? 'Editar reserva' : 'Nova reserva de espaço'}
          </h3>
          <button type="button" onClick={onFechar} aria-label="Fechar">
            <X size={16} className="text-muted hover:text-text" />
          </button>
        </div>

        {erro && (
          <p className="mb-3 flex items-start gap-2 rounded-md border border-danger/30 bg-danger/10 px-3 py-2 text-xs font-medium text-danger">
            <AlertTriangle size={14} className="mt-px shrink-0" />
            {erro}
          </p>
        )}

        <div className="grid gap-3 sm:grid-cols-2">
          <Campo rotulo="Loja *">
            <input
              list="lojas"
              value={f.unidade}
              onChange={def('unidade')}
              required
              className={ENTRADA}
            />
            <datalist id="lojas">
              {unidades.map((u) => (
                <option key={u} value={u} />
              ))}
            </datalist>
          </Campo>

          <Campo rotulo="Espaço">
            <input
              list="espacos"
              value={f.area}
              onChange={def('area')}
              placeholder="Salão A, Garden..."
              className={ENTRADA}
            />
            <datalist id="espacos">
              {espacos.map((a) => (
                <option key={a} value={a} />
              ))}
            </datalist>
          </Campo>

          <Campo rotulo="Data *">
            <input type="date" value={f.dataEvento} onChange={def('dataEvento')} required className={ENTRADA} />
          </Campo>

          <div className="grid grid-cols-2 gap-2">
            <Campo rotulo="Início *">
              <input type="time" value={f.inicio} onChange={def('inicio')} required className={ENTRADA} />
            </Campo>
            <Campo rotulo="Término">
              <input type="time" value={f.termino} onChange={def('termino')} className={ENTRADA} />
            </Campo>
          </div>

          <Campo rotulo="Cliente *">
            <input value={f.clienteNome} onChange={def('clienteNome')} required className={ENTRADA} />
          </Campo>
          <Campo rotulo="Empresa / Razão social">
            <input value={f.clienteRazaoSocial} onChange={def('clienteRazaoSocial')} className={ENTRADA} />
          </Campo>
          <Campo rotulo="CPF / CNPJ">
            <input value={f.clienteDocumento} onChange={def('clienteDocumento')} className={ENTRADA} />
          </Campo>
          <Campo rotulo="Telefone">
            <input value={f.clienteTelefone} onChange={def('clienteTelefone')} className={ENTRADA} />
          </Campo>
          <Campo rotulo="E-mail">
            <input type="email" value={f.clienteEmail} onChange={def('clienteEmail')} className={ENTRADA} />
          </Campo>
          <Campo rotulo="Endereço" largo>
            <input value={f.clienteEndereco} onChange={def('clienteEndereco')} className={ENTRADA} />
          </Campo>

          <Campo rotulo="Coordenação">
            <input value={f.coordenadorNome} onChange={def('coordenadorNome')} className={ENTRADA} />
          </Campo>
          <div className="grid grid-cols-2 gap-2">
            <Campo rotulo="Tel. coordenação">
              <input value={f.coordenadorTelefone} onChange={def('coordenadorTelefone')} className={ENTRADA} />
            </Campo>
            <Campo rotulo="E-mail coord.">
              <input type="email" value={f.coordenadorEmail} onChange={def('coordenadorEmail')} className={ENTRADA} />
            </Campo>
          </div>

          <Campo rotulo="Pacote / menu">
            <input value={f.pacote} onChange={def('pacote')} className={ENTRADA} />
          </Campo>
          <Campo rotulo="Restrições alimentares">
            <input value={f.restricoes} onChange={def('restricoes')} className={ENTRADA} />
          </Campo>
          <Campo rotulo="Cardápio contratado" largo>
            <textarea
              rows={3}
              value={f.cardapio}
              onChange={def('cardapio')}
              className="w-full resize-y rounded-md border border-border bg-surface px-2.5 py-2 text-sm outline-none focus:border-accent"
            />
          </Campo>
          <Campo rotulo="Bebidas" largo>
            <textarea
              rows={2}
              value={f.bebidas}
              onChange={def('bebidas')}
              className="w-full resize-y rounded-md border border-border bg-surface px-2.5 py-2 text-sm outline-none focus:border-accent"
            />
          </Campo>

          <div className="grid grid-cols-2 gap-2">
            <Campo rotulo="Tipo">
              <input value={f.tipo} onChange={def('tipo')} placeholder="Corporativo" className={ENTRADA} />
            </Campo>
            <Campo rotulo="Convidados">
              <input type="number" min="0" value={f.convidados} onChange={def('convidados')} className={ENTRADA} />
            </Campo>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <Campo rotulo="Valor por pessoa">
              <input type="number" step="0.01" min="0" value={f.valorPessoa} onChange={def('valorPessoa')} className={ENTRADA} />
            </Campo>
            <Campo rotulo="Subtotal">
              <input type="number" step="0.01" min="0" value={f.subtotal} onChange={def('subtotal')} className={ENTRADA} />
            </Campo>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <Campo rotulo="Taxa de serviço">
              <input type="number" step="0.01" min="0" value={f.taxaServico} onChange={def('taxaServico')} className={ENTRADA} />
            </Campo>
            <Campo rotulo="Total">
              <input type="number" step="0.01" min="0" value={f.totalEstimado} onChange={def('totalEstimado')} className={ENTRADA} />
            </Campo>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <Campo rotulo="Sinal">
              <input type="number" step="0.01" min="0" value={f.valorSinal} onChange={def('valorSinal')} className={ENTRADA} />
            </Campo>
            <Campo rotulo="Saldo">
              <input type="number" step="0.01" min="0" value={f.saldo} onChange={def('saldo')} className={ENTRADA} />
            </Campo>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <Campo rotulo="Forma de pagamento">
              <input value={f.formaPagamento} onChange={def('formaPagamento')} placeholder="Pix" className={ENTRADA} />
            </Campo>
            <Campo rotulo="Status do pagamento">
              <input value={f.statusPagamento} onChange={def('statusPagamento')} placeholder="Pendente" className={ENTRADA} />
            </Campo>
          </div>
          <Campo rotulo="Condição de pagamento" largo>
            <input value={f.condicaoPagamento} onChange={def('condicaoPagamento')} className={ENTRADA} />
          </Campo>

          <Campo rotulo="Situação">
            <select value={f.status} onChange={def('status')} className={ENTRADA}>
              <option value="PRE_RESERVA">Pré-reserva (espaço segurado)</option>
              <option value="CONFIRMADO">Confirmado</option>
              <option value="REALIZADO">Realizado</option>
              <option value="CANCELADO">Cancelado (libera o espaço)</option>
            </select>
          </Campo>

          <label className="flex items-center gap-2 self-end pb-1 text-xs font-semibold">
            <input
              type="checkbox"
              checked={f.sinalPago}
              onChange={(e) => setF((v) => ({ ...v, sinalPago: e.target.checked }))}
              className="h-4 w-4 accent-[color:var(--accent)]"
            />
            Sinal pago — espaço garantido
          </label>

          <Campo rotulo="Observações" largo>
            <textarea
              rows={2}
              value={f.observacoes}
              onChange={def('observacoes')}
              className="w-full resize-y rounded-md border border-border bg-surface px-2.5 py-2 text-sm outline-none focus:border-accent"
            />
          </Campo>
        </div>

        <div className="mt-4 flex justify-end gap-2">
          <button
            type="button"
            onClick={onFechar}
            className="h-9 rounded-md px-3 text-xs font-semibold text-muted hover:text-text"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={gravando}
            className="flex h-9 items-center gap-1.5 rounded-md bg-accent px-4 text-xs font-bold text-on-accent hover:brightness-110 disabled:opacity-50"
          >
            {gravando && <Loader2 size={13} className="animate-spin" />}
            {editando ? 'Salvar' : 'Reservar espaço'}
          </button>
        </div>
      </form>
    </div>
  );
}
