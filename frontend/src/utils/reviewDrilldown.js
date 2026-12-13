import { api } from "../api/client.js";

export const ASPECT_KEYWORDS = {
  delivery_time: ["delivery", "late", "delay", "delayed", "fast", "on time", "eta", "bahut late", "der se", "jaldi", "time pe", "arrived"],
  food_quality: ["food", "taste", "cold", "stale", "fresh", "portion", "hygiene", "kharab", "thanda", "swaad", "quality", "hot", "tasty"],
  packaging: ["spilled", "leaked", "damaged", "sealed", "packing", "packaging", "gir gaya"],
  order_accuracy: ["wrong item", "missing item", "incomplete", "galat order", "item nahi aaya", "missing", "wrong"],
  delivery_partner: ["rider", "delivery boy", "partner", "rude", "called", "cancelled", "behaviour", "polite"],
  app_experience: ["app", "crash", "bug", "glitch", "login", "payment failed", "tracking", "slow", "update", "hang"],
  customer_support: ["support", "refund", "chat", "response", "resolve", "complaint", "paisa wapas", "help", "agent"],
  pricing_fees: ["delivery fee", "platform fee", "surge", "hidden charges", "expensive", "costly", "mehnga", "price", "fees", "charges", "cheap"],
  offers: ["coupon", "discount", "offer", "promo code", "membership", "not working", "gold", "one"],
};

const POSITIVE_CUES = new Set([
  "great", "good", "fast", "quick", "fresh", "hot", "tasty", "delicious",
  "helpful", "polite", "responsive", "smooth", "easy", "affordable", "cheap",
  "discount", "offer", "awesome", "amazing", "best", "love", "loved", "refunded",
  "timely", "clean", "neat", "reliable", "friendly", "improved", "works",
  "jaldi", "swaad", "badiya", "mast", "sasta",
]);

const NEGATIVE_CUES = new Set([
  "late", "delay", "delayed", "slow", "cold", "stale", "bad", "worst", "terrible",
  "awful", "rude", "crash", "crashed", "crashes", "bug", "bugs", "glitch",
  "expensive", "costly", "overpriced", "missing", "wrong", "spilled", "leaked",
  "pathetic", "useless", "unhelpful", "ignored", "never", "horrible", "poor",
  "disappointing", "broken", "freeze", "frozen", "wait", "waited",
  "kharab", "thanda", "mehnga", "galat", "bakwas", "ganda",
]);

const NEGATION_WORDS = new Set(["not", "never", "no", "hardly", "barely", "didnt", "didn't", "isnt", "isn't", "wasnt", "wasn't", "nahi", "nhi", "mat"]);

// Simple client-side cache keyed by excludeLowQuality flag
const _reviewCache = new Map();

export function clearDrilldownCache() {
  _reviewCache.clear();
}

export function peekAnalyzedReviews(excludeLowQuality = false) {
  const key = Boolean(excludeLowQuality);
  return _reviewCache.has(key) ? _reviewCache.get(key) : null;
}

/**
 * RFC-4180 CSV parser handling quoted commas, newlines inside quotes, and escaped "".
 */
export function parseCsvRecords(csvText) {
  const rows = [];
  let row = [];
  let field = "";
  let inQuotes = false;

  for (let i = 0; i < csvText.length; i += 1) {
    const ch = csvText[i];
    const next = csvText[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\r" && next === "\n") {
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
      i += 1;
    } else if (ch === "\n" || ch === "\r") {
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else {
      field += ch;
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  if (rows.length < 2) return [];
  const headers = rows[0].map((h) => h.trim());
  const records = [];

  for (let r = 1; r < rows.length; r += 1) {
    const vals = rows[r];
    if (vals.length === 1 && !vals[0].trim()) continue;
    const obj = {};
    headers.forEach((h, idx) => {
      obj[h] = vals[idx] ?? "";
    });
    records.push({
      id: r,
      app_name: obj.app_name || "",
      date: obj.date || "",
      rating: Number(obj.rating) || 0,
      hf_label: (obj.hf_label || "neutral").toLowerCase(),
      hf_confidence: Number(obj.hf_confidence) || 0,
      hf_signed_score: Number(obj.hf_signed_score) || 0,
      vader_label: (obj.vader_label || "neutral").toLowerCase(),
      emotion_label: (obj.emotion_label || "neutral").toLowerCase(),
      city: obj.city || "",
      order_type: obj.order_type || "",
      is_low_quality: String(obj.is_low_quality).toLowerCase() === "true",
      quality_flag_reason: obj.quality_flag_reason || "",
      original_text: obj.original_text || "",
    });
  }

  return records;
}

/**
 * Lazy-load analyzed reviews from the existing `/export/csv` endpoint and cache in memory.
 */
export async function fetchAnalyzedReviews(excludeLowQuality = false) {
  const key = Boolean(excludeLowQuality);
  if (_reviewCache.has(key)) {
    return _reviewCache.get(key);
  }
  const url = api.getExportCsvUrl(key);
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Could not load reviews (${res.status})`);
  }
  const text = await res.text();
  const parsed = parseCsvRecords(text);
  _reviewCache.set(key, parsed);
  return parsed;
}

/**
 * Split review text into sentence/contrast clauses matching backend aspect splitting.
 */
export function splitIntoClauses(text) {
  if (!text) return [];
  const rawSentences = text
    .split(/(?<=[.!?])\s+/)
    .flatMap((s) => s.split(/(?:,\s*|\s+)(?=(?:but|however|although|though|yet|lekin|par|magar)\b)|;\s*/i))
    .map((s) => s.trim())
    .filter(Boolean);
  return rawSentences.length > 0 ? rawSentences : [text];
}

export function clauseMatchesAspect(clause, aspect) {
  const keywords = ASPECT_KEYWORDS[(aspect || "").toLowerCase()] || [];
  if (keywords.length === 0) return false;
  const lower = clause.toLowerCase();
  return keywords.some((kw) => new RegExp(`\\b${kw}\\b`, "i").test(lower));
}

/**
 * Determine sentiment tint for a specific matched clause (falls back to review label).
 */
export function getClauseSentiment(clause, fallbackLabel = "neutral") {
  const words = (clause || "").toLowerCase().match(/[a-z']+/g) || [];
  let score = 0;

  for (let i = 0; i < words.length; i += 1) {
    const w = words[i];
    const prevNeg = i > 0 && NEGATION_WORDS.has(words[i - 1]);
    if (POSITIVE_CUES.has(w)) {
      score += prevNeg ? -1 : 1;
    } else if (NEGATIVE_CUES.has(w)) {
      score += prevNeg ? 1 : -1;
    }
  }

  if (score > 0) return "positive";
  if (score < 0) return "negative";
  return fallbackLabel || "neutral";
}

/**
 * Filter reviews for chart drill-down by app, sentiment, feature keyword, and optional date bounds.
 */
export function filterDrilldownReviews(reviews, { appName, sentiment, aspect, from, to }) {
  const targetApp = (appName || "").trim().toLowerCase();
  const targetSentiment = (sentiment || "").trim().toLowerCase();
  const targetAspect = (aspect || "").trim().toLowerCase();

  return reviews.filter((rev) => {
    if (targetApp && rev.app_name.toLowerCase() !== targetApp) return false;
    if (targetSentiment && rev.hf_label !== targetSentiment) return false;
    if (from || to) {
      const d = (rev.date || "").slice(0, 10);
      if (!d) return false;
      const minB = /^\d{4}-\d{2}$/.test(from || "") ? `${from}-01` : from;
      const maxB = /^\d{4}-\d{2}$/.test(to || "") ? `${to}-31` : to;
      if (minB && d < minB) return false;
      if (maxB && d > maxB) return false;
    }
    if (targetAspect) {
      const clauses = splitIntoClauses(rev.original_text);
      if (!clauses.some((c) => clauseMatchesAspect(c, targetAspect))) {
        return false;
      }
    }
    return true;
  });
}

/**
 * Split a clause into safe `{ text, matched }` tokens for React rendering (no HTML injection).
 */
export function highlightAspectTokens(text, aspect) {
  const keywords = ASPECT_KEYWORDS[(aspect || "").toLowerCase()] || [];
  if (!text || keywords.length === 0) {
    return [{ text, matched: false }];
  }
  const pattern = new RegExp(`(\\b(?:${keywords.join("|")})\\b)`, "gi");
  return text
    .split(pattern)
    .filter((part) => part.length > 0)
    .map((part) => ({
      text: part,
      matched: keywords.some((kw) => kw.toLowerCase() === part.toLowerCase()),
    }));
}
