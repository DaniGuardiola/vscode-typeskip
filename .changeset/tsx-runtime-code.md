---
"typeskip": patch
---

Fixed runtime code being hidden, and types being missed, in `.tsx` files. They were read as plain TypeScript, so JSX with functions or calls inside, like `<Show when={error()}>{(message) => <p>{message()}</p>}</Show>`, was mistaken for types.
