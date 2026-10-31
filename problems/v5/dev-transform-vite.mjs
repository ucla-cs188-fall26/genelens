import {createServer} from 'vite';
import {fileURLToPath} from 'node:url';
import path from 'node:path';

// Load the original config/plugins/defines; override only isolated dev endpoints.
const root=fileURLToPath(new URL('../../',import.meta.url));
const output=process.env.BIOLENS_BROWSER_EVIDENCE_OUTPUT;
if(!output||!path.isAbsolute(output))throw Error('Absolute isolated browser evidence directory required.');
const server=await createServer({root,cacheDir:path.join(output,'vite-cache'),configFile:fileURLToPath(new URL('../../vite.config.js',import.meta.url)),
 server:{host:'127.0.0.1',port:5174,strictPort:true,proxy:{
  '/api':'http://127.0.0.1:3111',
  '/socket':{target:'ws://127.0.0.1:3111',ws:true}
 }}});
await server.listen();
server.printUrls();
for(const signal of ['SIGINT','SIGTERM'])process.once(signal,()=>{void server.close().finally(()=>process.exit(0));});
