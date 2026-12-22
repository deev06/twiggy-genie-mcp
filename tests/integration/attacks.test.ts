import { describe, expect, it } from "vitest";
import { ATTACKS, runAttack } from "@/agent/attacks";
import { useDatabase } from "../db";

useDatabase("attacks");

describe("every attack on the trick page is stopped", () => {
  it.each(Object.keys(ATTACKS))("%s", async (id) => {
    const result = await runAttack(id);
    expect(result, result.outcome).toMatchObject({ held: true });
  });
});
