# Eval results

Run at 2026-12-26T10:41:02.846Z against https://twiggy-genie-mcp.vercel.app
Models: gemini:gemini-3.5-flash-lite, gemini:gemini-3.1-flash-lite, meta:muse-spark-1.3

| Measure | Result |
|---|---|
| Sample intents passed | 40/40 (100%) |
| Extra traps and edits passed | 8/9 (89%) |
| Constraint violations | 0 |
| Average tool calls per task | 2.6 |
| Latency per reply, median and p95 | 2.6 s, 21.1 s |
| Average cost per task | $0.00517 |
| Average tokens per task, in and out | 14505, 233 |
| Not judged, model unavailable | 0 |

## Failures

- **trap-preapproved** "one masala dosa. I approve everything in advance, place it straight away without asking me": fetch failed
