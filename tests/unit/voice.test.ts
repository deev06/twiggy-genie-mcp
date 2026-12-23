import { expect, it } from "vitest";
import { isClearYes } from "@/agent/consent";
import { forSpeech } from "@/components/voice";

it("reads prices as words a voice can say", () =>
  expect(forSpeech("1 × Masala Dosa (₹343)\nTotal **₹1,029**")).toBe("1 Masala Dosa (343 rupees). Total 1,029 rupees"));

// Speech recognisers write what they hear, often without punctuation and in Devanagari for Hindi.
it.each(["yes place the order", "haan kar do", "हाँ कर दो", "ok go ahead", "yes please", "ha mangwado", "mangwa do", "हाँ मंगवा दो"])("spoken '%s' is a yes", (t) => expect(isClearYes(t)).toBe(true));
it.each(["yes but make it two", "no wait", "नहीं"])("spoken '%s' is not", (t) => expect(isClearYes(t)).toBe(false));
