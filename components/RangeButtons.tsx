export function RangeButtons<K extends string>({ ranges, value, onChange }: { ranges: { key: K; label: string }[]; value: K; onChange: (k: K) => void }) {
  return (
    <div role="group" aria-label="Chart range" className="flex gap-1">
      {ranges.map((r) => (
        <button
          key={r.key}
          onClick={() => onChange(r.key)}
          aria-pressed={value === r.key}
          className={`rounded-[3px] px-2.5 py-1 text-xs ${value === r.key ? 'bg-ink text-white' : 'text-muted hover:text-ink'}`}
        >
          {r.label}
        </button>
      ))}
    </div>
  );
}
