import {evidenceWireResponse} from '../../tests/helpers/evidence-wire-response.js';

// Controlled API only. Non-track and legacy document reads retain JSON; an
// explicitly progressive track must exercise the actual strict wire decoder.
export async function fulfillEvidenceFixture(route,data){
 const url=new URL(route.request().url());
 if(url.pathname!=='/api/track'||url.searchParams.get('delivery')!=='progressive')return route.fulfill({json:data});
 const response=evidenceWireResponse(url.href,data,{sourceTrack:data.sourceTrack||data.catalogId||url.searchParams.get('id'),sample:data.sourceSample??data.sample??null,snapshotId:data.snapshotId??null});
 return route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:await response.text()});
}
