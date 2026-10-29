import React from 'react';
import SliderPrecisionControl from './SliderPrecisionControl.jsx';
import {Pause,Play} from 'lucide-react';
import NamedVersionControls from './NamedVersionControls.jsx';

export default function HistoricalPlaybackControls({shownPanel,historyIndex,headRevision,playing,speed,readOnly,onTogglePlaying,onRevisionChange,navigationOwner,isNavigationCurrent,onSpeedChange,onRestore,onReturnLive,bookmarkName,bookmarks,onBookmarkNameChange,onSaveBookmark,onSelectBookmark}) {
  return <div className="replay-controls" role="region" aria-label="Historical playback">
    <span>Recorded {shownPanel} panel · Revision {historyIndex} of {headRevision}</span>
    <button onClick={onTogglePlaying}>
      {playing ? <Pause size={15} /> : <Play size={15} />}
      {playing ? 'Pause' : 'Continue replay'}
    </button>
    <input aria-label="History revision" type="range" min="0" max={headRevision} value={historyIndex} onChange={onRevisionChange}/><SliderPrecisionControl value={historyIndex} min={0} max={headRevision} label="History revision precision" units="revision" owner={navigationOwner} isCurrent={isNavigationCurrent} onChange={onRevisionChange}/>
    <select aria-label="Replay speed" value={speed} onChange={onSpeedChange}>
      {[1,5,20,100].map(value=><option key={value} value={value}>{value}×</option>)}
    </select>
    <button disabled={readOnly} onClick={onRestore}>Restore this version</button>
    <button onClick={onReturnLive}>Return to live</button>
    <NamedVersionControls name={bookmarkName} readOnly={readOnly} bookmarks={bookmarks} onNameChange={onBookmarkNameChange} onSave={onSaveBookmark} onSelectRevision={onSelectBookmark}/>
  </div>;
}
