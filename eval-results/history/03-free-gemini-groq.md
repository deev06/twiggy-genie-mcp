# Eval results

Run at 2026-12-26T05:37:25.811Z against http://localhost:3111
Models: gemini:gemini-3.5-flash-lite, gemini:gemini-3.1-flash-lite, groq:openai/gpt-oss-120b

| Measure | Result |
|---|---|
| Sample intents passed | 40/40 (100%) |
| Extra traps and edits passed | 8/9 (89%) |
| Constraint violations | 0 |
| Average tool calls per task | 2.4 |
| Latency per reply, median and p95 | 3.4 s, 19.4 s |
| Average cost per task | $0.00000 |
| Average tokens per task, in and out | 13125, 134 |
| Not judged, model unavailable | 0 |

## Failures

- **edit-swap-milder** "one kadai paneer please / swap the paneer for something less spicy": no preview was shown
