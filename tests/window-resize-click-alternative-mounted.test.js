import test from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';import {createRequire} from 'node:module';import {pathToFileURL} from 'node:url';import {act} from 'react';
// Reuse ORIGINAL actual-resizer/React mounted fixture and original host boundary.
// No alternative resize implementation, DOM geometry or browser proof is claimed.
const fixtureURL=new URL('./window-resize-intent-mounted.test.js',import.meta.url),require=createRequire(fixtureURL);let source=await readFile(fixtureURL,'utf8');const end=source.indexOf("test('real mounted resize pointerup");assert.ok(end>0);source=source.slice(0,end).replace(/^import (.+?) from (['"])([^'"]+)\2;/gm,(line,binding,quote,path)=>path.startsWith('node:')?line:`import ${binding} from ${JSON.stringify(path.startsWith('.')?new URL(path,fixtureURL).href:pathToFileURL(require.resolve(path)).href)};`).replaceAll('import.meta.url',JSON.stringify(fixtureURL.href));const {default:mounted}=await import('data:text/javascript;base64,'+Buffer.from(source+'\nexport default mounted;').toString('base64'));
test('actual resize click offers staged width/height and Cancel leaves prior geometry and persistence untouched',()=>mounted(async f=>{
 const before=f.snapshot();await f.send('onClick',{detail:0});const field=label=>f.env.nativeNodes().find(node=>node.props['aria-label']===label);assert.ok(field('Resize width (pixels)'),'click/tap numeric width alternative is absent');assert.ok(field('Resize height (pixels)'),'click/tap numeric height alternative is absent');assert.deepEqual(f.snapshot(),before);assert.equal(f.commits.length,0);await act(async()=>field('Resize width (pixels)').props.onChange({target:{value:'-'}}));assert.equal(field('Resize width (pixels)').props.value,'-');assert.deepEqual(f.snapshot(),before);const cancel=f.env.nativeNodes().find(node=>node.props['aria-label']==='Cancel size entry');assert.ok(cancel);await act(async()=>cancel.props.onClick({preventDefault(){},stopPropagation(){}}));assert.deepEqual(f.snapshot(),before);assert.equal(f.commits.length,0);assert.equal(f.localWrites.length,0);
},{persisted:true}));

const field=(f,label)=>f.env.nativeNodes().find(node=>node.props['aria-label']===label);
const applyButton=f=>f.env.nativeNodes().find(node=>node.props.children==='Apply size');
async function dimensions(f,width,height){for(const [label,value]of [['Resize width (pixels)',width],['Resize height (pixels)',height]])await act(async()=>field(f,label).props.onChange({target:{value}}));}
test('numeric Apply uses original clamp and captured persistence once; retained double click cannot repeat',()=>mounted(async f=>{
 await f.send('onClick',{detail:0});await dimensions(f,'510','10000');const apply=applyButton(f).props.onClick;await act(async()=>{apply();apply();});assert.deepEqual(f.commits,[{width:510,height:842}]);assert.equal(f.parent.style.width,'510px');assert.equal(f.localWrites.length,1);assert.deepEqual(f.localWrites[0].value,{windowSizes:{tools:{width:510,height:842}},panelWidths:{tools:510}});assert.equal(field(f,'Resize width (pixels)'),undefined);
},{persisted:true}));
test('old numeric Apply cannot mutate a replacement panel or reset ABA owner',async()=>{
 for(const reason of ['parent','reset'])await mounted(async f=>{await f.send('onClick',{detail:0});await dimensions(f,'510','350');const apply=applyButton(f).props.onClick;if(reason==='parent')f.current().parentElement={...f.parent,style:{...f.parent.style}};else{await f.render({resetKey:'B'});await f.render({resetKey:undefined});}const before=f.snapshot();await act(async()=>apply());assert.deepEqual(f.snapshot(),before);assert.equal(f.commits.length,0);});
});
test('completed drag click stays a drag and plain subsequent keyboard activation opens numeric entry',()=>mounted(async f=>{
 await f.send('onPointerDown');await f.send('onPointerMove',{clientX:140});await f.send('onPointerUp');await f.send('onClick',{detail:1,pointerId:1});assert.equal(field(f,'Resize width (pixels)'),undefined);assert.equal(f.commits.length,1);await f.send('onClick',{detail:0});assert.ok(field(f,'Resize width (pixels)'));
}));
test('incoming persisted dimensions retire old numeric draft without overwriting new geometry',()=>mounted(async f=>{
 await f.send('onClick',{detail:0});await dimensions(f,'510','350');const apply=applyButton(f).props.onClick;await f.render({persistedSize:{width:470,height:320}});const before=f.snapshot();await act(async()=>apply());assert.deepEqual(f.snapshot(),before);assert.equal(f.parent.style.width,'470px');assert.equal(f.commits.length,0);
}));
test('composing and modified Enter leave staged dimensions uncommitted',()=>mounted(async f=>{
 await f.send('onClick',{detail:0});await dimensions(f,'510','350');for(const extra of [{isComposing:true},{nativeEvent:{isComposing:true}},{keyCode:229},{ctrlKey:true},{metaKey:true},{shiftKey:true}]){const surface=f.env.nativeNodes().find(node=>node.props.role==='dialog');await act(async()=>surface.props.onKeyDown({key:'Enter',target:{tagName:'INPUT'},preventDefault(){assert.fail('modified/composing Enter intercepted');},stopPropagation(){assert.fail('modified/composing Enter intercepted');},...extra}));}assert.equal(f.commits.length,0);assert.ok(field(f,'Resize width (pixels)'));
}));

test('hidden/inert opener and unrelated modal refuse retained numeric Apply',async()=>{
 for(const reason of ['hidden','modal'])await mounted(async f=>{await f.send('onClick',{detail:0});await dimensions(f,'510','350');const apply=applyButton(f).props.onClick,node=f.current(),prior=node.ownerDocument;if(reason==='hidden')node.closest=()=>({});else node.ownerDocument={querySelectorAll:()=>[{isConnected:true,getClientRects:()=>[{}],closest:()=>null,contains:()=>false}]};const before=f.snapshot();try{await act(async()=>apply());assert.deepEqual(f.snapshot(),before);assert.equal(f.commits.length,0);}finally{delete node.closest;node.ownerDocument=prior;}});
});

test('tiny and oversized requested dimensions show exact original fitted preview before mutation',async()=>{
 for(const [width,height,expected]of [['1','1',{width:240,height:160}],['10000','10000',{width:1112,height:842}]])await mounted(async f=>{const before=f.snapshot();await f.send('onClick',{detail:0});await dimensions(f,width,height);const preview=field(f,'Fitted size preview'),content=preview.props.children.flat().join('');assert.equal(content,`Requested ${width} by ${height} pixels; Apply fits to ${expected.width} by ${expected.height} pixels.`);assert.ok(content.includes(String(expected.width)),content);assert.ok(content.includes(String(expected.height)),content);assert.deepEqual(f.snapshot(),before);await act(async()=>applyButton(f).props.onClick());assert.deepEqual(f.commits,[expected]);});
});

test('compact viewport lowers original minimums and preview matches the actual applied pixels',()=>mounted(async f=>{
 window.innerWidth=300;window.innerHeight=180;const before=f.snapshot();await f.send('onClick',{detail:0});await dimensions(f,'1','1');const content=field(f,'Fitted size preview').props.children.flat().join('');assert.ok(content.includes('212'),content);assert.ok(content.includes('122'),content);assert.deepEqual(f.snapshot(),before);await act(async()=>applyButton(f).props.onClick());assert.deepEqual(f.commits,[{width:212,height:122}]);
}));
