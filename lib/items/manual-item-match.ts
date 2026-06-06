export type ManualItemSuggestion = {
  itemId: string;
  label: string;
  normalizedLabel: string;
  score: number;
};

const junkPattern = /[.,;:_-]+/g;
const multiSpacePattern = /\s+/g;

export function removeVietnameseDiacritics(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D");
}

export function normalizeManualItemInput(value: string) {
  return removeVietnameseDiacritics(value)
    .replace(junkPattern, " ")
    .replace(multiSpacePattern, " ")
    .trim()
    .toLowerCase();
}

export function cleanManualItemInput(value: string) {
  return value
    .replace(junkPattern, " ")
    .replace(multiSpacePattern, " ")
    .trim();
}

export function canonicalizeManualItemName(value: string) {
  const cleaned = cleanManualItemInput(value);
  if (!cleaned) return "";
  return cleaned
    .split(" ")
    .map((token) => (token ? token.charAt(0).toUpperCase() + token.slice(1).toLowerCase() : ""))
    .join(" ");
}

function tokenSet(value: string) {
  return new Set(normalizeManualItemInput(value).split(" ").filter(Boolean));
}

function overlapScore(query: string, label: string) {
  const queryTokens = tokenSet(query);
  const labelTokens = tokenSet(label);
  if (queryTokens.size === 0 || labelTokens.size === 0) return 0;
  let hits = 0;
  queryTokens.forEach((token) => {
    if (labelTokens.has(token)) hits += 1;
  });
  return hits / Math.max(queryTokens.size, labelTokens.size);
}

function startsWithScore(query: string, label: string) {
  const normalizedQuery = normalizeManualItemInput(query);
  const normalizedLabel = normalizeManualItemInput(label);
  if (!normalizedQuery || !normalizedLabel) return 0;
  if (normalizedLabel === normalizedQuery) return 1;
  if (normalizedLabel.startsWith(normalizedQuery)) return 0.9;
  if (normalizedLabel.includes(normalizedQuery)) return 0.75;
  return 0;
}

export function scoreManualItemSimilarity(query: string, label: string) {
  const normalizedQuery = normalizeManualItemInput(query);
  const normalizedLabel = normalizeManualItemInput(label);
  if (!normalizedQuery || !normalizedLabel) return 0;
  if (normalizedLabel === normalizedQuery) return 1;
  return Math.max(startsWithScore(query, label), overlapScore(query, label));
}

export function findManualItemSuggestions<T extends { itemId: string; label: string }>(query: string, options: T[], limit = 8) {
  const normalizedQuery = normalizeManualItemInput(query);
  if (!normalizedQuery) {
    return options.slice(0, limit).map((option) => ({
      itemId: option.itemId,
      label: option.label,
      normalizedLabel: normalizeManualItemInput(option.label),
      score: 0,
    })) satisfies ManualItemSuggestion[];
  }

  return options
    .map((option) => ({
      itemId: option.itemId,
      label: option.label,
      normalizedLabel: normalizeManualItemInput(option.label),
      score: scoreManualItemSimilarity(query, option.label),
    }))
    .filter((option) => option.score >= 0.45)
    .sort((left, right) => right.score - left.score || left.label.localeCompare(right.label, "vi"))
    .slice(0, limit);
}

export function isManualItemNameAllowed(value: string) {
  const cleaned = cleanManualItemInput(value);
  if (cleaned.length < 3) return false;
  if (/^\d+$/.test(cleaned)) return false;
  if (!/[a-zA-ZÀ-ỹ]/.test(cleaned)) return false;
  return true;
}
