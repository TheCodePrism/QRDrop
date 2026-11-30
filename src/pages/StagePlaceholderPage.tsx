import type { LabRoute } from '../app/navigation';

interface StagePlaceholderPageProps {
  route: LabRoute;
}

export function StagePlaceholderPage({ route }: StagePlaceholderPageProps) {
  return (
    <section className="panel" aria-labelledby={`heading-${route.id}`}>
      <h2 id={`heading-${route.id}`}>{route.label}</h2>
      <p>
        <span className="badge badge-experimental">{route.stage}</span>
      </p>
      <p className="muted">{route.description}</p>
      <p className="muted">
        This module will be implemented sequentially according to{' '}
        <code>IMPLEMENTATION-ROADMAP.md</code>.
      </p>
    </section>
  );
}
