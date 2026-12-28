import { mock } from "bun:test";

type Offsets = { start: number; end: number };

class FakeEvent<T> {
  listeners = new Set<(event: T) => void>();
  subscribe = (listener: (event: T) => void) => {
    this.listeners.add(listener);
    return { dispose: () => this.listeners.delete(listener) };
  };
  fire = (event: T) => this.listeners.forEach((listener) => listener(event));
}

/** An editor with one document, where positions are plain offsets. */
export class FakeEditor {
  decorations = new Map<object, Offsets[]>();
  document;

  constructor(
    public code: string,
    languageId = "typescript",
  ) {
    this.document = {
      languageId,
      getText: () => this.code,
      positionAt: (offset: number) => offset,
    };
  }

  setDecorations = mock((type: object, ranges: Offsets[]) => {
    this.decorations.set(type, ranges);
  });

  get dimmed() {
    return [...this.decorations.values()]
      .flat()
      .map(({ start, end }) => this.code.slice(start, end));
  }

  insert(rangeOffset: number, text: string) {
    this.insertAll([rangeOffset], text);
  }

  /** Like VS Code, which goes from the last offset to the first. */
  insertAll(offsets: number[], text: string) {
    for (const offset of offsets)
      this.code = this.code.slice(0, offset) + text + this.code.slice(offset);
    events.changeDocument.fire({
      document: this.document,
      contentChanges: offsets.map((rangeOffset) => ({
        rangeOffset,
        rangeLength: 0,
        text,
      })),
    });
  }

  save() {
    events.changeDocument.fire({
      document: this.document,
      contentChanges: [],
    });
  }
}

export const events = {
  changeDocument: new FakeEvent<object>(),
  openDocument: new FakeEvent<object>(),
  changeVisibleEditors: new FakeEvent<void>(),
  changeActiveEditor: new FakeEvent<void>(),
  changeConfiguration: new FakeEvent<object>(),
};
export const commands = new Map<string, () => unknown>();
export const contextKeys = new Map<string, unknown>();
export const notifications: string[] = [];
export const settings = new Map<"Global" | "Workspace", number>();
export const statusBarItem = { text: "", visible: false };
export const opacities: string[] = [];

export const window = {
  activeTextEditor: undefined as FakeEditor | undefined,
  visibleTextEditors: [] as FakeEditor[],
  createStatusBarItem: () =>
    Object.assign(statusBarItem, {
      show: () => (statusBarItem.visible = true),
      hide: () => (statusBarItem.visible = false),
      dispose() {},
    }),
  createTextEditorDecorationType({ opacity }: { opacity: string }) {
    opacities.push(opacity);
    const type = {
      dispose: () =>
        window.visibleTextEditors.forEach((editor) =>
          editor.decorations.delete(type),
        ),
    };
    return type;
  },
  onDidChangeActiveTextEditor: events.changeActiveEditor.subscribe,
  onDidChangeVisibleTextEditors: events.changeVisibleEditors.subscribe,
  withProgress(_: object, task: (progress: object) => void) {
    task({
      report: ({ message }: { message: string }) => notifications.push(message),
    });
  },
};

void mock.module("vscode", () => ({
  window,
  commands: {
    registerCommand(name: string, callback: () => unknown) {
      commands.set(name, callback);
      return { dispose: () => commands.delete(name) };
    },
    executeCommand(_: "setContext", key: string, value: unknown) {
      contextKeys.set(key, value);
      return Promise.resolve();
    },
  },
  workspace: {
    getConfiguration: () => ({
      get: (_: string, fallback: number) =>
        settings.get("Workspace") ?? settings.get("Global") ?? fallback,
      inspect: () => ({ workspaceValue: settings.get("Workspace") }),
      async update(_: string, value: number, target: "Global" | "Workspace") {
        await Bun.sleep(1); // like VS Code, which writes a file first
        settings.set(target, value);
        events.changeConfiguration.fire({ affectsConfiguration: () => true });
      },
    }),
    onDidChangeConfiguration: events.changeConfiguration.subscribe,
    onDidChangeTextDocument: events.changeDocument.subscribe,
    onDidOpenTextDocument: events.openDocument.subscribe,
  },
  ConfigurationTarget: { Global: "Global", Workspace: "Workspace" },
  DecorationRangeBehavior: {},
  MarkdownString: class {},
  ProgressLocation: {},
  Range: class {
    constructor(
      public start: number,
      public end: number,
    ) {}
  },
  StatusBarAlignment: {},
  ThemeColor: class {},
}));
