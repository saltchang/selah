import { keyText } from "../data";

export default function KeyTile({ value }: { value?: string }) {
  return (
    <span data-pz="KeyTile" className="key-tile mono">
      <span className="sr">調 </span>
      {keyText(value)}
    </span>
  );
}
