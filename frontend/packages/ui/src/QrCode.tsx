import { encode } from "uqr";

export type QrCodeProps = Readonly<{
  /** The text that the code holds, such as a URL. */
  value: string;
  /** What the code is for, which a screen reader reads. */
  label: string;
}>;

// The empty modules around the code, which ISO/IEC 18004 asks for.
const QUIET_ZONE = 4;

const modules = (data: readonly (readonly boolean[])[]): string =>
  data
    .flatMap((row, y) =>
      row.map((isDark, x) => (isDark ? `M${x} ${y}h1v1h-1z` : "")),
    )
    .join("");

/** A QR code, 192 px wide. Show its value as text too, for a member who cannot scan it. */
export function QrCode({ value, label }: QrCodeProps) {
  const { data, size } = encode(value, { ecc: "M", border: QUIET_ZONE });
  return (
    <svg
      role="img"
      aria-label={label}
      className="selah-qr-code"
      viewBox={`0 0 ${size} ${size}`}
      shapeRendering="crispEdges"
    >
      <path d={modules(data)} />
    </svg>
  );
}
