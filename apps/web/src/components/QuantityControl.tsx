export function QuantityControl({
  name,
  value,
  max,
  onChange,
}: {
  name: string;
  value: number;
  max?: number;
  onChange: (value: number) => void;
}) {
  return (
    <div className="quantity-control">
      <button
        className="secondary"
        aria-label={"Decrease " + name}
        disabled={value <= 0}
        onClick={() => onChange(Math.max(0, value - 1))}
      >
        −
      </button>
      <input
        aria-label={"Quantity for " + name}
        type="number"
        min="0"
        max={max}
        step="1"
        disabled={max === 0 && value <= 0}
        value={value}
        onChange={(e) => {
          const parsed = Number(e.target.value);
          const next = Number.isFinite(parsed)
            ? Math.max(0, Math.trunc(parsed))
            : 0;
          onChange(max !== undefined ? Math.min(next, max) : next);
        }}
      />
      <button
        className="secondary"
        aria-label={"Increase " + name}
        disabled={max !== undefined && value >= max}
        onClick={() =>
          onChange(max !== undefined ? Math.min(max, value + 1) : value + 1)
        }
      >
        +
      </button>
    </div>
  );
}
