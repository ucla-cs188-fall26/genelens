import path from 'node:path';
import {stat} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';

// Preserve the supplied venv launcher path: resolving a symlink to the base
// Python binary can bypass the environment containing the research packages.
export async function resolveBrowserPython(executable){
 if(typeof executable!=='string'||!executable.trim()||!path.isAbsolute(executable))throw Error('PythonExecutable must be an absolute existing executable file path.');
 const resolved=path.resolve(executable),info=await stat(resolved);
 if(!info.isFile()||process.platform==='win32'&&!resolved.toLowerCase().endsWith('.exe'))throw Error('PythonExecutable must identify an existing executable file.');
 return resolved;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(path.resolve(process.argv[1])).href){
 try{console.log(await resolveBrowserPython(process.argv[2]));}catch(error){console.error(error.message);process.exitCode=1;}
}
