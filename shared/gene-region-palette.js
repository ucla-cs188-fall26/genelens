import {projectionWorkControl} from './projection-work.js';

// Finite categorical identity encoding; never an expression/activity scale.
export const GENE_REGION_PALETTE=Object.freeze([
 ['#4477aa',[68,119,170]],['#ee6677',[238,102,119]],['#228833',[34,136,51]],['#ccbb44',[204,187,68]],
 ['#66ccee',[102,204,238]],['#aa3377',[170,51,119]],['#bbbbbb',[187,187,187]],['#ee8866',[238,136,102]],
].map(([color,rgb])=>Object.freeze({color,rgb:Object.freeze(rgb)})));
const borders=Object.freeze(['#101820','#f4f4f4']);
const close=(left,right)=>Math.max(...GENE_REGION_PALETTE[left].rgb.map((value,index)=>Math.abs(value-GENE_REGION_PALETTE[right].rgb[index])))<100;

/** Complete source-order palette work. Adjacency means consecutive ordered
 * region boundaries, NOT every overlapping interval pair. At most two edges
 * are added per fragment; no quadratic overlap graph or scientific filtering.
 * All fragments of one immutable source identity share color and border. */
export function* geneRegionPaletteWork(genes,options={}){
 const work=projectionWorkControl(options),entries=[];work.check();
 for(let index=0;index<genes.length;index++){const receipt=work.step('gene-color-source');if(receipt){yield receipt;work.check();}const gene=genes[index];if(typeof gene.sourceIdentity!=='string')throw TypeError('Original source identity string required for gene region colors.');entries.push({gene,index,identity:gene.sourceIdentity});}
 let input=entries,output=new Array(entries.length);
 const compare=(left,right)=>left.gene.start-right.gene.start||left.gene.end-right.gene.end||(left.identity<right.identity?-1:left.identity>right.identity?1:0)||left.index-right.index;
 for(let width=1;width<entries.length;width*=2){for(let lower=0;lower<entries.length;lower+=2*width){const middle=Math.min(lower+width,entries.length),end=Math.min(lower+2*width,entries.length);let left=lower,right=middle;for(let index=lower;index<end;index++){const receipt=work.step('gene-color-sort');if(receipt){yield receipt;work.check();}output[index]=left<middle&&(right>=end||compare(input[left],input[right])<=0)?input[left++]:input[right++];}}[input,output]=[output,input];}
 const neighbors=new Map();let previous=null;
 for(const entry of input){const receipt=work.step('gene-color-adjacency');if(receipt){yield receipt;work.check();}if(!neighbors.has(entry.identity))neighbors.set(entry.identity,new Set());if(previous!==null&&previous!==entry.identity){neighbors.get(previous).add(entry.identity);neighbors.get(entry.identity).add(previous);}previous=entry.identity;}
 const styles=new Map();
 for(const [identity,adjacent]of neighbors){let hash=2166136261;for(const letter of identity){const receipt=work.step('gene-color-identity');if(receipt){yield receipt;work.check();}hash=Math.imul(hash^letter.charCodeAt(0),16777619);}const preferred=(hash>>>0)%GENE_REGION_PALETTE.length;let chosen=preferred,best=Infinity;
  for(let offset=0;offset<GENE_REGION_PALETTE.length;offset++){const candidate=(preferred+offset)%GENE_REGION_PALETTE.length;let conflicts=0;for(const other of adjacent){const receipt=work.step('gene-color-neighbor');if(receipt){yield receipt;work.check();}const style=styles.get(other);if(style&&close(candidate,style.paletteIndex))conflicts++;}if(conflicts<best){chosen=candidate;best=conflicts;}if(!conflicts)break;}
  let border=0;if(best){let dark=0,light=0;for(const other of adjacent){const receipt=work.step('gene-color-border');if(receipt){yield receipt;work.check();}const style=styles.get(other);if(style&&close(chosen,style.paletteIndex)){if(style.border===borders[0])dark++;else light++;}}border=dark>light?1:0;}
  styles.set(identity,Object.freeze({identity,color:GENE_REGION_PALETTE[chosen].color,border:borders[border],paletteIndex:chosen}));
 }
 let recurrences=0;previous=null;for(const entry of input){const receipt=work.step('gene-color-recurrence');if(receipt){yield receipt;work.check();}if(previous!==null&&previous!==entry.identity&&close(styles.get(previous).paletteIndex,styles.get(entry.identity).paletteIndex))recurrences++;previous=entry.identity;}
 const colors=[];for(const gene of genes){const receipt=work.step('gene-color-output');if(receipt){yield receipt;work.check();}colors.push(styles.get(gene.sourceIdentity));}
 work.check();return {colors:Object.freeze(colors),policy:Object.freeze({id:'ordered-source-neighbor-contrast-v1',paletteSize:GENE_REGION_PALETTE.length,borderTones:2,sourceIdentities:styles.size,neighborRecurrences:recurrences,meaning:'Source-record identity, not expression or activity. Colors and border tones may recur in dense overlaps; inspect labels and coverage counts.'})};
}
