import React from 'react';

export default function GraphicsRecoveryNotice({onKeep}) {
  return <div className="graphics-recovery" role="alert">
    Graphics are unavailable. A temporary conventional editor is open; your saved dock arrangement is unchanged.
    <button onClick={onKeep}>Keep conventional browser open</button>
  </div>;
}
