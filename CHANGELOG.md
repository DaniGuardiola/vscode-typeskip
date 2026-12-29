# Change Log

## 1.3.0

### Minor Changes

- Changing the opacity from the status bar or the commands now saves it to the `typeskip.opacity` setting, so it survives a reload.
- TypeSkip now works in Restricted Mode (untrusted workspaces). It only reads the text in the editor.

### Patch Changes

- Functions with type parameters or a return type over several lines no longer get one of their parentheses hidden.
- The download went from 3.9 MB to 1 MB. Typing in large files is lighter: types are updated once you pause, and only when a visible TypeScript file changes. Turning types back on in one scope while the other still hides them now says so.
- Types are now hidden and shown in every visible editor, not only the active one.
- Types are hidden again as soon as VS Code starts or reloads, instead of after the first edit or tab switch. The "Show TypeScript types" commands also work right away.
- The wrong code no longer gets hidden while a file has syntax errors, which happens all the time while typing. The types that were already hidden stay hidden until the code is valid again. A file that already has syntax errors when you open it shows its types until they are fixed.
- Fixed runtime code being hidden, and types being missed, in `.tsx` files. They were read as plain TypeScript, so JSX with functions or calls inside, like `<Show when={error()}>{(message) => <p>{message()}</p>}</Show>`, was mistaken for types.
- Namespaces that only contain types are now hidden too. The old `declare module Name {}` form, an error since TypeScript 6, now stays visible: write `declare namespace Name {}` instead.

### 1.2.0

- Added opacity controls to the status bar.
- Added commands to increase and decrease opacity.

### 1.1.0

- Notifications now go away automatically after 5 seconds.

## 1.0.0

Initial release.
