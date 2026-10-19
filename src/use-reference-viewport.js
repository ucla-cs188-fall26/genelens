import {useEffect,useMemo,startTransition} from 'react';
import {api} from './api.js';
import {referenceTile} from '../shared/sequence-navigation.js';
import {validChromosomeMetadata} from '../shared/chromosome-metadata.js';
import {createChromosomeMetadataRequest} from './chromosome-metadata-request.js';

export function useReferenceViewport({work,state,view,sceneLevel,chromosomes,historyIndex,tileCache,setChromosomeAssembly,setChromosomes,setStream,setLoadingTiles,fail,metadataRetryEpoch=0,metadataOwnerToken,setMetadataStatus=()=>{},readMetadataScope,metadataSetTimer,metadataClearTimer}){
  useEffect(() => {
    if (!state.genome || state.genome === "custom") {
      setChromosomeAssembly(state.genome);
      setChromosomes([
        { name: state.chrom, size: state.sequence.length },
      ]);
      setMetadataStatus({assembly:state.genome,status:'ready',error:null});
      return;
    }
    let dead = false;
    const controller=new AbortController(),requestMetadata=createChromosomeMetadataRequest({request:api,setTimer:metadataSetTimer,clearTimer:metadataClearTimer});
    const token=metadataOwnerToken;
    const owns=()=>!dead&&(!readMetadataScope||readMetadataScope()?.assembly===state.genome&&readMetadataScope()?.epoch===metadataRetryEpoch&&readMetadataScope()?.token===token);
    setMetadataStatus({assembly:state.genome,status:'pending',error:null});
    requestMetadata("/genome/" + state.genome + "/chromosomes",{signal:controller.signal})
      .then((cs) => {
        if (!Array.isArray(cs)) throw new Error("Chromosome metadata must be a list.");
        if(!validChromosomeMetadata(cs))throw Error('Chromosome metadata contains invalid names or sizes.');
        if (owns()) {setChromosomes(cs);setChromosomeAssembly(state.genome);setMetadataStatus({assembly:state.genome,status:cs.length?'ready':'unavailable',error:cs.length?null:'No reference chromosome sizes are available.'});}
      })
      .catch((e) => {
        if (owns()) {setMetadataStatus({assembly:state.genome,status:'failed',error:e.message});fail(e.message);}
      });
    return () => {
      dead = true;
      controller.abort();
    };
  }, [state.genome,state.genome==='custom'?state.chrom:null,state.genome==='custom'?state.sequence.length:null,metadataRetryEpoch,metadataOwnerToken]);
  const tilePlan = useMemo(() => {
    if (view.span > 100000 || sceneLevel !== "sequence") return null;
    const chr = chromosomes.find(c => c.name === state.chrom);
    const { start, end } = referenceTile(view.center, view.span, chr?.size);
    return { start, end, key: `${state.genome}:${state.chrom}:${start}:${end}` };
  }, [view.center, view.span, sceneLevel, state.genome, state.chrom, chromosomes]);
  const viewportInsideLoaded = !!state.sequence &&
    Math.max(0, Math.floor(view.center - view.span)) >= state.start &&
    Math.ceil(view.center + view.span) <= state.end;
  useEffect(() => {
    if (!work || historyIndex !== null || state.genome === "custom") {
      setLoadingTiles(false);
      return;
    }
    if (
      !tilePlan ||
      viewportInsideLoaded
    ) {
      setStream(null);
      setLoadingTiles(false);
      return;
    }
    let dead = false;
    const cacheTile = (key, value) => {
      if (!tileCache.current.has(key) && tileCache.current.size >= 6)
        tileCache.current.delete(tileCache.current.keys().next().value);
      tileCache.current.set(key, value);
    };
    const cached = tileCache.current.get(tilePlan.key);
    if (cached) { startTransition(() => setStream(cached)); setLoadingTiles(false); return; }
    const timer = setTimeout(async () => {
      if(dead)return;
      setLoadingTiles(true);
      try {
        const { start, end, key } = tilePlan;
        const r = await api(
          "/region?" +
            new URLSearchParams({
              genome: state.genome,
              chrom: state.chrom,
              start,
              end,
              tracks: "false",
            }),
        );
        if (!dead) {
          cacheTile(key, r);
          startTransition(() => setStream(r));
          setLoadingTiles(false);
          // Sequence arrives before optional overlay requests; late responses
          // remain scoped to this tile by the effect's cancellation flag.
          api("/region?" + new URLSearchParams({
            genome: state.genome, chrom: state.chrom, start, end, tracks: "true",
          })).then((withTracks) => {
            const enriched = { ...r, tracks: withTracks.tracks, warnings: withTracks.warnings };
            cacheTile(key, enriched);
            if (!dead) startTransition(() => setStream(enriched));
          }).catch((e) => { if (!dead) fail(e.message); });
        }
      } catch (e) {
        if (!dead) fail(e.message);
      } finally {
        if (!dead) setLoadingTiles(false);
      }
    }, 80);
    return () => {
      dead = true;
      clearTimeout(timer);
    };
  }, [
    tilePlan?.key,
    viewportInsideLoaded,
    state.genome,
    state.chrom,
    state.start,
    state.end,
    historyIndex,
    !!work,
  ]);
}
