import { keyText, lyricsOf, type Hit } from "../data";

const heads = [0, 2, 4, 1, 3, 5, 2, 0, 4, 3, 1, 2];
const notes = ["C", "D♭", "D", "E♭", "E", "F", "F♯", "G", "A♭", "A", "B♭", "B"];
const chordsOf = (key = "C") => {
  const root = notes.indexOf(keyText(key.replace("m", "")));
  return [0, 5, 7, 9].map(
    (step) => notes[(root + step) % 12] + (step === 9 ? "m" : ""),
  );
};

function Notes({
  row,
  seed,
  type,
}: {
  row: number;
  seed: number;
  type: string;
}) {
  return heads.map((_, i) => {
    const step = heads[(i * 5 + row * 3 + seed) % heads.length];
    const x = 88 + i * 40;
    if (type === "numbered")
      return (
        <text key={i} x={x} y={24} className="sheet-digit">
          {step + 1}
        </text>
      );
    if (type === "chord") return null;
    const y = 34 - step * 4;
    return (
      <g key={i}>
        <ellipse
          cx={x}
          cy={y}
          rx={5}
          ry={3.6}
          transform={`rotate(-20 ${x} ${y})`}
        />
        <path d={`M${x + 4.5} ${y}v-24`} />
      </g>
    );
  });
}

function Row({
  row,
  hit,
  page,
  type,
}: {
  row: number;
  hit: Hit;
  page: number;
  type: string;
}) {
  const lines = lyricsOf(hit).flatMap((section) => section.lines);
  const seed = hit.version.number + page * 7;
  const staff = type === "staff" || type === "lead";
  return (
    <g transform={`translate(0 ${150 + row * 112})`}>
      {staff &&
        [0, 8, 16, 24, 32].map((y) => <path key={y} d={`M50 ${y}H550`} />)}
      {type !== "staff" &&
        [0, 1, 2, 3].map((i) => (
          <text
            key={i}
            x={88 + i * 120}
            y={staff ? -24 : -4}
            className="sheet-chord"
          >
            {chordsOf(hit.version.key)[(i + row + seed) % 4]}
          </text>
        ))}
      <Notes row={row} seed={seed} type={type} />
      <text x={88} y={62} className="sheet-lyric">
        {lines[(row + (page - 1) * 6) % lines.length]}
      </text>
    </g>
  );
}

type Props = { hit: Hit; type: string; page: number };

export default function ScoreSheet({ hit, type, page }: Props) {
  const { work, version } = hit;
  return (
    <svg
      data-pz="ScoreSheet"
      className="sheet"
      viewBox="0 0 600 848"
      role="img"
      aria-label={`${work.title}，第 ${page} 頁`}
    >
      <text x={300} y={62} className="sheet-title">
        {page === 1 ? work.title : ""}
      </text>
      <text x={50} y={96} className="sheet-small">
        {keyText(version.key)}　{version.meter}　♩= {version.bpm}
      </text>
      {[0, 1, 2, 3, 4, 5].map((row) => (
        <Row key={row} row={row} hit={hit} page={page} type={type} />
      ))}
      <text x={300} y={826} className="sheet-small sheet-mid">
        {page}
      </text>
    </svg>
  );
}
