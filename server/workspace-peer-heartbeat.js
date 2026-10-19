// Scheduling policy only: peers/rates/database and shutdown stay server-owned.
export function startWorkspacePeerHeartbeat({peers,rates,getDatabase,now,schedule}) {
  const heartbeat = schedule(() => {
    for (const p of peers.values()) {
      if (
        !getDatabase().sessions[p.token] ||
        getDatabase().sessions[p.token].expires < now() ||
        !p.alive
      ) {
        p.socket.terminate();
        continue;
      }
      p.alive = false;
      p.socket.ping();
    }
    for (const [k, v] of rates) if (now() - v.time > 120000) rates.delete(k);
  }, 20000);
  heartbeat.unref();
  return heartbeat;
}
