export function StatusPill({
  status,
  prefix = "",
}: {
  status: string;
  prefix?: string;
}) {
  return (
    <span className={"status status-" + status}>
      {prefix}
      {status}
    </span>
  );
}
