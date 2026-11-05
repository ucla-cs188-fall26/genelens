import {selectCoreEvidence} from '../shared/evidence-source-identity.js';
import {respondProgressiveTrack} from './evidence-progress-response.js';
import {sendChromosomeOverviewJSON} from './workspace-json-publication.js';
import {resolveDependencyReadContext,bindDependencyReadContext} from './dependency-read-context.js';
// Registration is explicit and side-effect free on import. Bootstrap invokes
// this at the original position, after model artifacts and before guide routes.
export function installGenomeReferenceRoutes(app, {chromosomes, demonstration, chromosomeOverview, catalog, trackSchema, search, region, trackData, session=()=>null,readDependencyWorkspace}) {
  const sequencePurposes=new Map([['visible-sequence','foreground'],['motif-halo','background'],['transcript-flank','background'],['prefetch','prefetch']]);
  function sequenceKind(req){const purpose=req.query.purpose??'visible-sequence';if(!sequencePurposes.has(purpose))throw Object.assign(Error('Unsupported sequence purpose.'),{status:400});return sequencePurposes.get(purpose);}
  async function respond(req,res,kind,read,context=null,publish=(response,value)=>response.json(value)){
    const identity=context?.identity??session(req),controller=new AbortController();
    const demand=bindDependencyReadContext({principal:identity?'account:'+identity.userId:'anonymous',kind,signal:controller.signal},context);
    const abort=()=>controller.abort();
    const cleanup=()=>{req.removeListener?.('aborted',abort);res.removeListener?.('close',abort);res.removeListener?.('finish',cleanup);};
    req.once?.('aborted',abort);res.once?.('close',abort);res.once?.('finish',cleanup);
    try{if(req.aborted||res.destroyed)abort();if(controller.signal.aborted)return;const value=await read(demand);if(demand.isCurrent&&!demand.isCurrent())throw new DOMException('Dependency read authority retired.','AbortError');if(!controller.signal.aborted)publish(res,value);}
    catch(error){if(!controller.signal.aborted)throw error;}
    finally{cleanup();}
  }
  app.get("/api/genome/:genome/chromosomes", async (req, res) =>
    respond(req,res,'background',demand=>chromosomes(req.params.genome,demand)),
  );
  app.get('/api/demo',async(req,res)=>res.json(await demonstration()));
  // Overviews are ~1 MB each and change only with UCSC releases. The browser
  // keeps them across reloads and revalidates by ETag, so an unchanged one
  // costs a bodiless 304 instead of a full download.
  app.get("/api/genome/:genome/chromosome-overview",async(req,res)=>{
    res.set("Cache-Control","private, no-cache");
    return respond(req,res,'background',demand=>chromosomeOverview(req.params.genome,req.query.chrom,demand),null,sendChromosomeOverviewJSON);
  });
  // The full catalog (~25k tracks, 35 MB of JSON for hg38) is for the track
  // browser. view=context keeps only available gene-renderer sources, the rows
  // that startup gene-source resolution reads. Both revalidate by ETag.
  app.get("/api/genome/:genome/tracks", async (req, res) => {
    if(req.query.view!==undefined&&req.query.view!=='context')throw Object.assign(Error('Unsupported catalog view.'),{status:400});
    res.set("Cache-Control","private, no-cache");
    const context=req.query.view==='context';
    return respond(req,res,'background',async demand=>{const tracks=await catalog(req.params.genome, {hubUrl:req.query.hubUrl},demand);if(!context||!Array.isArray(tracks))return tracks;const core=new Set(selectCoreEvidence(tracks).map(track=>track.id));return tracks.filter(track=>track?.compatibility?.state==='available'&&(track.compatibility.renderer==='gene'||core.has(track.id)));});
  });
  app.get("/api/genome/:genome/schema", async (req,res) =>
    respond(req,res,'background',demand=>trackSchema(req.params.genome,req.query.id,{hubUrl:req.query.hubUrl},demand)),
  );
  app.get("/api/genome/:genome/search", async (req, res) =>
    respond(req,res,'background',demand=>search(req.params.genome, req.query.q,demand)),
  );
  app.get("/api/region", async (req, res) =>
    respond(req,res,sequenceKind(req),demand=>region({ ...req.query, tracks: req.query.tracks !== "false" },demand),resolveDependencyReadContext(req,{session,readDependencyWorkspace},'region')),
  );
  app.get("/api/track", async (req, res) => {
    const context=resolveDependencyReadContext(req,{session,readDependencyWorkspace},'track');
    const delivery=req.query.delivery;
    if(delivery!==undefined&&delivery!=='progressive')throw Object.assign(Error('Unsupported track delivery mode.'),{status:400});
    const { genome, chrom, id, kind } = req.query,
      start = Number(req.query.start),
      end = Number(req.query.end);
    if (
      !Number.isSafeInteger(start) ||
      !Number.isSafeInteger(end) ||
      start < 0 ||
      end <= start ||
      end > 5000000000
    )
      throw Object.assign(new Error("Track coordinates must be safe integers with 0 <= start < end <= 5,000,000,000."), {status:400});
    if(delivery==='progressive')return respondProgressiveTrack(req,res,{session,context,read:(demand,onProgress)=>trackData(genome,chrom,start,end,id,kind,{hubUrl:req.query.hubUrl,onProgress},demand)});
    return respond(req,res,'background',demand=>trackData(genome, chrom, start, end, id, kind, {hubUrl:req.query.hubUrl},demand),context);
  });
}
