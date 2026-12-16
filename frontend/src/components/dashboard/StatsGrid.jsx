import StatCard from './StatCard';

export default function StatsGrid({ stats, total }) {
  return (
    <div className="mb-6 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
      {stats.map((card, i) => (
        <div key={card.label} className="animate-slide-up" style={{ animationDelay: `${i * 60}ms` }}>
          <StatCard
            label={card.label}
            value={card.value}
            emoji={card.emoji}
            icon={card.icon}
            tone={card.tone}
            share={total > 0 ? card.value / total : 0}
            // Erro com contagem > 0 ganha anel vermelho: e o unico card que
            // pede acao de alguem.
            destaque={card.tone === 'red' && card.value > 0}
          />
        </div>
      ))}
    </div>
  );
}
