import { afterEach, expect, it, vi } from "vitest";
import { suggestionsFor } from "@/agent/suggestions";
import { getWeather, type Weather } from "@/services/weather";

const rain: Weather = { city: "Mumbai", tempC: 26, feelsC: 28, kind: "rain", text: "rain" };
afterEach(() => vi.unstubAllGlobals());

it("leads with the weather when it matters, and falls back to the time of day", () => {
  const evening = new Date("2026-12-23T14:00:00Z"); // 7:30 pm in India
  expect(suggestionsFor(rain, evening)).toEqual({
    note: "26°C and rain in Mumbai", ideas: ["Something hot for this rain", "Dinner for two under ₹700", "Aaj kuch spicy khana hai"],
  });
  expect(suggestionsFor(null, evening).ideas[0]).toBe("Dinner for two under ₹700");
});

it("reads Open-Meteo, and gives up quietly when it is down", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({ current: { temperature_2m: 25.6, apparent_temperature: 27.2, weather_code: 63 } })));
  expect(await getWeather("Chennai")).toMatchObject({ tempC: 26, kind: "rain" });
  vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("offline"); }));
  expect(await getWeather("Pune")).toBeNull();
  expect(await getWeather("Goa")).toBeNull();
});
