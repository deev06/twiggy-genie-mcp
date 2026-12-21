import { z } from "zod";
import { latestChat, runTurn, type GenieEvent } from "@/agent/genie";
import { readJson, requireUser, route } from "@/lib/http";
import { sse } from "@/lib/sse";
import { rateLimit } from "@/services/rate-limit";

export const maxDuration = 120;
const body = z.object({ chat_id: z.string().max(60).nullish(), message: z.string().trim().min(1).max(1000) });

export const GET = route(async (req) => latestChat(await requireUser(req)));

export const POST = route(async (req) => {
  const userId = await requireUser(req);
  const { chat_id, message } = await readJson(req, body);
  await rateLimit(`chat:${userId}`, 20, 60);
  await rateLimit("chat:everyone", 3000, 86_400); // protects the model budget
  return sse<GenieEvent>(req, (emit, signal) => runTurn({ userId, chatId: chat_id ?? undefined, text: message, emit, signal })
    .catch((e) => {
      const known = e instanceof Error && "code" in e;
      if (!known) console.error(e);
      emit({ type: "error", code: known ? String(e.code) : "INTERNAL", message: known ? e.message : "Something went wrong." });
    }));
});
