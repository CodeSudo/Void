import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';

// Use the same parser as the client build, including for TSX.
export function lintSource(path, text) {
  const file = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true);
  const issues = [];
  function report(node, reason) {
    const { line, character } = file.getLineAndCharacterOfPosition(node.getStart(file));
    issues.push(`${path}:${line + 1}:${character + 1} ${reason}`);
  }
  function visit(node) {
    if (node.kind === ts.SyntaxKind.AnyKeyword) report(node, 'Use a specific type or narrow unknown.');
    if (ts.isDebuggerStatement(node)) report(node, 'Remove the debugger statement.');
    if (ts.isJsxAttribute(node) && node.name.getText(file) === 'dangerouslySetInnerHTML')
      report(node, 'Render catalog content as text.');
    if (ts.isCallExpression(node) || ts.isNewExpression(node)) {
      const callee = node.expression.getText(file);
      if (['eval', 'window.eval', 'Function'].includes(callee)) report(node, 'Avoid dynamic code execution.');
      if (['console.log', 'console.debug'].includes(callee))
        report(node, 'Remove debugging output from the client.');
      const first = node.arguments?.[0];
      if (
        first &&
        (ts.isArrowFunction(first) || ts.isFunctionExpression(first)) &&
        first.modifiers?.some((m) => m.kind === ts.SyntaxKind.AsyncKeyword)
      ) {
        if (ts.isNewExpression(node) && callee === 'Promise')
          report(first, 'Promise executors must be synchronous.');
        if (
          ts.isPropertyAccessExpression(node.expression) &&
          ['some', 'every', 'filter', 'find', 'findIndex', 'forEach'].includes(node.expression.name.text)
        )
          report(first, 'This array method does not wait for an async callback.');
      }
    }
    ts.forEachChild(node, visit);
  }
  visit(file);
  return issues;
}

if (import.meta.main) {
  const paths = readdirSync('src', { recursive: true })
    .filter((path) => /\.tsx?$/.test(path))
    .map((path) => join('src', path));
  paths.push('vite.config.ts');
  const issues = paths.flatMap((path) => lintSource(path, readFileSync(path, 'utf8')));
  if (issues.length) {
    console.error(issues.join('\n'));
    process.exitCode = 1;
  } else console.log(`Linted ${paths.length} TypeScript files.`);
}
