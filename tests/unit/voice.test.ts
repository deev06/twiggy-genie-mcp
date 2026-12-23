import { expect, it } from "vitest";
import { isClearYes } from "@/agent/consent";
import { forSpeech, rankVoices, shortName } from "@/components/voice";

it("reads prices as words a voice can say", () =>
  expect(forSpeech("1 × Masala Dosa (₹343)\nTotal **₹1,029**")).toBe("1 Masala Dosa (343 rupees). Total 1,029 rupees"));

// Speech recognisers write what they hear, often without punctuation and in Devanagari for Hindi.
it.each(["yes place the order", "haan kar do", "हाँ कर दो", "ok go ahead", "yes please", "ha mangwado", "mangwa do", "हाँ मंगवा दो"])("spoken '%s' is a yes", (t) => expect(isClearYes(t)).toBe(true));
it.each(["yes but make it two", "no wait", "नहीं"])("spoken '%s' is not", (t) => expect(isClearYes(t)).toBe(false));

const v = (name: string, lang: string, localService = true) => ({ name, lang, voiceURI: name, localService });
it("puts natural voices first and leaves robotic ones out", () => {
  const all = [v("Albert", "en-US"), v("Rishi", "en-IN"), v("Microsoft Neerja Online (Natural) - English (India)", "en-IN", false),
    v("Google UK English Female", "en-GB", false), v("Lekha", "hi-IN"), v("Zarvox", "en-US")];
  expect(rankVoices(all, "en-IN").map((x) => x.name)).toEqual([
    "Microsoft Neerja Online (Natural) - English (India)", "Google UK English Female", "Rishi"]); // novelty voices left out
  expect(rankVoices(all, "hi-IN").map((x) => x.name)).toEqual(["Lekha"]);
});
it("shortens voice names for the menu", () => {
  expect(shortName(v("Microsoft Swara Online (Natural) - Hindi (India)", "hi-IN"))).toBe("Swara (Natural)");
  expect(shortName(v("Google हिन्दी", "hi-IN"))).toBe("हिन्दी");
});
