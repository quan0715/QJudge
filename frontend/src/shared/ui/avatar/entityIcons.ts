/**
 * QJudge subject glyphs for classroom and question-bank marks.
 *
 * Drawn on the 32×32 tile of `EntityMark`, inside a 6–26 live area, in the
 * brand's heavy geometric weight: 2.5 strokes with square caps and miter
 * joins, solid fills where a shape has to read at 20px.
 */

export type GlyphPart =
  | { fill: string; evenOdd?: boolean }
  | { stroke: string; width?: number };

export const GLYPH_STROKE = 2.5;

const rect = (x: number, y: number, w: number, h: number) =>
  `M${x} ${y}H${x + w}V${y + h}H${x}Z`;

/** Clockwise like `rect`, so overlapping shapes in one path fill as a union. */
const circle = (cx: number, cy: number, r: number) =>
  `M${cx - r} ${cy}A${r} ${r} 0 1 1 ${cx + r} ${cy}A${r} ${r} 0 1 1 ${cx - r} ${cy}Z`;

/** Ellipse rotated by `deg` around its centre. */
function ellipse(cx: number, cy: number, rx: number, ry: number, deg: number) {
  const a = (deg * Math.PI) / 180;
  const dx = +(rx * Math.cos(a)).toFixed(3);
  const dy = +(rx * Math.sin(a)).toFixed(3);
  return `M${cx - dx} ${cy - dy}A${rx} ${ry} ${deg} 1 1 ${cx + dx} ${cy + dy}A${rx} ${ry} ${deg} 1 1 ${cx - dx} ${cy - dy}Z`;
}

const GLYPHS = {
  /** The QJudge Q: the brand mark itself, for anything without a subject. */
  q: [
    { fill: "M19.21 23.31A8.29 8.6 0 1 1 22.23 19.9L19.89 17.55A5.24 5.67 0 1 0 17.05 21.15Z" },
    { fill: "M15.28 18.74Q15.42 18.5 16.71 18.5Q18.52 18.5 20.96 19.93L25.1 24.26Q25.44 24.6 24.96 24.6L21.78 24.6Q21.4 24.6 21.06 24.26L16.04 19.12Q15.19 19.02 15.28 18.74Z" },
  ],
  code: [{ stroke: "M13 9L7 16L13 23M19 9L25 16L19 23" }],
  terminal: [{ stroke: "M8 9.5L14 15.5L8 21.5M16.5 22H24" }],
  structure: [
    { fill: `${rect(13, 6.5, 6, 6)}${rect(7, 19.5, 6, 6)}${rect(19, 19.5, 6, 6)}` },
    { stroke: "M16 12.5V16M10 19.5V16H22V19.5", width: 2 },
  ],
  algorithm: [
    { fill: `${rect(11, 6, 10, 5.5)}M16 15L21.5 20.5L16 26L10.5 20.5Z` },
    { stroke: "M16 11.5V15", width: 2 },
  ],
  database: [
    { fill: ellipse(16, 9.5, 8, 3, 0) },
    { fill: "M8 11.5A8 3 0 0 0 24 11.5V16A8 3 0 0 1 8 16Z" },
    { fill: "M8 18A8 3 0 0 0 24 18V22.5A8 3 0 0 1 8 22.5Z" },
  ],
  network: [
    { stroke: "M16 9L9 22.5H23Z", width: 2 },
    { fill: `${circle(16, 8.5, 3.25)}${circle(8.75, 22.75, 3.25)}${circle(23.25, 22.75, 3.25)}` },
  ],
  web: [{ stroke: `${circle(16, 16, 9)}${ellipse(16, 16, 9, 4, 90)}M7 16H25` }],
  math: [{ stroke: "M23.5 8H9L16 16L9 24H23.5" }],
  chart: [{ stroke: "M7.25 7V24.75H25M11 20L15 14.5L18.5 18L24.5 10" }],
  ai: [{ fill: "M16 6C16.6 12.4 19.6 15.4 26 16C19.6 16.6 16.6 19.6 16 26C15.4 19.6 12.4 16.6 6 16C12.4 15.4 15.4 12.4 16 6Z" }],
  chip: [
    { fill: rect(10.5, 10.5, 11, 11) },
    { stroke: "M13.5 6.5V10M18.5 6.5V10M13.5 22V25.5M18.5 22V25.5M6.5 13.5H10M6.5 18.5H10M22 13.5H25.5M22 18.5H25.5", width: 2 },
  ],
  security: [
    { stroke: "M11.5 14V11.5A4.5 4.5 0 0 1 20.5 11.5V14" },
    { fill: `${rect(8, 14, 16, 11)}${rect(14.75, 17.5, 2.5, 4)}`, evenOdd: true },
  ],
  cloud: [{ fill: `${circle(11, 19, 4)}${circle(16.5, 14, 6)}${circle(21.5, 18.5, 4.5)}${rect(11, 17, 10.5, 6)}` }],
  mobile: [{ stroke: `${rect(10.25, 6.25, 11.5, 19.5)}M14 21.5H18` }],
  science: [{ stroke: "M12.5 7.25H19.5M14 7.25V13.5L8 24.75H24L18 13.5V7.25" }, { fill: "M10.6 20H21.4L23 23.5H9Z" }],
  physics: [
    { stroke: `${ellipse(16, 16, 10, 3.5, 0)}${ellipse(16, 16, 10, 3.5, 60)}${ellipse(16, 16, 10, 3.5, -60)}`, width: 1.75 },
    { fill: circle(16, 16, 2.25) },
  ],
  language: [{ stroke: "M7.25 8.25H24.75V20.75H15L10.25 24.5V20.75H7.25Z" }, { stroke: "M11 12.75H21M11 16.5H17", width: 2 }],
  book: [{ fill: "M15 9.5L7 7.5V22L15 24.5ZM17 9.5L25 7.5V22L17 24.5Z" }],
  design: [{ fill: `${circle(11.5, 11.5, 4.75)}${rect(15.5, 15.5, 9.5, 9.5)}` }],
  trophy: [
    { fill: "M11 7H21V12.5A5 5 0 0 1 11 12.5Z" },
    { stroke: "M11 9.25H8V11A3.25 3.25 0 0 0 11 14.5M21 9.25H24V11A3.25 3.25 0 0 1 21 14.5", width: 2 },
    { fill: `${rect(14.75, 17.5, 2.5, 4)}${rect(11, 21.5, 10, 3.5)}` },
  ],
  idea: [{ fill: `${circle(16, 12.5, 6.5)}${rect(12.75, 15, 6.5, 6)}${rect(13.5, 22.75, 5, 2.5)}` }],
} satisfies Record<string, GlyphPart[]>;

export type EntityIconKey = keyof typeof GLYPHS;

/** Picker order: the brand mark, then subjects roughly from code outwards. */
export const ENTITY_ICON_KEYS = Object.keys(GLYPHS) as EntityIconKey[];

export function glyphParts(key: EntityIconKey): GlyphPart[] {
  return GLYPHS[key];
}

export function isEntityIconKey(value: string | null | undefined): value is EntityIconKey {
  return !!value && Object.prototype.hasOwnProperty.call(GLYPHS, value);
}

/** Keys saved by the retired Carbon icon picker, kept so earlier choices still show. */
const LEGACY_KEYS: Record<string, EntityIconKey> = {
  education: "book",
  book: "book",
  catalog: "book",
  portfolio: "book",
  pen: "language",
  language: "language",
  microscope: "science",
  chemistry: "science",
  calculator: "math",
  globe: "web",
  earth: "web",
  compass: "web",
  code: "code",
  development: "code",
  laptop: "code",
  terminal: "terminal",
  database: "database",
  cloud: "cloud",
  treeview: "structure",
  chartline: "chart",
  reportdata: "chart",
  skilllevel: "algorithm",
  idea: "idea",
  colorpalette: "design",
  collaborate: "network",
  tools: "chip",
  trophy: "trophy",
  star: "trophy",
  rocket: "trophy",
};

/**
 * Words in a name that point to a subject, most specific first. Latin words
 * match whole words; CJK words match anywhere.
 */
const NAME_HINTS: Array<[EntityIconKey, string[]]> = [
  ["trophy", ["競賽", "競程", "contest", "competitive", "icpc", "apcs", "olympiad", "コンテスト", "競技", "대회"]],
  ["structure", ["資料結構", "数据结构", "data structure", "data structures", "データ構造", "자료구조"]],
  ["algorithm", ["演算法", "算法", "algorithm", "algorithms", "アルゴリズム", "알고리즘"]],
  ["database", ["資料庫", "数据库", "database", "databases", "sql", "データベース", "데이터베이스"]],
  ["ai", ["人工智慧", "人工智能", "機器學習", "机器学习", "深度學習", "ai", "machine learning", "deep learning", "機械学習", "인공지능", "머신러닝"]],
  ["security", ["資安", "資訊安全", "密碼學", "security", "cryptography", "セキュリティ", "暗号", "보안"]],
  ["network", ["網路", "網絡", "网络", "network", "networks", "networking", "ネットワーク", "네트워크"]],
  ["web", ["網頁", "前端", "web", "html", "css", "javascript", "frontend", "ウェブ", "웹"]],
  ["cloud", ["雲端", "云计算", "cloud", "devops", "クラウド", "클라우드"]],
  ["mobile", ["行動應用", "移動", "mobile", "android", "ios", "app", "apps", "モバイル", "모바일"]],
  ["terminal", ["命令列", "終端", "linux", "unix", "shell", "command line"]],
  ["chip", ["作業系統", "操作系统", "計算機組織", "計算機結構", "數位邏輯", "嵌入式", "os", "operating system", "operating systems", "computer architecture", "digital logic", "embedded", "オペレーティングシステム", "운영체제"]],
  ["chart", ["統計", "资料科学", "資料科學", "數據分析", "statistics", "data science", "analytics", "통계"]],
  ["math", ["數學", "数学", "微積分", "微积分", "線性代數", "离散", "離散", "math", "maths", "mathematics", "calculus", "algebra", "discrete", "수학"]],
  ["physics", ["物理", "physics", "물리"]],
  ["science", ["化學", "化学", "生物", "科學", "科学", "chemistry", "biology", "science", "과학"]],
  ["code", ["程式", "程序设计", "编程", "計算機概論", "计算机", "programming", "coding", "code", "python", "java", "c++", "c#", "rust", "golang", "cs", "computer science", "プログラミング", "프로그래밍", "코딩"]],
  ["design", ["設計", "设计", "美術", "藝術", "design", "art", "デザイン", "디자인"]],
  ["language", ["英文", "英語", "英语", "國文", "語文", "寫作", "日文", "韓文", "english", "writing", "language", "国語", "국어", "영어"]],
  ["idea", ["專題", "创新", "創意", "project", "capstone", "innovation", "プロジェクト", "프로젝트"]],
  ["book", ["閱讀", "文學", "读书", "讀書", "reading", "literature", "読書", "독서"]],
];

const LATIN = /^[\x20-\x7e]+$/;

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

const NAME_MATCHERS: Array<[EntityIconKey, (name: string) => boolean]> = NAME_HINTS.map(([key, words]) => {
  const latin = words.filter((word) => LATIN.test(word));
  const other = words.filter((word) => !LATIN.test(word));
  // Word edges that also hold for "c++" and "c#".
  const pattern = latin.length
    ? new RegExp(`(?:^|[^a-z0-9])(?:${latin.map(escapeRegExp).join("|")})(?![a-z0-9])`, "i")
    : null;
  return [key, (name: string) => other.some((word) => name.includes(word)) || (pattern?.test(name) ?? false)];
});

/** The subject a name suggests, if any. */
export function inferEntityIcon(name: string): EntityIconKey | null {
  const normalized = name.toLowerCase();
  return NAME_MATCHERS.find(([, matches]) => matches(normalized))?.[0] ?? null;
}

/**
 * The glyph to draw: the saved choice, else a key from the retired picker,
 * else what the name suggests, else the Q.
 */
export function resolveEntityIcon(icon: string | null | undefined, name: string): EntityIconKey {
  if (isEntityIconKey(icon)) return icon;
  if (icon && LEGACY_KEYS[icon]) return LEGACY_KEYS[icon];
  return inferEntityIcon(name) ?? "q";
}
