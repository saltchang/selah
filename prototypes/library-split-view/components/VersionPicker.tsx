import { keyText, kinds, langs, type Hit } from "../../data";

type Props = {
  hit: Hit;
  link: (values: Record<string, string | number>) => string;
};

export default function VersionPicker({ hit, link }: Props) {
  return (
    <nav data-pz="VersionPicker" className="picker" aria-label="版本">
      {hit.work.versions.map((version) => (
        <a
          key={version.number}
          href={link({ version: version.number })}
          aria-current={
            version.number === hit.version.number ? "true" : undefined
          }
        >
          <span className="mono picker-key">{keyText(version.key)}</span>
          <span>
            {langs[version.lang]}
            <small>
              {kinds[version.kind]} · {version.number}
            </small>
          </span>
        </a>
      ))}
    </nav>
  );
}
