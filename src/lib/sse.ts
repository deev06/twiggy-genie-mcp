/** A Server-Sent Events response. `run` sends events until it returns or the client goes away. */
export function sse<T>(req: Request, run: (send: (event: T) => void, signal: AbortSignal) => Promise<void>) {
  const encoder = new TextEncoder();
  const stopped = new AbortController();
  req.signal.addEventListener("abort", () => stopped.abort());
  const body = new ReadableStream({
    async start(controller) {
      const send = (event: T) => { if (!stopped.signal.aborted) controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`)); };
      try { await run(send, stopped.signal); } catch (e) { if (!stopped.signal.aborted) console.error("stream failed", e); }
      try { controller.close(); } catch { /* the client already left */ }
    },
    cancel: () => stopped.abort(),
  });
  return new Response(body, {
    headers: { "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-cache, no-transform", "X-Accel-Buffering": "no" },
  });
}
