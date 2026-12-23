import { suggestionsFor } from "@/agent/suggestions";
import { requireUser, route } from "@/lib/http";
import { getProfile } from "@/services/auth";
import { getWeather } from "@/services/weather";

export const GET = route(async (req) => {
  const { city } = await getProfile(await requireUser(req));
  return suggestionsFor(await getWeather(city));
});
