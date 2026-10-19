import {useEffect} from 'react';
import {gestureView} from '../shared/model.js';

export function useWorkspacePlayback({playing,work,historyIndex,speed,state,playTimer,replayClock,setPlaying,setReplayView,setHistoryIndex}){
  useEffect(() => setReplayView(null), [historyIndex]);
  useEffect(() => {
    if (!playing || !work) return;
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
    const resumedElapsed = replayClock.current.index === index ? replayClock.current.elapsed / speed : 0;
    replayClock.current = { index, elapsed: resumedElapsed * speed };
    let frame;
    if (samples?.length) {
      const animate = () => {
        const elapsed = performance.now() - started + resumedElapsed;
        if (elapsed >= delay - visibleDuration)
          setReplayView(gestureView(samples,
            visibleDuration > 0 ? Math.min(1,(elapsed - delay + visibleDuration)/visibleDuration)*gestureDuration : gestureDuration,
            state.view));
        if (elapsed < delay) frame = requestAnimationFrame(animate);
      };
      frame = requestAnimationFrame(animate);
    }
    playTimer.current = setTimeout(() => {
      setReplayView(null);
      setHistoryIndex(index + 1);
    }, Math.max(0, delay - resumedElapsed));
    return () => {
      replayClock.current = { index, elapsed: Math.min(delay, performance.now() - started + resumedElapsed) * speed };
      clearTimeout(playTimer.current); cancelAnimationFrame(frame);
    };
  }, [playing, historyIndex, speed, work?.events.length]);
}
