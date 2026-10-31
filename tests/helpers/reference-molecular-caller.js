import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
const require=createRequire(import.meta.url);
// Reuse the existing original molecular JSX loader, including its canonical
// contexts and leaf-only host substitutions. No Molecule/hook logic is mocked.
export async function actualReferenceMolecularCaller(){
 const origin=new URL('../evidence-surface-ctrl-mounted.test.js',import.meta.url);
 const text=await readFile(origin,'utf8'),end=text.indexOf('const Tracks=');
 if(end<0)throw Error('Original molecular fixture boundary moved.');
 let source=text.slice(0,end).replaceAll('import.meta.url',JSON.stringify(origin.href));
 source=source.replace(/^import (.+) from '([^']+)';$/gm,(_,binding,specifier)=>`import ${binding} from ${JSON.stringify(specifier.startsWith('.')?new URL(specifier,origin).href:specifier.startsWith('node:')?specifier:pathToFileURL(require.resolve(specifier)).href)};`);
 source+="\nconst module=await load('SceneMolecularRenderers',{capture:true,tail:'export function MountedReferenceMolecule(props){globalThis.__referenceMolecularTree=Molecule(props);return null;}'});export const Mounted=module.MountedReferenceMolecule;";
 return import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
}
