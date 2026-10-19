import React from 'react';

export default function NamedVersionControls({name,readOnly,bookmarks,onNameChange,onSave,onSelectRevision}) {
  return <div className="named-versions" aria-label="Named versions">
    <input aria-label="Version bookmark name" placeholder="Name this version" maxLength={120} value={name} onChange={onNameChange}/>
    <button disabled={readOnly || !name.trim()} onClick={onSave}>Save named version</button>
    {bookmarks.map(bookmark=><button key={bookmark.id} onClick={()=>onSelectRevision(bookmark.revision)}>{bookmark.label} · r{bookmark.revision}</button>)}
  </div>;
}
