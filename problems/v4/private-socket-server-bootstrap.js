// Explicit fork-only diagnostic entry, NOT a production server entry/launcher.
import {createPrivateStopProtocol,STOP_SCHEMA} from './private-socket-stop-protocol.js';
const nonce=process.env.BIOLENS_PRIVATE_STOP_NONCE;
const parentPid=Number(process.env.BIOLENS_PRIVATE_STOP_PARENT_PID);
delete process.env.BIOLENS_PRIVATE_STOP_NONCE;
delete process.env.BIOLENS_PRIVATE_STOP_PARENT_PID;
const reject=()=>{throw Error('Private diagnostic bootstrap prerequisite failed.');};
if(!process.channel||!process.connected||typeof process.send!=='function'||parentPid!==process.ppid||!Number.isSafeInteger(parentPid)||parentPid<1||typeof nonce!=='string'||!/^[a-f0-9]{64}$/.test(nonce))reject();
if(process.env.BIOLENS_SERVER_SOCKET_DIAGNOSTIC!=='1'||process.env.HOST!=='127.0.0.1'||!process.env.BIOLENS_DATA||process.listeners('SIGTERM').length!==0||process.listeners('SIGINT').length!==0)reject();
// The sole actual application; no duplicate routes, exports, timeouts or stores.
await import('../../server/index.js');
const term=process.listeners('SIGTERM'),interrupt=process.listeners('SIGINT');
if(term.length!==1||interrupt.length!==1||term[0]!==interrupt[0]||term[0].name!=='start')reject();
const receive=createPrivateStopProtocol({nonce,parentPid,currentParentPid:()=>process.ppid,connected:()=>process.connected,handlers:()=>process.listeners('SIGTERM'),emitSignal:()=>process.emit('SIGTERM'),reply:message=>{if(!process.connected)return false;return process.send(message,error=>{/* Delivery remains unconfirmed; parent requires exit/EOF evidence. */});}});
process.on('message',receive);
// Installation-ready is NOT HTTP-listening, scientific readiness or completion.
process.send({schema:STOP_SCHEMA,event:'INSTALLED',pid:process.pid},error=>{/* No readiness claim if delivery fails. Parent owns uncertainty/cleanup. */});
// No new timer: existing shutdown owns its unchanged10000ms bound. The parent
// must separately own startup/EOF/cleanup bounds and reject missing summaries.
