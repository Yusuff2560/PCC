interface StatItem {
  label: string;
  value: string;
  hint?: string;
}

interface StatStripProps {
  items: StatItem[];
  label?: string;
}

export function StatStrip({ items, label = 'Filo özeti' }: StatStripProps) {
  return (
    <dl className="stat-strip" aria-label={label}>
      {items.map((item) => (
        <div className="stat" key={item.label}>
          <dt>{item.label}</dt>
          <dd>{item.value}</dd>
          {item.hint ? <small>{item.hint}</small> : null}
        </div>
      ))}
    </dl>
  );
}
