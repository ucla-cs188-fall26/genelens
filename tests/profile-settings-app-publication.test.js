import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {loadJasparVertebrates} from '../shared/jaspar-library.js';
import {mountedChrome,chromeText} from './helpers/mounted-workspace-chrome.js';
const {parse}=createRequire(import.meta.url)('@babel/parser');
function nodes(value,out=[]){if(!value||typeof value!=='object')return out;if(value.type)out.push(value);for(const [key,child]of Object.entries(value))if(key!=='loc'&&child&&typeof child==='object')Array.isArray(child)?child.forEach(item=>nodes(item,out)):nodes(child,out);return out;}

test('actual App publishes catalog context from a distinct settings-source/layout owner and retains existing root ownership',async()=>{
 const source=await readFile(new URL('../src/App.jsx',import.meta.url),'utf8'),all=nodes(parse(source,{sourceType:'module',plugins:['jsx']})),calls=all.filter(node=>node.type==='CallExpression'&&node.callee?.name==='useProfileSettingsCatalog');assert.equal(calls.length,1,'actual App must own the read-only current catalog channel');
 assert.match(source,/useMemo\(\(\)=>\(\{\}\),\[settingsSourceOwner,layout\]\)/);assert.match(source,/profileSettingsCatalog:profileCatalog\.catalog/);assert.match(source,/commandHandlers\[PROFILE_SETTINGS_HANDLER\].*openSettingsDestination\(metadata\.command\.id,'automatic',/);assert.match(source,/metadata\.context\.profileSettingsCatalog\?\.isCurrent\(\)===true&&!!verifiedProfileTarget/);
 const providers=all.filter(node=>node.type==='JSXOpeningElement'&&node.name.type==='JSXMemberExpression'&&node.name.object.name==='ProfileSettingsCatalogContext');assert.equal(providers.length,1);assert.match(source.slice(providers[0].start,providers[0].end),/value=\{profileCatalog\.channel\}/);
 assert.match(source,/useWorkspaceKeyboard\(\{rootRef:workspaceRoot,/);
});

test('actual JASPAR component publishes its existing controller status/library without loading a second catalog for command search',async()=>{
 const source=await readFile(new URL('../src/JasparCollection.jsx',import.meta.url),'utf8');assert.match(source,/useContext\(ProfileSettingsCatalogContext\)/);assert.match(source,/profileChannel\?\.claim\(\{status:controller\.status,library:controller\.library,rowTargetsReady:controller\.status==='ready'&&!!verifiedJasparCatalog\(controller\.library\)\}\)/);assert.match(source,/\[profileChannel,controller\.status,controller\.library\]/);
 assert.equal((source.match(/loadJasparVertebrates\(\)/g)||[]).length,1,'only the original scientific library controller may load');
});

test('actual palette qualifies40 shown dynamic matches instead of silently implying a complete1019-row list',async()=>{
 const library=await loadJasparVertebrates();await mountedChrome('CommandPaletteDialog',{initialQuery:'jaspar',context:{ownerToken:{},profileSettingsCatalog:{status:'ready',library,isCurrent:()=>true}},handlers:{}},({all})=>{
  assert.equal(all.filter(node=>node.type==='button'&&/^JASPAR MA/.test(node.props['aria-label']||'')).length,40);
  const status=all.find(node=>node.props.role==='status');assert.match(chromeText(status),/Showing 40 of 1019 matching verified profile destinations/);assert.match(chromeText(status),/Refine/);
 });
});
