import { afterEach, expect, spyOn, test } from "bun:test";
import type { ExtensionContext } from "vscode";
import {
  commands,
  contextKeys,
  events,
  FakeEditor,
  notifications,
  opacities,
  settings,
  statusBarItem,
  window,
} from "./fake-vscode.ts";

const { activate } = await import("../src/extension.ts");

const subscriptions: { dispose: () => unknown }[] = [];

function start(
  editors: FakeEditor[],
  saved: { workspace?: boolean; global?: boolean } = {},
) {
  const createState = (enabled = false) => ({
    get: () => enabled,
    update: () => Promise.resolve(),
  });
  window.visibleTextEditors = editors;
  window.activeTextEditor = editors[0];
  activate({
    subscriptions,
    workspaceState: createState(saved.workspace),
    globalState: createState(saved.global),
  } as unknown as ExtensionContext);
}

const run = (command: string) => commands.get(`typeskip.${command}`)?.();

afterEach(() => {
  for (const { dispose } of subscriptions.splice(0)) dispose();
  settings.clear();
});

test("hides types on startup when it was left enabled", () => {
  const editor = new FakeEditor("let a: number;");
  start([editor], { workspace: true });
  expect(editor.dimmed).toEqual([":", "number"]);
  expect(statusBarItem).toMatchObject({
    visible: true,
    text: "$(eye-closed) Types hidden (workspace)",
  });
});

test("enables the right commands on startup", () => {
  start([], { global: true });
  expect(contextKeys.get("typeskip.workspaceEnabled")).toBe(false);
  expect(contextKeys.get("typeskip.globalEnabled")).toBe(true);
});

test("reads .tsx files as TSX", () => {
  const editor = new FakeEditor(
    "<A>{(b: C) => <p>{b()}</p>}</A>;",
    "typescriptreact",
  );
  start([editor], { workspace: true });
  expect(editor.dimmed).toEqual([":", "C"]);
});

test("hides and shows types in every visible editor", () => {
  const left = new FakeEditor("let a: number;");
  const right = new FakeEditor("let b: string;");
  start([left, right]);

  run("workspaceToggle");
  expect(left.dimmed).toEqual([":", "number"]);
  expect(right.dimmed).toEqual([":", "string"]);

  run("workspaceToggle");
  expect(left.dimmed).toEqual([]);
  expect(right.dimmed).toEqual([]);
});

test("hides types in editors that open later", () => {
  start([], { workspace: true });
  const editor = new FakeEditor("let a: number;");
  window.visibleTextEditors = [editor];
  events.changeVisibleEditors.fire();
  expect(editor.dimmed).toEqual([":", "number"]);
});

test("stops hiding types when the language changes", () => {
  const editor = new FakeEditor("let a: number;");
  start([editor], { workspace: true });
  editor.document.languageId = "javascript";
  events.openDocument.fire(editor.document);
  expect(editor.dimmed).toEqual([]);
});

test("updates once after a burst of typing, and only for visible documents", async () => {
  const editor = new FakeEditor("let a: number;");
  start([editor], { workspace: true });
  editor.setDecorations.mockClear();

  new FakeEditor("let b: string;").insert(0, " ");
  await Bun.sleep(150);
  expect(editor.setDecorations).not.toHaveBeenCalled();

  editor.insert(14, " let b");
  editor.insert(20, ": string;");
  await Bun.sleep(150);
  expect(editor.setDecorations).toHaveBeenCalledTimes(1);
  expect(editor.dimmed).toEqual([":", "number", ":", "string"]);
});

test("keeps the last good result while the code has syntax errors", async () => {
  const editor = new FakeEditor("let a: number;");
  start([editor], { workspace: true });
  editor.insert(0, "if (");
  await Bun.sleep(150);
  expect(editor.dimmed).toEqual([":", "number"]);
});

function show(...editors: FakeEditor[]) {
  window.visibleTextEditors = editors;
  events.changeVisibleEditors.fire();
}

test("keeps the last good result when switching tabs and saving", () => {
  const editor = new FakeEditor("let a: number;");
  start([editor], { workspace: true });
  editor.insert(0, "if (");
  show();
  editor.save();
  show(editor);
  expect(editor.dimmed).toEqual([":", "number"]);
});

test("doesn't follow edits in documents that aren't visible", () => {
  const editor = new FakeEditor("let a: number;");
  start([editor], { workspace: true });
  show();
  editor.insert(0, "if (");
  show(editor);
  expect(editor.dimmed).toEqual([]);
});

test("doesn't follow edits while types are shown", () => {
  const editor = new FakeEditor("let a: number;");
  start([editor], { workspace: true });
  run("workspaceDisable");
  editor.insert(0, "if (");
  run("workspaceEnable");
  expect(editor.dimmed).toEqual([]);
});

test("doesn't follow huge edits, and finds the types again", async () => {
  const lines = 2000;
  const line = "let a: number;\n";
  const offsets = Array.from(
    { length: lines },
    (_, i) => (lines - 1 - i) * line.length,
  );
  const editor = new FakeEditor(line.repeat(lines));
  start([editor], { workspace: true });
  editor.insertAll(offsets, "  ");
  await Bun.sleep(150);
  expect(editor.dimmed).toHaveLength(lines * 2);

  editor.insertAll(offsets, "(");
  await Bun.sleep(150);
  expect(editor.dimmed).toEqual([]);
});

test("updates the other editors when one has code that is too deep to parse", async () => {
  const logged = spyOn(console, "error").mockImplementation(() => {});
  const deep = new FakeEditor("let a: number = 1;");
  const other = new FakeEditor("let b: string;");
  start([deep, other], { workspace: true });
  deep.insert(17, "+1".repeat(100_000));
  other.insert(0, "let c: number;");
  await Bun.sleep(150);
  expect(logged).toHaveBeenCalledWith(expect.any(RangeError));
  expect(deep.dimmed).toEqual([":", "number"]);
  expect(other.dimmed).toEqual([":", "number", ":", "string"]);
  logged.mockRestore();
});

test("saves the opacity to the settings", async () => {
  start([]);
  await run("increaseOpacity");
  expect(settings).toEqual(new Map([["Global", 0.3]]));
  expect(opacities.at(-1)).toBe("0.3");

  settings.set("Workspace", 0.05);
  await run("decreaseOpacity");
  expect(settings).toEqual(
    new Map([
      ["Global", 0.3],
      ["Workspace", 0],
    ]),
  );
});

test("counts every opacity change when they come in quickly", async () => {
  start([]);
  await Promise.all([run("increaseOpacity"), run("increaseOpacity")]);
  expect(settings.get("Global")).toBe(0.4);
});

test("can change the opacity again after a failed save", async () => {
  start([]);
  spyOn(settings, "set").mockImplementationOnce(() => {
    throw new Error("read-only");
  });
  await expect(run("increaseOpacity")).rejects.toThrow("read-only");
  await run("increaseOpacity");
  expect(settings.get("Global")).toBe(0.3);
});

test("says when types are still hidden by the other scope", async () => {
  start([], { workspace: true, global: true });
  run("workspaceDisable");
  await Bun.sleep(80);
  expect(notifications).toContain(
    "TypeScript types are still hidden globally.",
  );
});

test("cleans up after itself", () => {
  start([]);
  for (const { dispose } of subscriptions.splice(0)) dispose();
  expect(commands.size).toBe(0);
  for (const event of Object.values(events))
    expect(event.listeners.size).toBe(0);
});
