import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  CalendarDays,
  ChevronDown,
  Clock,
  Loader2,
  MapPin,
  Plus,
  RefreshCw,
  Users,
} from 'lucide-react';
import { api } from '../api/client';
import { cn } from '../lib/cn';
import FichaEvento from './FichaEvento';
import ReservaForm from './ReservaForm';

const DIA_LONGO = new Intl.DateTimeFormat('pt-BR', {
  weekday: 'long',
  day: '2-digit',
  month: 'long',
});
const DINHEIRO = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
  maximumFractionDigits: 0,
});

/**
 * Situação da reserva. Cor de ESTADO, nunca reaproveitada para outra coisa, e
 * sempre acompanhada do texto - quem não distingue as cores lê o rótulo.
 */
const SITUACAO = {
  PRE_RESERVA: { texto: 'Pré-reserva', cor: 'bg-warning/15 text-warning' },
  CONFIRMADO: { texto: 'Confirmado', cor: 'bg-success/15 text-success' },
  REALIZADO: { texto: 'Realizado', cor: 'bg-text/10 text-muted' },
  CANCELADO: { texto: 'Cancelado', cor: 'bg-danger/15 text-danger' },
};

/**
 * A data vem do Postgres como "2026-12-17". `new Date()` nessa string lê como
 * UTC e, em fuso negativo, mostra o dia ANTERIOR - um evento de sexta
 * aparecia na quinta. Por isso é montada peça a peça.
 */
function comoData(iso) {
  const [a, m, d] = String(iso).slice(0, 10).split('-').map(Number);
  return new Date(a, m - 1, d);
}

function rotuloDoDia(iso) {
  const d = comoData(iso);
  const hoje = new Date();
  hoje.setHours(0, 0, 0, 0);
  const dias = Math.round((d - hoje) / 86400000);
  if (dias === 0) return 'Hoje';
  if (dias === 1) return 'Amanhã';
  if (dias === -1) return 'Ontem';
  const texto = DIA_LONGO.format(d);
  return d.getFullYear() === hoje.getFullYear() ? texto : `${texto} · ${d.getFullYear()}`;
}

function hhmm(hora) {
  return String(hora ?? '').slice(0, 5);
}

/**
 * Número de destaque. Sem caixa e sem borda: a régua de números é uma linha
 * de leitura, não quatro cartões a competir com a agenda por atenção.
 */
function Numero({ valor, rotulo, largo = false }) {
  return (
    <div className={cn('min-w-0 border-l-2 border-border pl-3', largo && 'hidden sm:block')}>
      <p className="truncate text-xl font-extrabold leading-none tabular-nums">{valor}</p>
      <p className="mt-1 truncate text-2xs font-semibold uppercase tracking-wide text-muted">
        {rotulo}
      </p>
    </div>
  );
}

/** Uma linha da agenda: hora, quem, onde, quantos — e a ficha ao abrir. */
function Evento({ evento, aberto, onAlternar, onEditar }) {
  const situacao = SITUACAO[evento.status] ?? SITUACAO.PRE_RESERVA;

  return (
    <div
      className={cn(
        'overflow-hidden rounded-lg border bg-surface transition',
        aberto ? 'border-accent/40' : 'border-border',
        evento.status === 'CANCELADO' && 'opacity-60',
      )}
    >
      <button
        onClick={onAlternar}
        className="flex w-full items-center gap-3 px-3 py-2 text-left hover:bg-surface-2"
      >
        <span className="w-12 shrink-0 text-right">
          <span className="block text-sm font-extrabold leading-none tabular-nums text-accent">
            {hhmm(evento.inicio)}
          </span>
          {evento.termino && (
            <span className="mt-0.5 block text-2xs leading-none tabular-nums text-muted">
              {hhmm(evento.termino)}
            </span>
          )}
        </span>

        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-bold leading-tight">
            {evento.cliente_razao_social || evento.cliente_nome || 'Sem cliente'}
          </span>
          <span className="mt-0.5 flex flex-wrap items-center gap-x-3 text-2xs text-muted">
            <span className="flex items-center gap-1">
              <Users size={10} />
              {evento.convidados ?? '?'}
            </span>
            <span className="flex min-w-0 items-center gap-1">
              <MapPin size={10} />
              <span className="truncate">
                {evento.unidade}
                {evento.area ? ` · ${evento.area}` : ''}
              </span>
            </span>
            {evento.tipo && <span className="truncate uppercase">{evento.tipo}</span>}
          </span>
        </span>

        <span className="hidden shrink-0 text-right text-xs font-bold tabular-nums sm:block">
          {evento.total_estimado ? DINHEIRO.format(evento.total_estimado) : '—'}
        </span>

        <span
          className={cn(
            'shrink-0 rounded-full px-1.5 py-px text-2xs font-bold uppercase',
            situacao.cor,
          )}
        >
          {situacao.texto}
        </span>

        <ChevronDown
          size={14}
          className={cn('shrink-0 text-muted transition', aberto && 'rotate-180')}
        />
      </button>

      {aberto && <FichaEvento evento={evento} onEditar={onEditar} />}
    </div>
  );
}

export default function Eventos({ onVoltar }) {
  const [eventos, setEventos] = useState([]);
  const [resumo, setResumo] = useState(null);
  const [unidades, setUnidades] = useState([]);
  const [unidade, setUnidade] = useState('');
  const [passados, setPassados] = useState(false);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState(null);
  const [abertoId, setAbertoId] = useState(null);
  // null = fechado; {} = nova reserva; um evento = edição.
  const [formulario, setFormulario] = useState(null);

  const carregar = useCallback(async () => {
    setCarregando(true);
    setErro(null);
    try {
      const [{ events }, { summary }, { units }] = await Promise.all([
        api.eventos({ unidade: unidade || null, passados }),
        api.resumoEventos(),
        api.unidadesEventos(),
      ]);
      setEventos(events);
      setResumo(summary);
      setUnidades(units);
    } catch (err) {
      setErro(err.message);
    } finally {
      setCarregando(false);
    }
  }, [unidade, passados]);

  useEffect(() => {
    carregar();
  }, [carregar]);

  // Agrupado por dia - uma lista corrida obriga a reler a data em cada linha.
  const dias = useMemo(() => {
    const grupos = [];
    for (const e of eventos) {
      const chave = String(e.data_evento).slice(0, 10);
      const ultimo = grupos[grupos.length - 1];
      if (ultimo?.chave === chave) ultimo.eventos.push(e);
      else grupos.push({ chave, eventos: [e] });
    }
    return grupos;
  }, [eventos]);

  return (
    <div className="flex h-full flex-col bg-bg">
      <header className="flex shrink-0 items-center gap-2 border-b border-border px-2 py-2 lg:px-4">
        {onVoltar && (
          <button
            onClick={onVoltar}
            aria-label="Voltar"
            className="toque rounded-lg p-1.5 text-muted hover:bg-surface-2 lg:hidden"
          >
            <ArrowLeft size={17} />
          </button>
        )}
        <CalendarDays size={16} className="shrink-0 text-accent" />
        <h2 className="flex-1 text-sm font-bold">Eventos</h2>
        <button
          onClick={() => setFormulario({})}
          className="flex h-8 items-center gap-1.5 rounded-md bg-accent px-2.5 text-xs font-bold text-on-accent hover:brightness-110"
        >
          <Plus size={14} />
          <span className="hidden sm:inline">Reservar espaço</span>
        </button>
        <button
          onClick={carregar}
          title="Atualizar"
          className="toque rounded-lg p-1.5 text-muted hover:bg-surface-2"
        >
          <RefreshCw size={14} className={carregando ? 'animate-spin' : ''} />
        </button>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto px-3 py-3 lg:px-6">
        {/* Largura contida: uma ficha esticada por 2000px separa o rótulo do
            valor por meio ecrã e deixa de se conseguir ler em par. */}
        <div className="mx-auto w-full max-w-5xl">
          {resumo && (
            <div className="mb-4 grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-4">
              <Numero valor={resumo.hoje} rotulo="hoje" />
              <Numero valor={resumo.proximos_7_dias} rotulo="próximos 7 dias" />
              <Numero valor={resumo.convidados_futuros} rotulo="convidados" />
              <Numero
                valor={DINHEIRO.format(resumo.valor_futuro ?? 0)}
                rotulo="a realizar"
                largo
              />
            </div>
          )}

          <div className="mb-3 flex flex-wrap items-center gap-2">
            <select
              value={unidade}
              onChange={(e) => setUnidade(e.target.value)}
              className="h-8 rounded-md border border-border bg-surface px-2 text-xs font-semibold outline-none focus:border-accent"
            >
              <option value="">Todas as lojas</option>
              {unidades.map((u) => (
                <option key={u} value={u}>
                  {u}
                </option>
              ))}
            </select>

            <button
              onClick={() => setPassados((v) => !v)}
              className={cn(
                'flex h-8 items-center gap-1.5 rounded-md border px-2.5 text-xs font-semibold',
                passados
                  ? 'border-accent bg-accent/10 text-accent'
                  : 'border-border text-muted hover:text-text',
              )}
            >
              <Clock size={12} />
              {passados ? 'Já realizados' : 'Ver já realizados'}
            </button>

            <span className="ml-auto text-2xs text-muted">
              {eventos.length} {eventos.length === 1 ? 'evento' : 'eventos'}
            </span>
          </div>

          {erro && (
            <p className="mb-3 rounded-md border border-danger/30 bg-danger/10 px-3 py-2 text-xs text-danger">
              {erro}
            </p>
          )}

          {carregando && eventos.length === 0 ? (
            <div className="flex justify-center py-12">
              <Loader2 size={20} className="animate-spin text-accent" />
            </div>
          ) : dias.length === 0 ? (
            <p className="py-12 text-center text-sm text-muted">
              {passados
                ? 'Nenhum evento realizado por aqui ainda.'
                : 'Nenhum evento marcado. Assim que uma OS for enviada num grupo, ela aparece aqui.'}
            </p>
          ) : (
            dias.map((dia) => (
              <div key={dia.chave} className="mb-4">
                <p className="mb-1.5 flex items-baseline gap-2 text-xs font-bold capitalize text-accent">
                  {rotuloDoDia(dia.chave)}
                  <span className="text-2xs font-semibold normal-case text-muted">
                    {dia.eventos.length} {dia.eventos.length === 1 ? 'evento' : 'eventos'}
                  </span>
                </p>
                <div className="space-y-1.5">
                  {dia.eventos.map((e) => (
                    <Evento
                      key={e.id}
                      evento={e}
                      aberto={abertoId === e.id}
                      onAlternar={() => setAbertoId((v) => (v === e.id ? null : e.id))}
                      onEditar={setFormulario}
                    />
                  ))}
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      {formulario && (
        <ReservaForm
          evento={formulario.id ? formulario : null}
          onFechar={() => setFormulario(null)}
          onGravado={() => {
            setFormulario(null);
            carregar();
          }}
        />
      )}
    </div>
  );
}
