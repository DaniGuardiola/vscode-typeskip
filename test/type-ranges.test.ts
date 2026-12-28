import { expect, test } from "bun:test";
import {
  findTypeRanges,
  moveRanges,
  type TypeRange,
} from "../src/type-ranges.ts";

const textOf = (code: string, ranges: TypeRange[] | undefined) =>
  ranges?.map(({ start, end }) => code.slice(start, end));

const findTypes = (code: string, language: "ts" | "tsx") =>
  textOf(code, findTypeRanges(code, language));

test("finds annotations, assertions, generics and declarations", () => {
  expect(findTypes("const a: number = b as any;", "ts")).toEqual([
    ":",
    "number",
    "as",
    "any",
  ]);
  expect(findTypes("f<string>(x!);", "ts")).toEqual(["<string>", "!"]);
  expect(findTypes("type A = 1;\nlet x;", "ts")).toEqual([
    "type",
    "A",
    "=",
    "1;",
  ]);
});

test("keeps the runtime code inside JSX", () => {
  const code = `
    const [error, setError] = createSignal<string>();
    const view = <Show when={error()}>{(message) => <p>{message()}</p>}</Show>;
  `;
  expect(findTypes(code, "tsx")).toEqual(["<string>"]);
});

test("finds the types inside JSX", () => {
  const code = "const f = <T,>(x: T) => <p>{x as string}</p>;";
  expect(findTypes(code, "tsx")).toEqual(["<T,>", ":", "T", "as", "string"]);
});

test("still reads angle brackets as generics in .ts files", () => {
  expect(findTypes("const f = <T>(x: T) => x;", "ts")).toEqual([
    "<T>",
    ":",
    "T",
  ]);
});

test("keeps TypeScript syntax that produces runtime code", () => {
  expect(findTypes("enum A { X }", "ts")).toEqual([]);
  expect(findTypes("namespace N { export const x = 1 }", "ts")).toEqual([]);
  expect(findTypes("class A { constructor(private x) {} }", "ts")).toEqual([]);
});

test("finds namespaces that only contain types", () => {
  const code = "namespace N { type A = 1 }";
  expect(findTypes(code, "ts")?.join(" ")).toBe(code);
});

const dropTypes = (code: string) =>
  (findTypeRanges(code, "ts") ?? [])
    .reduceRight(
      (js, { start, end }) => js.slice(0, start) + js.slice(end),
      code,
    )
    .replace(/\s/g, "");

test.each([
  ["const f = <\n  T,\n>(x: T) => x;", "constf=(x)=>x;"],
  ["const f = (x: string): {\n  y: 1;\n} => x;", "constf=(x)=>x;"],
  [
    "const f = (x /* ) */): Promise<\n  () => 1\n> => x;",
    "constf=(x/*)*/)=>x;",
  ],
  ["class A { f<\n  T\n>(g = <\n  T\n>() => 1) {} }", "classA{f(g=()=>1){}}"],
  ["declare function f<\n  T\n>(x: T): void;", ""],
  ["const f = (x: string): () =>\n  void => x;", "constf=(x)=>x;"],
  ["const f = (x: string): new () =>\n  A => x;", "constf=(x)=>x;"],
])("keeps the right parentheses in %j", (code, expected) => {
  expect(dropTypes(code)).toBe(expected);
  expect(dropTypes(code.replaceAll("\n", "\r\n"))).toBe(expected);
});

test("finds the whole return type when it ends with a parenthesis", () => {
  const code = "const f = (x): typeof import(\n'x') => x;";
  expect(findTypes(code, "ts")).toEqual([":", "typeof", "import(", "'x')"]);
});

test("keeps the types that ts-blank-space leaves in place", () => {
  const jsx = "const a = <Grid<(x: Row) => (Cell)> />;";
  expect(findTypes(jsx, "tsx")).toEqual([]);
  const namespace = "namespace N { export function f(): (A) { return a } }";
  expect(findTypes(namespace, "ts")).toEqual([]);
});

test("finds nothing to report when the code has syntax errors", () => {
  expect(findTypes("const a: number = ;", "ts")).toBeUndefined();
  expect(
    findTypes("const a = ({/* hi */} <p>{b()}</p>);", "tsx"),
  ).toBeUndefined();
});

test.each([
  ["before a type", 0, 0, "export ", [": number"]],
  ["right before a type", 5, 0, "Name", [": number"]],
  ["inside a type", 7, 0, "big", [": bignumber"]],
  ["right after a type", 13, 0, "[]", [": number"]],
  ["after a type", 16, 1, "2", [": number"]],
  ["over the start of a type", 4, 3, "b", ["number"]],
  ["over the end of a type", 10, 5, "=", [": num"]],
  ["over the last part of a type", 7, 6, "Foo = f(", [": "]],
  ["over the whole type", 5, 8, "x", []],
])(
  "moves ranges when typing %s",
  (_, rangeOffset, rangeLength, text, expected) => {
    const code = "let a: number = 1;";
    const edited =
      code.slice(0, rangeOffset) + text + code.slice(rangeOffset + rangeLength);
    const ranges = moveRanges(
      [{ start: 5, end: 13 }],
      [{ rangeOffset, rangeLength, text }],
    );
    expect(textOf(edited, ranges)).toEqual(expected);
  },
);
