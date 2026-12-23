import type { Weather } from "@/services/weather";
import { istNow, type Meal } from "./prompt";

const BY_MEAL: Record<Meal, string[]> = {
  breakfast: ["A light South Indian breakfast", "Idli, under ₹250", "Kuch healthy, jaldi chahiye"],
  lunch: ["Something spicy for lunch under ₹300", "Halka sa lunch mangwao", "A healthy bowl in 40 minutes"],
  "evening snacks": ["Chai-time snacks", "Kuch chatpata, 200 ke andar", "Something sweet"],
  dinner: ["Dinner for two under ₹700", "Aaj kuch spicy khana hai", "A dosa in 40 minutes"],
  "late night": ["A late-night snack", "Bhook lagi hai, kuch jaldi aane wala", "Something sweet under ₹250"],
};

const BY_WEATHER: Partial<Record<Weather["kind"], string>> = {
  rain: "Something hot for this rain", storm: "Something hot and quick, it's stormy out",
  hot: "Something light and cool in this heat", cold: "Something warm and spicy", fog: "Something hot to warm up",
};

/** Opening ideas for the chat, from the time in India and, when known, the weather. */
export function suggestionsFor(weather: Weather | null, now = new Date()) {
  const { meal } = istNow(now);
  const ideas = [...BY_MEAL[meal]];
  const special = weather && BY_WEATHER[weather.kind];
  if (special) ideas.unshift(special);
  return {
    note: weather ? `${weather.tempC}°C and ${weather.text} in ${weather.city}` : null,
    ideas: ideas.slice(0, 3),
  };
}
