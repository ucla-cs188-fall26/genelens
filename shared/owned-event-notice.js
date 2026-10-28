export const OWNED_EVENT_PROTOCOL='owned-next-v1';
export const OWNED_EVENT_NOTICE='owned-event';
export const OWNED_MEMBER_PROTOCOL='owned-members-v1';
export const OWNED_MEMBER_NOTICE='owned-members';
export const OWNED_MEMBER_NOTICE_ACK='owned-member-notice-ack';
export const OWNED_EVENT_NOTICE_ACK='owned-event-notice-ack';
// Bounded wire metadata from the original 128-character workspace and
// 80-character event identities; scientific event bodies never enter this frame.
export const OWNED_EVENT_NOTICE_UNITS=1040;
const types=Object.freeze(['view','selection','annotation','overlay','freeformAnnotation','removeFreeformAnnotation','removeAnnotation','updateAnnotation','restoreAnnotation']);
function sendPending(peer){
 if(peer.pendingOwnedMembershipNotice!=null||peer.pendingOwnedEventNotice!==null)return;
 const members=peer.latestOwnedMembershipNotice??0;if(members>(peer.acknowledgedOwnedMembershipNotice??0)){peer.pendingOwnedMembershipNotice=members;peer.socket.send(JSON.stringify({type:OWNED_MEMBER_NOTICE,workspaceId:peer.workspaceId,revision:members}));return;}
 const latest=peer.latestOwnedEventNotice;if(peer.pendingOwnedEventNotice!==null||!latest||latest.revision<=(peer.acknowledgedOwnedEventRevision||0))return;
 peer.pendingOwnedEventNotice=latest.revision;
 peer.socket.send(JSON.stringify({type:OWNED_EVENT_NOTICE,workspaceId:peer.workspaceId,revision:latest.revision,eventId:latest.eventId,eventType:latest.eventType,echo:latest.echo}));
}
/** Coalesce invalidation metadata only. All canonical records remain in storage
 * and are consumed consecutively through the admitted native event reader. */
export function publishOwnedEventNotice(peer,message){
 if(peer.ownedNextEvents&&peer.ownedMemberNotices&&message.type==='members'&&typeof peer.workspaceId==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(peer.workspaceId)){const next=(peer.latestOwnedMembershipNotice??0)+1;if(!Number.isSafeInteger(next)){peer.socket.terminate();return true;}peer.latestOwnedMembershipNotice=next;sendPending(peer);return true;}
 if(!peer.ownedNextEvents||typeof peer.workspaceId!=='string'||!/^[A-Za-z0-9_-]{1,128}$/.test(peer.workspaceId)||message.type!=='event'||!types.includes(message.event?.type)||typeof message.event?.id!=='string'||!message.event.id||message.event.id.length>80||!Number.isSafeInteger(message.revision)||message.revision<1||message.event.revision!==message.revision)return false;
 if(!peer.latestOwnedEventNotice||message.revision>peer.latestOwnedEventNotice.revision)peer.latestOwnedEventNotice={revision:message.revision,eventId:message.event.id,eventType:message.event.type,echo:message.event.userId===peer.userId};
 sendPending(peer);return true;
}
export function acknowledgeOwnedEventNotice(peer,message){
 if(peer.ownedMemberNotices&&message.type===OWNED_MEMBER_NOTICE_ACK){if(!Number.isSafeInteger(message.revision)||message.revision<1||peer.pendingOwnedMembershipNotice==null||message.revision!==peer.pendingOwnedMembershipNotice)return false;peer.acknowledgedOwnedMembershipNotice=peer.pendingOwnedMembershipNotice;peer.pendingOwnedMembershipNotice=null;sendPending(peer);return true;}
 if(!peer.ownedNextEvents||message.type!==OWNED_EVENT_NOTICE_ACK||!Number.isSafeInteger(message.revision)||message.revision<1||peer.pendingOwnedEventNotice===null||message.revision!==peer.pendingOwnedEventNotice)return false;
 const consumed=peer.pendingOwnedEventNotice;peer.pendingOwnedEventNotice=null;peer.acknowledgedOwnedEventRevision=consumed;
 sendPending(peer);
 return true;
}
