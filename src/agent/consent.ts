/**
 * Decides whether a message is a clear yes to the preview on screen. It is a word list, not a model,
 * so injected text cannot talk it round. Every word must be on the list: "yes" passes, while
 * "yes but make it two" does not, because the user is asking for a change.
 */
const YES = new Set([
  "yes", "y", "yep", "yeah", "yup", "yess", "ya", "ok", "okay", "okk", "k", "sure", "confirm", "confirmed", "correct", "perfect",
  "done", "proceed", "absolutely", "definitely", "approved", "haan", "han", "haa", "ha", "haanji", "thik", "theek", "bilkul", "chalega", "sahi",
  "हाँ", "हां", "हा", "ठीक", "बिल्कुल", "जी", "👍", "✅",
]);
const YES_PHRASES = [
  /\bgo ahead\b/, /\bplace (it|the order|my order|order)\b/, /\border (it|kar|karo|kardo|this|that|now)\b/, /\bdo it\b/,
  /\b(kar|kr) ?(do|de|dijiye)\b/, /\blooks good\b/, /\bsounds good\b/, /\bbook it\b/, /कर ?(दो|दीजिए)/, /\bmanga (do|lo)\b/, /\bmang(w)?a ?(do|dijiye)\b/, /\bmang(w)?ao\b/, /मंग(वा)? ?(दो|दीजिए)/, /मंगवाओ/,
];
const FILLER = new Set(("please pls plz thanks thank you genie it the this that my order place go ahead now do good great looks sounds "
  + "all fine i am sure want to ji bhai yaar kar kr do de karo kardo dijiye hai h is right book manga lo abhi "
  + "mangwa mangwado mangwao mangao mangado है कर दो दीजिए ऑर्डर ऑडर अभी जी मंगवा मंगवाओ मंगा").split(" "));

export function isClearYes(text: string) {
  if (text.includes("?") || /^\s*(is|are|am|kya)\b/i.test(text)) return false; // a question, with or without the mark
  const clean = text.toLowerCase().replace(/[\u{1F3FB}-\u{1F3FF}\uFE0F]/gu, "").replace(/['’]/g, "");
  const tokens = clean.match(/👍|✅|[\p{L}\p{M}\p{N}]+/gu) ?? [];
  if (!tokens.length || tokens.length > 12) return false;
  if (!tokens.every((t) => YES.has(t) || FILLER.has(t))) return false;
  return tokens.some((t) => YES.has(t)) || YES_PHRASES.some((p) => p.test(clean));
}
