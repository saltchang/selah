// 全部是虛構的作品、人物與歌詞。
export type Section = { label: string; lines: string[] };
export type Version = {
  number: number;
  kind: "translation" | "arrangement" | "recording";
  lang: string;
  key?: string;
  bpm?: number;
  meter?: string;
  scores: string[];
  pages: number;
  credits: [string, string][];
  copyright?: string;
};
export type Work = {
  id: string;
  title: string;
  subtitle?: string;
  year?: number;
  lyricist: string;
  composer: string;
  scripture: string;
  themes: string[];
  background: string[];
  interpretation?: string;
  related: string[];
  lyrics: Record<string, Section[]>;
  versions: Version[];
};

export const langs: Record<string, string> = {
  zh: "中文",
  nan: "台語",
  en: "英文",
};
export const kinds = {
  translation: "翻譯版本",
  arrangement: "編曲版本",
  recording: "錄音版本",
};
export const scoreTypes: Record<string, string> = {
  staff: "五線譜",
  numbered: "簡譜",
  chord: "和弦譜",
  lead: "主領譜",
};
export const keyText = (key?: string) =>
  key ? key.replace("b", "♭").replace("#", "♯") : "—";

const copyright = "詞曲版權屬於原作者。僅供教會內部使用。";
const v = (
  number: number,
  lang: string,
  key: string,
  bpm: number,
  meter: string,
  scores: string,
  more: Partial<Version> = {},
): Version => ({
  number,
  kind: "translation",
  lang,
  key,
  bpm,
  meter,
  scores: scores.split(" "),
  pages: 2,
  credits: [],
  copyright,
  ...more,
});

export const works: Work[] = [
  {
    id: "still",
    title: "當四圍安靜",
    subtitle: "When All Is Still",
    year: 1893,
    lyricist: "艾德蒙・瑞恩",
    composer: "瑪莎・柯林",
    scripture: "詩篇 46:10",
    themes: ["安息", "信靠", "禱告"],
    background: [
      "瑞恩在一個港口小鎮教書。冬天的風暴讓船停了三個星期，鎮上的人每天傍晚聚在學校的教室，一起讀經與唱詩。",
      "他在第三個星期寫下這首詩。柯林第二年為它譜曲，原本只有鋼琴與兩個聲部。",
    ],
    interpretation:
      "前兩節留在很輕的音量，第二節的最後一句才漸強。副歌不要加快。",
    related: ["water", "watch"],
    lyrics: {
      zh: [
        {
          label: "主歌 1",
          lines: [
            "當四圍安靜　風也停下",
            "我把手中的事放在一旁",
            "窗外最後一盞燈還亮著",
            "祢已經在這裡等我",
          ],
        },
        {
          label: "副歌",
          lines: ["安靜　安靜　我的心", "祢的聲音比浪更深", "一夜過去　岸還在"],
        },
        {
          label: "主歌 2",
          lines: [
            "潮水退去　沙灘留下",
            "昨天的腳印已經撫平",
            "我從這裡再走一次",
          ],
        },
      ],
      nan: [
        {
          label: "主歌 1",
          lines: [
            "四圍恬靜　風嘛歇睏",
            "我共手頭的代誌囥一邊",
            "你已經佇遮等我",
          ],
        },
        { label: "副歌", lines: ["恬靜　恬靜　我的心", "你的聲比海湧較深"] },
      ],
      en: [
        {
          label: "主歌 1",
          lines: [
            "When all is still, the wind lies down",
            "I set the work of day aside",
            "One window keeps its lamp alight",
            "And you are waiting here",
          ],
        },
        {
          label: "副歌",
          lines: [
            "Be still, be still, my restless heart",
            "Your voice is deeper than the tide",
          ],
        },
      ],
    },
    versions: [
      v(101, "zh", "Eb", 72, "3/4", "staff numbered chord", {
        pages: 3,
        credits: [["翻譯", "沈以晴"]],
      }),
      v(102, "zh", "D", 72, "3/4", "chord lead", {
        kind: "arrangement",
        credits: [
          ["翻譯", "沈以晴"],
          ["編曲", "何牧原"],
        ],
      }),
      v(103, "zh", "G", 80, "4/4", "lead", {
        kind: "recording",
        credits: [["演出", "晨岸合唱團"]],
      }),
      v(214, "nan", "D", 70, "3/4", "staff numbered", {
        credits: [["翻譯", "顧長青"]],
      }),
      v(215, "en", "Eb", 72, "3/4", "staff", { pages: 3 }),
    ],
  },
  {
    id: "water",
    title: "安靜的水邊",
    subtitle: "Beside the Quiet Water",
    year: 1921,
    lyricist: "白若溪",
    composer: "白若溪",
    scripture: "詩篇 23:2",
    themes: ["安息", "引導"],
    background: [
      "白若溪為一所山區小學的早會寫下這首歌，讓學生在上課前一起唱。",
    ],
    related: ["still", "walk"],
    lyrics: {
      zh: [
        {
          label: "主歌 1",
          lines: ["祢領我到安靜的水邊", "草還帶著昨夜的露", "我坐下　不再趕路"],
        },
        { label: "副歌", lines: ["水聲慢慢　日光慢慢", "祢的步伐剛好是我的"] },
      ],
      en: [
        {
          label: "主歌 1",
          lines: [
            "You lead me by the quiet water",
            "The grass still holds the dew of night",
          ],
        },
      ],
    },
    versions: [
      v(118, "zh", "F", 84, "4/4", "staff numbered chord"),
      v(119, "zh", "G", 84, "4/4", "chord", {
        kind: "arrangement",
        credits: [["編曲", "何牧原"]],
      }),
      v(230, "en", "F", 84, "4/4", "staff", {
        credits: [["翻譯", "伊蓮・馬洛"]],
      }),
    ],
  },
  {
    id: "morning",
    title: "晨光照進小窗",
    subtitle: "Morning at the Window",
    year: 1908,
    lyricist: "伊蓮・馬洛",
    composer: "托比・雷恩",
    scripture: "詩篇 5:3",
    themes: ["讚美", "早晨"],
    background: [
      "馬洛在療養院工作時，每天早上為病人拉開窗簾。她把那個動作寫成了第一句。",
    ],
    related: ["days"],
    lyrics: {
      zh: [
        {
          label: "主歌 1",
          lines: ["晨光照進小窗", "照見桌上的杯與餅", "屋裡這麼安靜　我卻想唱"],
        },
        { label: "副歌", lines: ["新的一天　新的憐憫", "我開窗　我開口"] },
      ],
      en: [
        {
          label: "主歌 1",
          lines: ["Morning at the window", "Finds the table and the bread"],
        },
      ],
    },
    versions: [
      v(7, "zh", "C", 96, "4/4", "staff numbered"),
      v(8, "zh", "D", 104, "4/4", "chord lead", { kind: "arrangement" }),
      v(207, "en", "C", 96, "4/4", "staff"),
    ],
  },
  {
    id: "lamp",
    title: "山谷裡的燈",
    subtitle: "A Lamp in the Valley",
    year: 1954,
    lyricist: "顧長青",
    composer: "何牧原",
    scripture: "詩篇 119:105",
    themes: ["引導", "信靠"],
    background: ["這首歌為一場夜間的步行禱告而寫，原本沒有伴奏。"],
    related: ["walk", "watch"],
    lyrics: {
      zh: [
        { label: "主歌 1", lines: ["山谷裡有一盞燈", "不大　剛好照見下一步"] },
        { label: "副歌", lines: ["一步　再一步", "燈一直都在前面"] },
      ],
    },
    versions: [
      v(45, "zh", "Am", 66, "6/8", "staff chord"),
      v(46, "nan", "Gm", 66, "6/8", "numbered"),
    ],
  },
  {
    id: "days",
    title: "數算每一日",
    subtitle: "Numbering Our Days",
    year: 1977,
    lyricist: "沈以晴",
    composer: "托比・雷恩",
    scripture: "詩篇 90:12",
    themes: ["感恩", "早晨"],
    background: ["沈以晴為教會的年終聚會寫下這首詩。"],
    related: ["morning"],
    lyrics: {
      zh: [
        { label: "主歌 1", lines: ["教我數算每一日", "像數算手心的穀粒"] },
        { label: "副歌", lines: ["不多　不少", "今天的份　今天領受"] },
      ],
    },
    versions: [v(63, "zh", "Bb", 108, "4/4", "staff numbered chord lead")],
  },
  {
    id: "clay",
    title: "泥土與手",
    subtitle: "Clay and Hands",
    year: 1986,
    lyricist: "何牧原",
    composer: "何牧原",
    scripture: "以賽亞書 64:8",
    themes: ["奉獻", "信靠"],
    background: ["何牧原參觀一間陶坊後寫下這首歌。"],
    related: [],
    lyrics: {
      zh: [
        { label: "主歌 1", lines: ["我是泥土　祢是手", "轉動的時候我不說話"] },
        { label: "副歌", lines: ["壓下　扶起", "都在祢手裡"] },
      ],
    },
    versions: [
      v(88, "zh", "E", 76, "4/4", "chord lead"),
      v(89, "en", "E", 76, "4/4", "lead", {
        credits: [["翻譯", "伊蓮・馬洛"]],
      }),
    ],
  },
  {
    id: "watch",
    title: "夜間的守望",
    subtitle: "Watch of the Night",
    year: 1862,
    lyricist: "佚名",
    composer: "瑪莎・柯林",
    scripture: "詩篇 130:6",
    themes: ["禱告", "安息"],
    background: ["歌詞來自一本手抄的詩集，作者沒有留下名字。"],
    related: ["still", "lamp"],
    lyrics: {
      zh: [
        { label: "主歌 1", lines: ["守夜的人等候天亮", "我等候祢　比他更久"] },
        { label: "副歌", lines: ["天要亮了", "天就要亮了"] },
      ],
    },
    versions: [v(130, "zh", "F#m", 60, "4/4", "staff numbered", { pages: 1 })],
  },
  {
    id: "walk",
    title: "一同走這路",
    subtitle: "Walking This Road Together",
    year: 2004,
    lyricist: "白若溪",
    composer: "何牧原",
    scripture: "傳道書 4:9",
    themes: ["團契", "引導"],
    background: ["兩間相鄰的教會第一次聯合聚會時唱了這首歌。"],
    related: ["water", "lamp"],
    lyrics: {
      zh: [
        {
          label: "主歌 1",
          lines: ["路很長　所以我們一起走", "你累的時候　我提你的燈"],
        },
        { label: "副歌", lines: ["一同走　一同停", "一同抵達"] },
      ],
    },
    versions: [
      v(151, "zh", "G", 116, "4/4", "chord lead"),
      v(152, "nan", "G", 116, "4/4", "numbered chord"),
    ],
  },
];

export const all = works.flatMap((work) =>
  work.versions.map((version) => ({ work, version })),
);
export type Hit = (typeof all)[number];
export const find = (number: number | string | null) =>
  all.find((x) => String(x.version.number) === String(number)) ?? all[0];
export const workById = (id: string | null) =>
  works.find((w) => w.id === id) ?? works[0];
export const lyricsOf = ({ work, version }: Hit) =>
  work.lyrics[version.lang] ?? Object.values(work.lyrics)[0];
export const byLang = (versions: Version[]) =>
  Object.keys(langs)
    .map((lang) => ({
      lang,
      versions: versions.filter((x) => x.lang === lang),
    }))
    .filter((group) => group.versions.length > 0);

export const defaultRecents: [number, string][] = [
  [118, "昨天"],
  [45, "3 天前"],
  [63, "上週日"],
  [152, "12 月 18 日"],
];

export type Filters = Record<string, string[]>;
const uniq = (values: string[]) => [...new Set(values)];
const bpmBand = (bpm = 0) => (bpm < 76 ? "slow" : bpm < 100 ? "mid" : "fast");
const facetValues: Record<string, (hit: Hit) => string[]> = {
  key: ({ version }) => [version.key ?? ""],
  bpm: ({ version }) => [bpmBand(version.bpm)],
  meter: ({ version }) => [version.meter ?? ""],
  lang: ({ version }) => [version.lang],
  theme: ({ work }) => work.themes,
  score: ({ version }) => version.scores,
};
const options = (id: string, label = (value: string) => value) =>
  uniq(all.flatMap(facetValues[id]))
    .sort()
    .map((value) => ({ value, label: label(value) }));
export const facets = [
  { id: "key", label: "調", options: options("key", keyText) },
  {
    id: "bpm",
    label: "速度",
    options: [
      { value: "slow", label: "75 BPM 以下" },
      { value: "mid", label: "76–99 BPM" },
      { value: "fast", label: "100 BPM 以上" },
    ],
  },
  { id: "meter", label: "拍號", options: options("meter") },
  { id: "lang", label: "語言", options: options("lang", (x) => langs[x]) },
  { id: "theme", label: "主題", options: options("theme") },
  {
    id: "score",
    label: "譜種",
    options: options("score", (x) => scoreTypes[x]),
  },
];
export const optionLabel = (facet: string, value: string) =>
  facets.find((f) => f.id === facet)?.options.find((o) => o.value === value)
    ?.label ?? value;

const has = (text: string | undefined, q: string) =>
  Boolean(text && text.toLowerCase().includes(q.toLowerCase()));

export function search(q: string, filters: Filters = {}) {
  const active = Object.entries(filters).filter(
    ([, values]) => values.length > 0,
  );
  const passes = (hit: Hit) =>
    active.every(([id, values]) =>
      facetValues[id](hit).some((value) => values.includes(value)),
    );
  const lineOf = (hit: Hit) =>
    lyricsOf(hit)
      .flatMap((section) => section.lines)
      .find((line) => has(line, q));
  const direct = (work: Work) =>
    has(work.title, q) ||
    has(work.subtitle, q) ||
    has(work.lyricist, q) ||
    has(work.composer, q) ||
    has(work.scripture, q) ||
    work.themes.some((t) => has(t, q));
  const isNumber = /^\d+$/.test(q);
  const results = works
    .map((work) => {
      const versions = work.versions.filter(
        (version) =>
          passes({ work, version }) &&
          (!isNumber || String(version.number).startsWith(q)),
      );
      return { work, versions };
    })
    .filter(
      ({ work, versions }) =>
        versions.length > 0 && (!q || isNumber || direct(work)),
    );
  const lyrics =
    q && !isNumber
      ? all
          .filter(passes)
          .map((hit) => ({ ...hit, line: lineOf(hit) ?? "" }))
          .filter((hit) => hit.line)
      : [];
  const names = uniq(works.flatMap((w) => [w.lyricist, w.composer]));
  const plain = q && active.length === 0;
  const people = plain
    ? names
        .filter((name) => has(name, q))
        .map((name) => ({
          name,
          count: works.filter((w) => w.lyricist === name || w.composer === name)
            .length,
        }))
    : [];
  const themes = plain
    ? uniq(works.flatMap((w) => w.themes))
        .filter((name) => has(name, q))
        .map((name) => ({
          name,
          count: works.filter((w) => w.themes.includes(name)).length,
        }))
    : [];
  return { results, lyrics, people, themes };
}
