export function QuantityControl({
  name,
  value,
  onChange,
}: {
  name: string;
  value: number;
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
        step="1"
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
      />
      <button
        className="secondary"
        aria-label={"Increase " + name}
        onClick={() => onChange(value + 1)}
      >
        +
      </button>
    </div>
  );
}
