/**
 * Current weather from Open-Meteo (free, no key), used only to make suggestions feel timely.
 * It is optional: any failure returns null and Genie carries on without it.
 */
import { CITIES, type City } from "@/lib/geo";

export type Weather = { city: string; tempC: number; feelsC: number; kind: "rain" | "storm" | "hot" | "cold" | "clear" | "cloudy" | "fog"; text: string };

const cache = new Map<string, { at: number; value: Weather | null }>();
const FRESH_MS = 20 * 60_000;

// WMO weather codes, grouped. See https://open-meteo.com/en/docs
function describe(code: number, feels: number): Pick<Weather, "kind" | "text"> {
  if (code >= 95) return { kind: "storm", text: "a thunderstorm" };
  if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82)) return { kind: "rain", text: "rain" };
  if (code === 45 || code === 48) return { kind: "fog", text: "fog" };
  if (feels >= 33) return { kind: "hot", text: "hot weather" };
  if (feels <= 16) return { kind: "cold", text: "a chilly evening" };
  return code <= 1 ? { kind: "clear", text: "clear skies" } : { kind: "cloudy", text: "clouds" };
}

export async function getWeather(city: string): Promise<Weather | null> {
  const point = CITIES[city as City];
  if (!point) return null;
  const hit = cache.get(city);
  if (hit && Date.now() - hit.at < FRESH_MS) return hit.value;
  let value: Weather | null = null;
  try {
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${point.lat}&longitude=${point.lng}&current=temperature_2m,apparent_temperature,weather_code`;
    const res = await fetch(url, { signal: AbortSignal.timeout(2500) });
    if (res.ok) {
      const { current: c } = (await res.json()) as { current: { temperature_2m: number; apparent_temperature: number; weather_code: number } };
      value = { city, tempC: Math.round(c.temperature_2m), feelsC: Math.round(c.apparent_temperature), ...describe(c.weather_code, c.apparent_temperature) };
    }
  } catch { /* no weather is fine */ }
  cache.set(city, { at: Date.now(), value });
  return value;
}
