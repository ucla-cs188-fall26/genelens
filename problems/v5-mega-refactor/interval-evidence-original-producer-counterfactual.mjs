import {registerHooks} from 'node:module';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
const target=new URL('../../src/staged-scene-evidence.js',import.meta.url).href;
const source=execFileSync('git',['show','26afac81:src/staged-scene-evidence.js'],{encoding:'utf8'});
console.error('Original26af producer SHA256',createHash('sha256').update(source).digest('hex'));
registerHooks({load(url,context,next){return url===target?{format:'module',source,shortCircuit:true}:next(url,context);}});
