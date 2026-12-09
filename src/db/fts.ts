/**
 * Tokenize mixed Chinese/English text into FTS5-friendly space-separated terms.
 * Consecutive CJK runs emit both 2-character bigrams and individual characters
 * so short queries match reliably without external tokenizer extensions.
 */
export function tokenizeForFts(text: string): string {
  const cleaned = text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\u4e00-\u9fff]+/gu, " ")
    .trim();

  if (!cleaned) return "";

  const tokens: string[] = [];
  for (const part of cleaned.split(/\s+/)) {
    if (!part) continue;
    if (/^[\u4e00-\u9fff]+$/.test(part)) {
      if (part.length === 1) {
        tokens.push(part);
      } else {
        for (let i = 0; i < part.length - 1; i++) {
          tokens.push(part.slice(i, i + 2));
        }
        for (const ch of part) {
          tokens.push(ch);
        }
      }
    } else if (/[\u4e00-\u9fff]/.test(part)) {
      // Mixed alphanumeric + CJK chunk: split runs
      const segments = part.match(/[\u4e00-\u9fff]+|[a-z0-9]+/gi) ?? [];
      for (const seg of segments) {
        if (/^[\u4e00-\u9fff]+$/.test(seg)) {
          if (seg.length === 1) tokens.push(seg);
          else {
            for (let i = 0; i < seg.length - 1; i++) tokens.push(seg.slice(i, i + 2));
            for (const ch of seg) tokens.push(ch);
          }
        } else {
          tokens.push(seg);
        }
      }
    } else {
      tokens.push(part);
    }
  }
  return Array.from(new Set(tokens)).join(" ");
}

/**
 * Build a safe FTS5 MATCH query string joined with OR.
 */
export function buildFtsQuery(queryText: string): string {
  const cleaned = queryText
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\u4e00-\u9fff]+/gu, " ")
    .trim();
  if (!cleaned) return "";

  const terms: string[] = [];
  for (const part of cleaned.split(/\s+/)) {
    if (!part) continue;
    const segments = part.match(/[\u4e00-\u9fff]+|[a-z0-9]+/gi) ?? [];
    for (const seg of segments) {
      if (/^[\u4e00-\u9fff]+$/.test(seg)) {
        if (seg.length === 1) {
          terms.push(seg);
        } else {
          for (let i = 0; i < seg.length - 1; i++) {
            terms.push(seg.slice(i, i + 2));
          }
        }
      } else {
        terms.push(seg);
      }
    }
  }

  const unique = Array.from(new Set(terms)).slice(0, 16);
  return unique.map((t) => `"${t.replace(/"/g, "")}"`).join(" OR ");
}
