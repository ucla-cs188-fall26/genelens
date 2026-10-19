import React from 'react';
import {Share2} from 'lucide-react';

export default function WorkspaceHeaderActions({user,peers,onShare,onAccount}) {
  return <div className="header-actions">
    <div className="avatars">
      {[
        user,
        ...peers.map((p) => p.user).filter((p) => p.id !== user?.id),
      ]
        .filter((u, i, a) => a.findIndex((x) => x.id === u.id) === i)
        .slice(0, 4)
        .map((u) => (
          <span
            key={u.id}
            title={u.name}
            style={{
              background: u.color + "25",
              color: u.color,
              borderColor: u.color + "50",
            }}
          >
            {u.name[0].toUpperCase()}
          </span>
        ))}
    </div>
    <button className="share-button" onClick={onShare}>
      <Share2 size={14} />
      Share workspace
    </button>
    <button
      className="account-button"
      aria-label="Account"
      onClick={onAccount}
    >
      <span style={{ background: user?.color }}>{user?.name[0]}</span>
    </button>
  </div>;
}
