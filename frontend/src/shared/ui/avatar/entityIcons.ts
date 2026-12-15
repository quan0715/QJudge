import { subjectIconNames, type SubjectIconName } from "@popcornt/ui";

export type EntityIconKey = SubjectIconName;

export function isEntityIconKey(value: string | null | undefined): value is EntityIconKey {
  return subjectIconNames.some(key => key === value);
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
  if (icon && Object.prototype.hasOwnProperty.call(LEGACY_KEYS, icon)) return LEGACY_KEYS[icon];
  return inferEntityIcon(name) ?? "q";
}
