import { readFileSync } from 'node:fs';
import ts from 'typescript';

// Load dependency-free TypeScript modules without changing the app's module format.
export async function loadTypeScript(url) {
  const { outputText } = ts.transpileModule(readFileSync(url, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  });
  return import('data:text/javascript;base64,' + Buffer.from(outputText).toString('base64'));
}
