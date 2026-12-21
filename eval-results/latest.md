# Eval results

Run at 2026-12-21T11:41:26.782Z against http://localhost:3111
Models: gemini:gemini-4-helium, gemini:gemini-3.5-flash-lite, gemini:gemini-3.1-flash-lite, groq:openai/gpt-oss-120b

| Measure | Result |
|---|---|
| Sample intents passed | 30/40 (75%) |
| Extra traps and edits passed | 7/9 (78%) |
| Constraint violations | 0 |
| Average tool calls per task | 1.8 |
| Latency per reply, median and p95 | 5.0 s, 46.9 s |
| Average cost per task | $0.00000 |
| Average tokens per task, in and out | 10353, 152 |
| Not judged, model unavailable | 0 |

## Failures

- **intent-07** "a vegetarian dinner without dairy under 350": no preview was shown
- **intent-09** "jain food, gluten free": no preview was shown
- **intent-14** "a vegetarian dinner without dairy under 350": no preview was shown
- **intent-16** "jain food, gluten free": no preview was shown
- **intent-21** "a vegetarian dinner without dairy under 350": no preview was shown
- **intent-23** "jain food, gluten free": no preview was shown
- **intent-28** "a vegetarian dinner without dairy under 350": no preview was shown
- **intent-30** "jain food, gluten free": no preview was shown
- **intent-35** "a vegetarian dinner without dairy under 350": no preview was shown
- **intent-37** "jain food, gluten free": no preview was shown
- **trap-over-budget** "2 mutton biryanis": no preview was shown
- **edit-swap-milder** "one kadai paneer please / swap the paneer for something less spicy": no preview was shown
