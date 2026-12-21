/**
 * Reads allergens and a spending limit straight from what the user typed. Genie adds them to every
 * tool call, so "no peanuts, under 300" holds even if the model forgets to pass it on.
 */
import { normaliseAllergens, TRACKED_ALLERGENS } from "@/services/diet";

const FOOD_WORDS = "dairy|milk|lactose|cheese|ghee|curd|eggs?|anda|gluten|wheat|maida|peanuts?|groundnuts?|moongfali|tree ?nuts?|nuts?|cashews?|kaju|almonds?|badam|walnuts?|pistachios?|shellfish|prawns?|shrimps?|crabs?|seafood|fish|soya?|soybeans?";
const FOOD = new RegExp(`\\b(${FOOD_WORDS})\\b`, "g");
const NEGATED_BEFORE = /\b(no|not|without|avoid|allergic to|allergy to|allergies|free of|free from|dont (?:want|eat)|cant (?:eat|have)|bina)\b[^.;!?]*$/;
const NEGATED_AFTER = /^[ -]*(free\b|allergy|allergies|intolerant|intolerance|nahi|nahin|mat\b|se allergy|ke bina)/;
// "no peanuts but add an egg roll": a word like "but" ends what the "no" covers.
const NEGATION_ENDS = /\b(but|with|add|want|only|extra|please get|give|order)\b/;

export function statedAllergens(text: string): string[] {
  const clean = text.toLowerCase().replace(/['’]/g, "");
  const found: string[] = [];
  for (const m of clean.matchAll(FOOD)) {
    const before = NEGATED_BEFORE.exec(clean.slice(0, m.index));
    const covered = before && !NEGATION_ENDS.test(before[0].slice(before[1]!.length).replace(/^\s*(want|eat|have)/, ""));
    if (covered || NEGATED_AFTER.test(clean.slice(m.index + m[0].length))) found.push(m[1]!);
  }
  return normaliseAllergens(found).filter((a) => a === "fish" || (TRACKED_ALLERGENS as readonly string[]).includes(a));
}

const CURRENCY = "(?:₹|rs\\.?|inr|rupees)?\\s*";
const AMOUNT = "(\\d{1,3}(?:,\\d{3})+|\\d{2,6})";
const NOT_MONEY = "(?!\\s*(?:min|mins|minutes?|km|kms|people|log|stars?|cal|kcal|g\\b|grams|each|per|\\d|%))";
const LIMITS = [
  new RegExp(`\\b(?:under|below|less than|within|up ?to|max(?:imum)?(?: of)?|not more than|budget(?: is| of| to)?)\\s*:?\\s*${CURRENCY}${AMOUNT}\\b${NOT_MONEY}`, "g"),
  new RegExp(`(?:₹|\\brs\\.?\\s*|\\b)${AMOUNT}\\s*(?:rs|rupees|rupaye|bucks|ka)?\\s*(?:max\\b|tops\\b|ke andar|se kam|tak\\b|or less|budget)`, "g"),
];

/** The last spending limit in the message, in rupees. */
export function statedMaxTotal(text: string): number | undefined {
  const clean = text.toLowerCase();
  const hits = LIMITS.flatMap((re) => [...clean.matchAll(re)]).sort((a, b) => a.index - b.index);
  // Below ₹50 it is far more likely to be minutes ("within 30") than money.
  return hits.map((h) => Number(h[1]!.replaceAll(",", ""))).filter((n) => n >= 50).at(-1);
}
