const normalizeToken = (value: string) =>
  value.replace(/^\ufeff/, "").trim().replace(/^["']+|["']+$/g, "");

const isEmail = (value: string) =>
  /^[^\s@]+@[^\s@]+\.[^\s@]+$/u.test(value);

const isIdentifier = (value: string) =>
  isEmail(value) || /^[^\s,;\t]+$/u.test(value);

const headers = new Set(["username", "user_name", "account", "email", "mail", "帳號", "信箱", "電子郵件"]);

function tokens(text: string) {
  return text.split(/[\r\n,;\t]+/).map(normalizeToken).filter(Boolean);
}

// A single line may contain several identifiers. In a table prefer one email per row.
export function parseCsvIdentifiers(text: string): string[] {
  const lines = text.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  return lines.flatMap(line => {
    const cells = tokens(line);
    if (!cells.length || cells.some(cell => headers.has(cell.toLowerCase()))) return [];
    if (lines.length === 1 && cells.every(isIdentifier)) return cells;
    return [cells.find(isEmail) ?? cells[0]];
  });
}

export function previewMemberImport(text: string) {
  const source = tokens(text);
  if (!source.length) return null;
  const seen = new Set<string>();
  const valid: string[] = [];
  const duplicated: string[] = [];
  const invalid: string[] = [];
  for (const username of source) {
    const key = username.toLowerCase();
    if (!isIdentifier(username)) invalid.push(username);
    else if (seen.has(key)) duplicated.push(username);
    else {
      seen.add(key);
      valid.push(username);
    }
  }
  return { valid, duplicated, invalid };
}
