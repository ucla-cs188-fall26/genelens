const clamp=(value,min,max)=>Math.max(min,Math.min(max,value));
const overlap=(a,b)=>Math.max(0,Math.min(a.left+a.width,b.left+b.width)-Math.max(a.left,b.left))*Math.max(0,Math.min(a.top+a.height,b.top+b.height)-Math.max(a.top,b.top));
export function interactionEnvelope(points,bounds,padding=8){
  const visible=points.filter(point=>Number.isFinite(point.x)&&Number.isFinite(point.y)&&point.z>=-1&&point.z<=1);
  if(!visible.length)return null;
  const left=Math.max(bounds.left,Math.min(...visible.map(point=>point.x))-padding),right=Math.min(bounds.right,Math.max(...visible.map(point=>point.x))+padding);
  const top=Math.max(bounds.top,Math.min(...visible.map(point=>point.y))-padding),bottom=Math.min(bounds.bottom,Math.max(...visible.map(point=>point.y))+padding);
  return right>left&&bottom>top?{left,top,width:right-left,height:bottom-top}:null;
}

/** Presentation-only placement. Existing user placements win, never biological priority.
 * Callers may mark existing card rectangles protectedUI: keep the original
 * anchor-first policy, then avoid covering their controls before comparing
 * aggregate soft-obstacle overlap. Unmarked callers retain their old ordering.
 */
export function placeContextCards(cards,bounds,obstacles=[]) {
  const occupied=[...obstacles],placed=[];
  const anchors=[...cards,...obstacles].filter(card=>Number.isFinite(card.anchor?.x)&&Number.isFinite(card.anchor?.y)).map(card=>({left:card.anchor.x-24,top:card.anchor.y-24,width:48,height:48}));
  const ordered=[...cards].sort((a,b)=>Number(Boolean(b.saved))-Number(Boolean(a.saved))||String(a.id).localeCompare(String(b.id)));
  for(const card of ordered){
    const width=Math.min(card.width,Math.max(1,bounds.right-bounds.left)),height=Math.min(card.height,Math.max(1,bounds.bottom-bounds.top));
    const rect=(left,top)=>({left:clamp(left,bounds.left,bounds.right-width),top:clamp(top,bounds.top,bounds.bottom-height),width,height});
    const x=card.anchor?.x??bounds.left,y=card.anchor?.y??bounds.top,gap=32;
    const candidates=card.saved?[rect(card.saved.left,card.saved.top)]:[
      rect(x+gap,y-height/2),rect(x-gap-width,y-height/2),rect(x-width/2,y+gap),rect(x-width/2,y-gap-height),
      ...occupied.flatMap(item=>[rect(item.left+item.width+gap,item.top),rect(item.left-width-gap,item.top),rect(item.left,item.top+item.height+gap),rect(item.left,item.top-height-gap)]),
      rect(bounds.left,bounds.top),rect(bounds.right-width,bounds.top),rect(bounds.left,bounds.bottom-height),rect(bounds.right-width,bounds.bottom-height),
    ];
    const score=position=>({anchorArea:anchors.reduce((sum,item)=>sum+overlap(position,item),0),protectedArea:occupied.reduce((sum,item)=>sum+(item.protectedUI?overlap(position,item):0),0),area:occupied.reduce((sum,item)=>sum+overlap(position,item),0),distance:Math.hypot(position.left+width/2-x,position.top+height/2-y)});
    candidates.sort((a,b)=>score(a).anchorArea-score(b).anchorArea||score(a).protectedArea-score(b).protectedArea||score(a).area-score(b).area||score(a).distance-score(b).distance);
    const position=candidates[0],occluded=score(position).area>0;
    placed.push({id:card.id,...position,occluded,placement:card.saved?'user':'automatic',anchor:card.anchor});occupied.push(position);
  }
  return {cards:placed,overlapCount:placed.filter(card=>card.occluded).length};
}

export const presentationBudgets={
  full:{geometrySamples:220,evidenceBins:160,labelCount:24,dpr:1.5},
  balanced:{geometrySamples:120,evidenceBins:96,labelCount:12,dpr:1.25},
  reduced:{geometrySamples:64,evidenceBins:48,labelCount:6,dpr:1},
};
export function initialRenderLoad(){return {tier:'full',samples:[],badWindows:0,goodWindows:0,lastChange:-Infinity,p95:null};}
/** Active frame callback intervals are scheduling evidence, NOT measured GPU FPS.
 * Caller must exclude hidden/idle demand-render gaps. Never changes scientific inputs.
 */
export function observeRenderLoad(previous,sample){
  if(!sample.active||sample.hidden||!Number.isFinite(sample.frameMs)||sample.frameMs<=0||!Number.isFinite(sample.now))return previous;
  const samples=[...previous.samples,Math.min(1000,sample.frameMs)];
  if(samples.length<30)return {...previous,samples};
  const sorted=[...samples].sort((a,b)=>a-b),p95=sorted[Math.ceil(sorted.length*.95)-1];
  let badWindows=p95>33?previous.badWindows+1:0,goodWindows=p95<20?previous.goodWindows+1:0,tier=previous.tier,lastChange=previous.lastChange;
  if(sample.now-lastChange>=5000){
    const tiers=['full','balanced','reduced'],index=tiers.indexOf(tier);
    if(badWindows>=2&&index<2){tier=tiers[index+1];lastChange=sample.now;badWindows=0;goodWindows=0;}
    else if(goodWindows>=3&&index>0){tier=tiers[index-1];lastChange=sample.now;badWindows=0;goodWindows=0;}
  }
  return {tier,samples:[],badWindows,goodWindows,lastChange,p95};
}
