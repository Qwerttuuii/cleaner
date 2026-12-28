// Links, emails, dates and number ranges are never changed
const PROTECT =
  /(https?:\/\/\S+|www\.\S+|\S+@\S+\.\w+|\b[\w-]+\.[a-z]{2,}\/\S*|\b\d+(?:[/–—-]\d+)+\b)/gi;

// Words joined by hyphens or slashes, e.g. "well-known", "fast/cheap"
const JOINED = /[\p{L}\p{M}\p{N}]+(?:[/-]+[\p{L}\p{M}\p{N}]+)+/gu;

export const COMMON = new Set([
  "e-commerce", "e-mail", "well-known", "and/or", "wi-fi", "covid-19",
]);

export type Found = { word: string; count: number };

export function scan(text: string): Found[] {
  const counts = new Map<string, number>();
  text.split(PROTECT).forEach((part, i) => {
    if (i % 2) return;
    for (const [match] of part.matchAll(JOINED)) {
      const word = match.toLowerCase();
      counts.set(word, (counts.get(word) ?? 0) + 1);
    }
  });
  return [...counts]
    .map(([word, count]) => ({ word, count }))
    .sort((a, b) => a.word.localeCompare(b.word));
}

export function clean(text: string, keep: Set<string>): string {
  return text
    .split(PROTECT)
    .map((part, i) => {
      if (i % 2) return part;
      return part
        .replace(/[ \t]*[—–][ \t]*/g, " ") // long dashes
        .replace(/(\S)[ \t]+(?:-{1,2}|\/)[ \t]+/g, "$1 ") // "word - word"
        .replace(JOINED, (w) =>
          keep.has(w.toLowerCase()) ? w : w.replace(/[/-]+/g, " ")
        )
        .replace(/(^|\s)[/-]+(?=\p{L})/gu, "$1") // "-word"
        .replace(/(\p{L})[/-]+(?=\s|[.,;:!?]|$)/gu, "$1"); // "word-"
    })
    .join("");
}