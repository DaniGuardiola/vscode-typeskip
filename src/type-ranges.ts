import { blankSourceFile } from "ts-blank-space";
import ts from "typescript";

export type TypeRange = { start: number; end: number };

type Change = { rangeOffset: number; rangeLength: number; text: string };

/** Finds the code that only exists for types. Returns undefined if the code has syntax errors. */
export function findTypeRanges(
  code: string,
  language: "ts" | "tsx",
): TypeRange[] | undefined {
  const sourceFile = ts.createSourceFile(`file.${language}`, code, {
    languageVersion: ts.ScriptTarget.ESNext,
    jsDocParsingMode: ts.JSDocParsingMode.ParseNone,
  });

  // The public way to get these needs a whole ts.Program.
  const { parseDiagnostics } = sourceFile as ts.SourceFile & {
    parseDiagnostics: ts.Diagnostic[];
  };
  if (parseDiagnostics.length > 0) return undefined;

  const blanked = restoreParentheses(sourceFile, blankSourceFile(sourceFile));
  const ranges: TypeRange[] = [];
  for (let i = 0; i < code.length; i++) {
    if (code[i] === blanked[i]) continue;
    const start = i;
    while (i < code.length && code[i] !== blanked[i]) i++;
    ranges.push({ start, end: i });
  }
  return ranges;
}

/** To keep multiline functions valid, ts-blank-space moves their parentheses into the types. */
function restoreParentheses(sourceFile: ts.SourceFile, blanked: string) {
  const restored = blanked.split("");
  const nodes: ts.Node[] = [sourceFile];
  for (const node of nodes) {
    ts.forEachChild(node, (child) => void nodes.push(child));
    // Function types have no body, and their parentheses never move.
    if (!ts.isFunctionLike(node) || !("body" in node) || !node.body) continue;

    const { typeParameters, parameters, type } = node;
    if (typeParameters && blanked[typeParameters.pos - 1] === "(")
      restored[parameters.pos - 1] = "(";
    if (type && blanked[type.end - 1] === ")") {
      const close = node
        .getChildren(sourceFile)
        .find(({ kind }) => kind === ts.SyntaxKind.CloseParenToken);
      // Still there in namespaces with values, which stay as they are.
      if (!close || blanked[close.end - 1] === ")") continue;
      restored[close.end - 1] = ")";
      restored[type.end - 1] = " ";
    }
  }
  return restored;
}

/** Moves the ranges along with an edit, leaving out text typed at their edges. */
export function moveRanges(
  ranges: TypeRange[],
  changes: readonly Change[],
): TypeRange[] {
  return changes.reduce((moved, { rangeOffset, rangeLength, text }) => {
    const changeEnd = rangeOffset + rangeLength;
    const shift = text.length - rangeLength;
    return moved
      .map(({ start, end }) => ({
        start: start < rangeOffset ? start : Math.max(start, changeEnd) + shift,
        end: end > changeEnd ? end + shift : Math.min(end, rangeOffset),
      }))
      .filter(({ start, end }) => start < end);
  }, ranges);
}
