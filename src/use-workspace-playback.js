import {useEffect,useLayoutEffect,useMemo,useRef} from 'react';
import {gestureView} from '../shared/model.js';

export function useWorkspacePlayback({playing,work,userId,readPlaybackOwner,historyIndex,speed,state,playTimer,replayClock,setPlaying,setReplayView,setHistoryIndex}){
  const ownerKey=JSON.stringify([userId??null,work?.id??null]);
  const lifetime=useMemo(()=>({}),[playing,work?.id,userId,historyIndex,speed,work?.events]);
  const committed=useRef(null);
  useLayoutEffect(()=>{committed.current=lifetime;return()=>{if(committed.current===lifetime)committed.current=null;};},[lifetime]);
  useEffect(() => setReplayView(null), [historyIndex,work?.id,userId]);
  useEffect(() => {
    if (!playing || !work) return;
    let retired=false;
    const owns=()=>{
      if(retired||committed.current!==lifetime)return false;
      if(!readPlaybackOwner)return true;
      const current=readPlaybackOwner();
      return !!current&&current.workspaceId===work.id&&current.userId===userId&&current.historyIndex===historyIndex;
    };
    if(!owns())return;
    const index = historyIndex ?? 0;
    if (index >= work.events.length) {
      setPlaying(false);
      return;
    }
    const delay =
      index === 0
        ? 0
        : Math.max(
            1,
            (work.events[index].time - work.events[index - 1].time) / speed,
          );
    const nextEvent = work.events[index];
    const samples = nextEvent.type === "view" ? nextEvent.payload.samples : null;
    const gestureDuration = samples?.length ? samples.at(-1).time - samples[0].time : 0;
    const visibleDuration = Math.min(gestureDuration / speed, delay);
    const started = performance.now();
    const resumedElapsed = replayClock.current.ownerKey===ownerKey&&replayClock.current.index === index ? replayClock.current.elapsed / speed : 0;
    replayClock.current = { ownerKey,index, elapsed: resumedElapsed * speed };
    let frame;
    if (samples?.length) {
      const animate = () => {
        if(!owns())return;
        const elapsed = performance.now() - started + resumedElapsed;
        if (elapsed >= delay - visibleDuration)
          setReplayView(gestureView(samples,
            visibleDuration > 0 ? Math.min(1,(elapsed - delay + visibleDuration)/visibleDuration)*gestureDuration : gestureDuration,
            state.view));
        if (elapsed < delay) frame = requestAnimationFrame(animate);
      };
      frame = requestAnimationFrame(animate);
    }
    const timer = setTimeout(() => {
      if(!owns()||playTimer.current!==timer)return;
      retired=true;cancelAnimationFrame(frame);
      playTimer.current=null;
      setReplayView(null);
      setHistoryIndex(index + 1);
    }, Math.max(0, delay - resumedElapsed));
    playTimer.current=timer;
    return () => {
      retired=true;
      if(replayClock.current.ownerKey===ownerKey)replayClock.current = { ownerKey,index, elapsed: Math.min(delay, performance.now() - started + resumedElapsed) * speed };
      clearTimeout(timer);if(playTimer.current===timer)playTimer.current=null;cancelAnimationFrame(frame);
    };
  }, [lifetime]);
}
