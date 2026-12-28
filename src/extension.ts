import * as vscode from "vscode";
import { findTypeRanges, moveRanges, type TypeRange } from "./type-ranges.ts";

// stole this from https://stackoverflow.com/a/78415993
function showNotification(message: string, duration: number) {
  vscode.window.withProgress(
    { location: vscode.ProgressLocation.Notification },
    async (progress) => {
      const steps = 100;
      const delay = duration / steps;

      for (let i = 0; i <= steps; i++) {
        await new Promise<void>((resolve) => {
          setTimeout(() => {
            progress.report({ increment: 1, message: message });
            resolve();
          }, delay);
        });
      }
    },
  );
}

const ID = "typeskip";
const DEFAULT_OPACITY = 0.2;
const UPDATE_DELAY_MS = 100;
const MAX_RANGE_MOVES = 1_000_000;

function isSupportedDocument(document: vscode.TextDocument) {
  return (
    document.languageId === "typescript" ||
    document.languageId === "typescriptreact"
  );
}

function isVisible(document: vscode.TextDocument) {
  return vscode.window.visibleTextEditors.some(
    (editor) => editor.document === document,
  );
}

type Scope = "workspace" | "global";

export function activate(context: vscode.ExtensionContext) {
  // state
  // -----

  void vscode.commands.executeCommand("setContext", `${ID}.activated`, true);

  const state = {
    workspace: context.workspaceState.get<boolean>(`${ID}.enabled`, false),
    global: context.globalState.get<boolean>(`${ID}.enabled`, false),
  };
  setEnabledContext("workspace");
  setEnabledContext("global");

  function setEnabledContext(scope: Scope) {
    void vscode.commands.executeCommand(
      "setContext",
      `${ID}.${scope}Enabled`,
      state[scope],
    );
  }

  function setState(scope: Scope, enabled: boolean) {
    if (state[scope] === enabled) return;
    state[scope] = enabled;

    void context[`${scope}State`].update(`${ID}.enabled`, enabled);
    setEnabledContext(scope);

    const where = { workspace: "for this workspace", global: "globally" };
    const otherScope = scope === "global" ? "workspace" : "global";
    const status = enabled
      ? `now hidden ${where[scope]}`
      : state[otherScope]
        ? `still hidden ${where[otherScope]}`
        : `no longer hidden ${where[scope]}`;
    showNotification(`TypeScript types are ${status}.`, 5000);

    updateDecorations();
    updateStatusBar();
  }

  function areTypesHidden() {
    return state.workspace || state.global;
  }

  // opacity
  // -------

  let decorationType = createDecorationType();
  context.subscriptions.push({ dispose: () => decorationType.dispose() });

  function getOpacity() {
    return vscode.workspace
      .getConfiguration(ID)
      .get<number>("opacity", DEFAULT_OPACITY);
  }

  function createDecorationType() {
    return vscode.window.createTextEditorDecorationType({
      opacity: getOpacity().toString(),
      rangeBehavior: vscode.DecorationRangeBehavior.ClosedClosed,
    });
  }

  let lastOpacityChange: Promise<unknown> = Promise.resolve();

  // One at a time, because each change starts from the value saved by the previous one.
  function changeOpacity(change: number) {
    const result = lastOpacityChange.then(() => saveOpacityChange(change));
    lastOpacityChange = result.catch(() => {});
    return result;
  }

  function saveOpacityChange(change: number) {
    const configuration = vscode.workspace.getConfiguration(ID);
    const opacity = Math.min(Math.max(getOpacity() + change, 0), 1);
    const target =
      configuration.inspect("opacity")?.workspaceValue === undefined
        ? vscode.ConfigurationTarget.Global
        : vscode.ConfigurationTarget.Workspace;
    return configuration.update("opacity", Number(opacity.toFixed(2)), target);
  }

  // decorations
  // -----------

  const typeRanges = new WeakMap<vscode.TextDocument, TypeRange[]>();

  function updateTypeRanges(document: vscode.TextDocument) {
    const language = document.languageId === "typescriptreact" ? "tsx" : "ts";
    let ranges: TypeRange[] | undefined;
    try {
      ranges = findTypeRanges(document.getText(), language);
    } catch (error) {
      // Very deeply nested code overflows the stack.
      console.error(error);
    }
    // With syntax errors, which are normal while typing, the last good ranges stay.
    ranges ??= typeRanges.get(document) ?? [];
    typeRanges.set(document, ranges);
    return ranges;
  }

  function updateDecorations() {
    for (const editor of vscode.window.visibleTextEditors) {
      const { document } = editor;
      const ranges =
        areTypesHidden() && isSupportedDocument(document)
          ? updateTypeRanges(document)
          : [];
      editor.setDecorations(
        decorationType,
        ranges.map(
          ({ start, end }) =>
            new vscode.Range(
              document.positionAt(start),
              document.positionAt(end),
            ),
        ),
      );
    }
  }

  // status bar
  // ----------

  const statusBarItem = vscode.window.createStatusBarItem(
    vscode.StatusBarAlignment.Right,
    100,
  );
  statusBarItem.command = `${ID}.workspaceToggle`;
  context.subscriptions.push(statusBarItem);

  function updateStatusBar() {
    const editor = vscode.window.activeTextEditor;
    if (!editor || !isSupportedDocument(editor.document))
      return statusBarItem.hide();

    const hidden = areTypesHidden();
    const cause = hidden
      ? state.workspace
        ? "workspace"
        : "global"
      : undefined;
    statusBarItem.text = hidden
      ? `$(eye-closed) Types hidden (${cause})`
      : "Hide types";
    const tooltip = new vscode.MarkdownString(
      `

|     |      |     |      |
| --- | ---: | --- | ---: |
| [$(triangle-up) Increase opacity](command:${ID}.increaseOpacity)⠀⠀⠀ | Workspace: | ⠀${state.workspace ? "$(eye-closed) hidden" : "$(eye) visible"} | - [toggle](command:${ID}.workspaceToggle) |
| [$(triangle-down) Decrease opacity](command:${ID}.decreaseOpacity)                  | Global:    | ⠀${state.global ? "$(eye-closed) hidden" : "$(eye) visible"}    | - [toggle](command:${ID}.globalToggle)    |

---

Click to hide/show TypeScript types in this workspace.

`.trim(),
    );
    tooltip.isTrusted = true;
    tooltip.supportThemeIcons = true;
    statusBarItem.tooltip = tooltip;

    statusBarItem.backgroundColor = hidden
      ? new vscode.ThemeColor("statusBarItem.warningBackground")
      : undefined;
    statusBarItem.show();
  }

  // commands
  // --------

  function register(command: string, callback: () => unknown) {
    context.subscriptions.push(
      vscode.commands.registerCommand(`${ID}.${command}`, callback),
    );
  }

  register("workspaceEnable", () => setState("workspace", true));
  register("workspaceDisable", () => setState("workspace", false));
  register("workspaceToggle", () => setState("workspace", !state.workspace));
  register("globalEnable", () => setState("global", true));
  register("globalDisable", () => setState("global", false));
  register("globalToggle", () => setState("global", !state.global));
  register("increaseOpacity", () => changeOpacity(0.1));
  register("decreaseOpacity", () => changeOpacity(-0.1));

  // updates
  // -------

  let updateTimer: ReturnType<typeof setTimeout> | undefined;

  context.subscriptions.push(
    { dispose: () => clearTimeout(updateTimer) },
    vscode.workspace.onDidChangeTextDocument(({ document, contentChanges }) => {
      // Saving also fires this event, without changes.
      if (contentChanges.length === 0) return;

      const ranges = typeRanges.get(document);
      typeRanges.delete(document);
      if (
        !areTypesHidden() ||
        !isSupportedDocument(document) ||
        !isVisible(document)
      )
        return;

      // Past this limit it's faster to only find them again.
      if (ranges && ranges.length * contentChanges.length <= MAX_RANGE_MOVES)
        typeRanges.set(document, moveRanges(ranges, contentChanges));

      clearTimeout(updateTimer);
      updateTimer = setTimeout(updateDecorations, UPDATE_DELAY_MS);
    }),
    // Also fires when the language of a document changes.
    vscode.workspace.onDidOpenTextDocument((document) => {
      if (!isVisible(document)) return;
      updateDecorations();
      updateStatusBar();
    }),
    vscode.window.onDidChangeVisibleTextEditors(updateDecorations),
    vscode.window.onDidChangeActiveTextEditor(updateStatusBar),
    vscode.workspace.onDidChangeConfiguration((event) => {
      if (!event.affectsConfiguration(`${ID}.opacity`)) return;
      decorationType.dispose();
      decorationType = createDecorationType();
      updateDecorations();
    }),
  );

  updateDecorations();
  updateStatusBar();
}
