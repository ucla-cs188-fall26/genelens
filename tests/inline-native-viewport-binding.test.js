import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';

const source=await readFile(new URL('../src/InlineSequenceEditor.jsx',import.meta.url),'utf8'),nodes=[];
function walk(node){if(!node||typeof node!=='object')return;if(node.type)nodes.push(node);for(const value of Object.values(node))if(Array.isArray(value))value.forEach(walk);else if(value&&typeof value==='object')walk(value);}
walk(createRequire(import.meta.url)('@babel/parser').parse(source,{sourceType:'module',plugins:['jsx']}));
function actualOptions(env){
 const calls=nodes.filter(node=>node.type==='CallExpression'&&node.callee.name==='useNativeEditorViewport');
 assert.equal(calls.length,1,'actual Inline binds one native viewport owner');
 const argument=source.slice(calls[0].arguments[0].start,calls[0].arguments[0].end);
 return Function('env',`with(env){return (${argument});}`)(env);
}
function fixture(){
 const node={isConnected:true},owner={},lifetime={};
 const env={clipboardOwner:owner,input:{current:node},viewport:{center:50100},state:{start:100},sequence:'A'.repeat(100000),strand:'-',nativeValue:'A'.repeat(100000),
  nativeViewportOffset:({center,start,length,strand})=>strand==='-'?length-(center-start):center-start,
  viewportObstructed:false,focusEnabled:true,isFocused:false,focused:{current:false},saving:0,pending:{current:0},failed:null,bulk:null,
  compositionBlocked:()=>false,draftStorage:{status:()=>({blocked:false,draft:null})},shadow:{current:'A'.repeat(100000)},displayedAuthoritative:'A'.repeat(100000),
  committedClipboardOwner:{current:owner},currentLifetime:{current:lifetime},lastIdentity:{current:lifetime},lifetimeIdentity:lifetime,readOnly:false,isLive:true};
 return env;
}

test('actual Inline binding uses full value/global target and all existing idle follow barriers',()=>{
 const env=fixture(),options=actualOptions(env);
 assert.equal(options.owner,env.clipboardOwner);assert.equal(options.inputRef,env.input);assert.equal(options.value,env.nativeValue);assert.equal(options.target,50000);assert.equal(options.enabled,true);assert.equal(options.readCurrent(),true);
 assert.equal(options.obstructed,false);assert.equal(actualOptions({...env,viewportObstructed:true}).obstructed,true);
 for(const patch of [
  {focusEnabled:false},{isFocused:true},{focused:{current:true}},{saving:1},{pending:{current:1}},
  {failed:{sequence:'retained'}},{bulk:{payload:{}}},{compositionBlocked:()=>true},
  {draftStorage:{status:()=>({blocked:true,draft:null})}},{draftStorage:{status:()=>({blocked:false,draft:{sequence:'retained'}})}},
  {shadow:{current:'changed'}},{viewport:null},
 ])assert.equal(!!actualOptions({...env,...patch}).enabled,false,JSON.stringify(Object.keys(patch)));
 // Read-only is a mutation gate, not permission to steal focus or lose source
 // ownership. Showing the current exact readonly sequence may still scroll.
 assert.equal(actualOptions({...env,readOnly:true}).enabled,true);
});

test('actual Inline readCurrent refuses literal retired source/owner and synchronous newer typed intent',()=>{
 const env=fixture(),options=actualOptions(env);
 for(const [key,replacement] of [['committedClipboardOwner',{current:{}}],['currentLifetime',{current:{}}],['lastIdentity',{current:{}}],['pending',{current:1}],['focused',{current:true}],['shadow',{current:'changed'}]]){
  const original=env[key];env[key]=replacement;
  // Captured closures read the actual mutable ref objects, not re-evaluated
  // source. Replace their current value to emulate layout/event retirement.
  env[key]=original;const old=original.current;original.current=replacement.current;
  assert.equal(options.readCurrent(),false,key);original.current=old;
 }
});

test('actual Inline composition source guard is independent of camera presentation-window changes',()=>{
 const text=source.slice(source.indexOf('onCompositionEnd='),source.indexOf('onPaste='));
 assert.ok(text.includes('active.sequence!==shadow.current'));
 assert.ok(text.includes('active.identity!==identity'));
 assert.doesNotMatch(text,/active\.windowStart/,'camera context movement alone must not manufacture a composition conflict');
});
