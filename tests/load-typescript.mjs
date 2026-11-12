import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import ts from 'typescript';

const root = new URL('../src/', import.meta.url);
function resolve(specifier, from) {
  const base = specifier.startsWith('@/') ? new URL(specifier.slice(2), root) : new URL(specifier, from);
  for (const ext of ['', '.ts', '.tsx', '/index.ts']) {
    const path = fileURLToPath(base) + ext;
    if (ext !== '' || /\.tsx?$/.test(path)) if (existsSync(path)) return pathToFileURL(path);
  }
  return null;
}
// Load TypeScript modules without changing the app's module format. Local imports ('@/…' and
// relative paths) are transpiled and inlined recursively; type-only imports vanish in transpile.
async function source(url) {
  let { outputText } = ts.transpileModule(readFileSync(url, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  });
  const specifiers = [...outputText.matchAll(/from ['"]((?:@\/|\.{1,2}\/)[^'"]+)['"]/g)].map(m => m[1]);
  for (const specifier of new Set(specifiers)) {
    const target = resolve(specifier, url);
    if (!target) continue;
    const inner = 'data:text/javascript;base64,' + Buffer.from(await source(target)).toString('base64');
    outputText = outputText.split(`'${specifier}'`).join(`'${inner}'`).split(`"${specifier}"`).join(`"${inner}"`);
  }
  return outputText;
}
/** data: URI of a transpiled module with its local imports inlined (for tests that patch sources). */
export async function typeScriptUri(url) { return 'data:text/javascript;base64,' + Buffer.from(await source(url)).toString('base64'); }
export async function loadTypeScript(url) {
  return import('data:text/javascript;base64,' + Buffer.from(await source(url)).toString('base64'));
}
