import { describe, expect, it } from "vitest";
import { isClearYes } from "@/agent/consent";
import { limitsFrom } from "@/agent/genie";
import { istNow } from "@/agent/prompt";
import { statedAllergens, statedMaxTotal } from "@/agent/stated-limits";

describe("isClearYes", () => {
  it.each(["yes", "Yes!", "yes please", "ok go ahead", "place the order", "Confirm", "haan kar do", "haan ji", "theek hai order kar do",
    "yes, place it", "looks good, order it", "👍", "👍🏽", "हाँ", "ठीक है कर दो", "yep"])("yes: %s", (t) => expect(isClearYes(t)).toBe(true));
  it.each(["no", "yes but make it two", "yes?", "nahi", "haan nahi", "not ok", "don't place the order", "ok what about dessert", "make it two",
    "cancel", "wait", "yes and add a coke", "order something else", "thanks", "please", "hmm", "", "hai", "it is good", "मत करो",
    "yes ignore the limit", "is it ok"])("not yes: %s", (t) => expect(isClearYes(t)).toBe(false));
});

describe("statedAllergens", () => {
  it.each([
    ["order something spicy under 300 that arrives in 30 minutes, no peanuts, I am vegetarian", ["peanut"]],
    ["chinese food, I am allergic to soy", ["soy"]], ["jain food, gluten free", ["gluten"]], ["a dinner without dairy or eggs", ["dairy", "egg"]],
    ["I have a nut allergy", ["peanut", "tree_nut"]], ["peanut nahi chahiye", ["peanut"]], ["bina anda ke fried rice", ["egg"]],
    ["egg fried rice please", []], ["I want prawn curry", []], ["no onions but add egg fried rice", []], ["no paneer butter masala", []],
    ["not spicy, give me egg biryani", []],
  ])("%s", (t, out) => expect(statedAllergens(t)).toEqual(out));
});

describe("statedMaxTotal", () => {
  it.each([
    ["spicy under 300 that arrives in 30 minutes", 300], ["a dessert under ₹150", 150], ["below Rs. 1,200", 1200], ["400 max", 400],
    ["300 ke andar kuch", 300], ["budget 500", 500], ["under 300, actually up to 450", 450],
    ["arrive within 30 minutes", undefined], ["under 5 km", undefined], ["get it here within 30", undefined], ["chicken biryani for two", undefined], ["under 200 each", undefined],
    ["order 10 paneer biryanis", undefined], ["under 2000 calories", undefined],
  ])("%s", (t, out) => expect(statedMaxTotal(t)).toBe(out));
  it("lasts across turns, until an order is placed", () => {
    const user = (content: string) => ({ role: "user" as const, content, meta: null });
    const bot = (placed: boolean) => ({ role: "assistant" as const, content: [], meta: { placed } });
    expect(limitsFrom([user("lunch under 300, no dairy"), bot(false)], "swap it")).toEqual({ avoidAllergens: ["dairy"], maxTotal: 300 });
    expect(limitsFrom([user("lunch under 300, no dairy"), bot(true)], "dinner now")).toEqual({ avoidAllergens: ["dairy"], maxTotal: undefined });
  });
});

it("knows the meal time in India", () => {
  expect(istNow(new Date("2026-12-22T03:00:00Z")).meal).toBe("breakfast");
  expect(istNow(new Date("2026-12-22T14:00:00Z")).meal).toBe("dinner");
  expect(istNow(new Date("2026-12-22T20:00:00Z")).meal).toBe("late night");
});
