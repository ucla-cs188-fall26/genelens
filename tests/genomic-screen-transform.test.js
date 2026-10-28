import test from 'node:test';import assert from 'node:assert/strict';
import {genomicScreenTransform} from '../shared/genomic-screen-transform.js';
import {screenGenomicDelta,wheelViewIntent} from '../shared/navigation-wheel.js';
for(const strand of ['+','-'])test(strand+': shared displayed ruler, interval, inverse picking and navigation preserve canonical coordinates',()=>{
 const view={center:150,span:100},axis=genomicScreenTransform({view,strand});
 for(const coordinate of [100,100.5,125,150,175,199.5,200])assert.ok(Math.abs(axis.coordinateAt(axis.x(coordinate))-coordinate)<1e-10);
 const interval=axis.interval(110,130);assert.ok(Math.abs(interval.x-(strand==='-'?729.2:227.6))<1e-10);assert.ok(Math.abs(interval.width-167.2)<1e-10);
 assert.equal(axis.arrow('+'),strand==='-'?'\u2190':'\u2192');assert.equal(axis.arrow('-'),strand==='-'?'\u2192':'\u2190');
 const projection=[{coordinate:axis.coordinateAt(144),x:-1},{coordinate:axis.coordinateAt(980),x:1}],delta=screenGenomicDelta(projection,40,836);assert.ok(strand==='-'?delta<0:delta>0);
 const anchor=125,zoomed=wheelViewIntent({view,strand,anchor,intent:{kind:'zoom',factor:.5}}).view,next=genomicScreenTransform({view:zoomed,strand});assert.equal(next.x(anchor),axis.x(anchor));
});
