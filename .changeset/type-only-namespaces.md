---
"typeskip": patch
---

Namespaces that only contain types are now hidden too. The old `declare module Name {}` form, an error since TypeScript 6, now stays visible: write `declare namespace Name {}` instead.
