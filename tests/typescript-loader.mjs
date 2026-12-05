// Node test runner adapter. Type safety is checked separately by tsc --noEmit.
import {readFile} from 'node:fs/promises';
import ts from 'typescript';

export async function load(url,context,nextLoad) {
  if(!url.endsWith('.ts'))return nextLoad(url,context);
  const source=await readFile(new URL(url),'utf8');
  const result=ts.transpileModule(source,{
    fileName:new URL(url).pathname,
    compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,verbatimModuleSyntax:true},
  });
  return {format:'module',source:result.outputText,shortCircuit:true};
}
