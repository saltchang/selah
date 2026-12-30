export default function Mark({ text, q }: { text: string; q?: string }) {
  const at = q ? text.toLowerCase().indexOf(q.toLowerCase()) : -1;
  if (!q || at < 0) return <span data-pz="Mark">{text}</span>;
  return (
    <span data-pz="Mark">
      {text.slice(0, at)}
      <mark>{text.slice(at, at + q.length)}</mark>
      {text.slice(at + q.length)}
    </span>
  );
}
