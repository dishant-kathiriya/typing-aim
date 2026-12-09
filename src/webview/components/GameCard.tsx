export interface GameCardProps {
  badge: string;
  title: string;
  description: string;
  meta: string;
  featured?: boolean;
  onSelect: () => void;
}

export function GameCard({
  badge,
  title,
  description,
  meta,
  featured = false,
  onSelect,
}: GameCardProps) {
  return (
    <article className={`game-card ${featured ? 'game-card-featured' : ''}`}>
      <div className="game-card-head">
        <span className="game-card-badge">{badge}</span>
        <span className="game-card-meta">{meta}</span>
      </div>
      <h3 className="game-card-title">{title}</h3>
      <p className="game-card-desc">{description}</p>
      <button
        type="button"
        className={featured ? 'btn-primary' : 'btn-secondary'}
        onClick={onSelect}
      >
        Launch
      </button>
    </article>
  );
}
