/** Turns the many ways people write diets and allergens into the dataset's labels. */
import type { Diet } from "@/db/schema";

export const TRACKED_ALLERGENS = ["dairy", "egg", "gluten", "peanut", "shellfish", "soy", "tree_nut"] as const;

const ALLERGEN_ALIASES: Record<string, string[]> = {
  milk: ["dairy"], lactose: ["dairy"], cheese: ["dairy"], paneer: ["dairy"], butter: ["dairy"], ghee: ["dairy"],
  curd: ["dairy"], cream: ["dairy"], anda: ["egg"], wheat: ["gluten"], maida: ["gluten"], celiac: ["gluten"],
  groundnut: ["peanut"], moongfali: ["peanut"], nut: ["peanut", "tree_nut"], treenut: ["tree_nut"],
  cashew: ["tree_nut"], kaju: ["tree_nut"], almond: ["tree_nut"], badam: ["tree_nut"], walnut: ["tree_nut"],
  pistachio: ["tree_nut"], soya: ["soy"], soybean: ["soy"], tofu: ["soy"], prawn: ["shellfish"], shrimp: ["shellfish"],
  crab: ["shellfish"], lobster: ["shellfish"], crustacean: ["shellfish"], seafood: ["shellfish", "fish"],
};
const NO_ALLERGEN = new Set(["", "none", "no", "nil", "na", "n_a"]);

export function normaliseAllergens(raw: readonly string[]): string[] {
  const out = new Set<string>();
  for (const item of raw) {
    const key = item.trim().toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "_").replace(/^_|_$/g, "")
      .replace(/_(free|allergy|allergies)$/, "");
    if (NO_ALLERGEN.has(key)) continue;
    const singular = key.replace(/s$/, "");
    const joined = singular.replaceAll("_", "");
    const known = [key, singular].find((k) => k === "fish" || (TRACKED_ALLERGENS as readonly string[]).includes(k));
    // Unknown words are kept: the guardrail then fails closed instead of ignoring them.
    const labels = known ? [known] : ALLERGEN_ALIASES[key] ?? ALLERGEN_ALIASES[singular] ?? ALLERGEN_ALIASES[joined] ?? [key];
    for (const label of labels) out.add(label);
  }
  return [...out].sort();
}

/** Vegan has no label in the data, so it is vegetarian plus a dairy and egg exclusion. */
export function parseDiet(raw: string): { diet: Diet; extraAllergens: string[] } | undefined {
  const key = raw.trim().toLowerCase().replace(/[^a-z]/g, "");
  if (["veg", "vegetarian", "pureveg"].includes(key)) return { diet: "veg", extraAllergens: [] };
  if (key === "vegan") return { diet: "veg", extraAllergens: ["dairy", "egg"] };
  if (["eggetarian", "egg", "eggitarian"].includes(key)) return { diet: "eggetarian", extraAllergens: [] };
  if (key === "jain") return { diet: "jain", extraAllergens: [] };
  if (["nonveg", "nonvegetarian", "any", "all"].includes(key)) return { diet: "nonveg", extraAllergens: [] };
  return undefined;
}
