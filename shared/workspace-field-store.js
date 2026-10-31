const persisted=new Set(['kind','input','config','modelId','sequence','partners','accession','name','type','seed','protein','email','sequenceLinked','accessionLinked','functionText','temperature','pretrainedMode','pretrainedPrompt','pretrainedMessages','ancestrySample','ancestryPanel']);
const emptyStatus=Object.freeze({state:'ready',message:'Tool drafts are retained on this device; scientific runs use the durable server ledger.'});
import {jsonStructureCounts} from './json-structure-counts.js';
const weight=(value,observe)=>{let text,bytes;try{text=JSON.stringify(value)??'';bytes=new TextEncoder().encode(text);}catch{observe?.(null);return 262145;}if(observe)try{observe(text?Object.freeze({counts:jsonStructureCounts(text,bytes.length),digest:bytesToHex(sha256(bytes))}):null);}catch{observe(null);}return bytes.length;};
const privateRunField=entry=>typeof entry.panel==='string'&&['result','runManifest','resultInput'].includes(entry.field)&&(entry.panel.startsWith('optimization:tool:')||entry.panel.startsWith('research:tool:'))&&!entry.panel.includes(':replay:');
const entryWeight=entry=>weight(entry.value,privateRunField(entry)?measurement=>{entry.privateRunMeasurement=measurement;}:undefined);
import {readToolDraftIntent,updateToolDraftWrapper} from './tool-draft-wrapper.js';
import {sha256} from '@noble/hashes/sha2.js';
import {bytesToHex} from '@noble/hashes/utils.js';
const wrapperDigest=text=>text===null?null:bytesToHex(sha256(new TextEncoder().encode(text)));
/** Bounds dormant recoverable entries; active subscribers and unsaved drafts are
 * protected exceptions. A late setter resolves the current entry by owner key. */
export function createWorkspaceFieldStore({storage=()=>globalThis.localStorage,maxEntries=512,maxBytes=8_000_000,now=()=>Date.now(),requireActor=false,acquireRecordedCandidate=()=>null}={}){
  const fields=new Map(),statuses=new Map(),statusListeners=new Map();let pressure=false,serial=0;
  let actor=null,epoch=0;
  const actorListeners=new Set(),inputObservers=new Map();
  const recordedSelectionListeners=new Set();let recordedSelection=null,recordedSelectionLease=null,recordedSelectionClear=null,recordedSelectionRevision=Object.freeze({});
  const recordedPanelLeases=new Map();
  function releaseRecordedPanel(entry){const lease=recordedPanelLeases.get(entry);recordedPanelLeases.delete(entry);lease?.release();}
  function publishInput(entry){const group=inputObservers.get(entry.workspaceId);if(!group||!entry.persist&&entry.draftIntent!=='user-edit')return;group.token=Object.freeze({});if(group.pending)return;group.pending=true;queueMicrotask(()=>{group.pending=false;if(inputObservers.get(entry.workspaceId)===group)for(const listener of [...group.listeners])if(group.listeners.has(listener))listener();});}
  const legacyCaptures=new WeakMap();
  const receiptStates=new WeakMap(),receipts=new WeakMap();
  function rotateReceipt(entry){const state=receiptStates.get(entry)||{};state.token=Object.freeze({});receiptStates.set(entry,state);receipts.set(state.token,{entry,state,actor,epoch});}
  const keyFor=(workspaceId,panel,field)=>JSON.stringify(requireActor?[actor,workspaceId||'unscoped',panel,field]:[workspaceId||'unscoped',panel,field]);
  const current=entry=>!requireActor||(entry.actor===actor&&entry.epoch===epoch);
  function status(id){return statuses.get(id)||emptyStatus;}
  function refreshStatus(id){
    const entries=[...fields.values()].filter(entry=>entry.workspaceId===id&&current(entry)),error=entries.find(entry=>entry.storageError);
    // A queued notification may outlive eviction of its originating workspace.
    if(!entries.length&&!statusListeners.get(id)?.size){statuses.delete(id);return;}
    const state=error?'memory-only':entries.some(entry=>entry.legacyQuarantined)?'legacy-quarantined':pressure?'memory-pressure':entries.some(entry=>entry.saved)?'saved':'ready';
    let message=error?'Tool draft is in memory only: '+error.storageError:state==='saved'?'Tool draft saved locally on this device (not shared with collaborators).':emptyStatus.message;
    const detectedUserInputs=entries.filter(entry=>entry.field==='input'&&entry.draftIntent==='user-edit').length;
    if(detectedUserInputs)message+=` Detected ${detectedUserInputs} user-edited tool input${detectedUserInputs===1?'':'s'} retained in this session's field inventory; this is not a complete inventory of all stored tools.`;
    if(state==='legacy-quarantined')message='Unowned legacy tool drafts remain preserved on this device. They have not been assigned to this account; deliberate recovery is required.';
    if(pressure)message+=' Recovery cache exceeds its target because active work or unsaved drafts are protected. Export unsaved drafts before closing; this is not an absolute memory guarantee.';
    const previous=status(id);if(previous.state===state&&previous.message===message)return;
    // React subscriptions may detach and reattach synchronously during delivery.
    // Iterating the live Set would revisit reattached listeners indefinitely.
    statuses.set(id,{state,message});[...(statusListeners.get(id)||[])].forEach(fn=>fn());
  }
  function active(entry){return (entry.field==='busy'||entry.field==='pretrainedBusy')&&entry.value===true||['cancellingJob','cancellingModel'].includes(entry.field)&&!!entry.value||entry.panel==='submissions'&&entry.value!=null;}
  function sweep(exempt=null){
    const groups=new Set([...fields.values()].filter(active).map(entry=>entry.group));
    let bytes=[...fields.values()].reduce((sum,entry)=>sum+entry.bytes,0);
    const candidates=[...fields.values()].filter(entry=>entry!==exempt&&!entry.listeners.size&&!entry.storageError&&!groups.has(entry.group)).sort((a,b)=>a.touched-b.touched);
    for(const entry of candidates){if(fields.size<=maxEntries&&bytes<=maxBytes)break;fields.delete(entry.key);bytes-=entry.bytes;if(recordedPanelLeases.has(entry)){entry.value=null;entry.bytes=weight(null);releaseRecordedPanel(entry);}}
    const nextPressure=fields.size>maxEntries||bytes>maxBytes,retained=new Set([...fields.values()].map(entry=>entry.workspaceId));
    for(const id of statuses.keys())if(!retained.has(id)&&!statusListeners.get(id)?.size)statuses.delete(id);
    if(nextPressure!==pressure){pressure=nextPressure;for(const id of new Set([...retained,...statusListeners.keys()]))queueMicrotask(()=>refreshStatus(id));}
  }
  function acquire(workspaceId,panel,field,initial,acceptSavedValue){
    const key=keyFor(workspaceId,panel,field);let entry=fields.get(key);
    if(entry){
      if(!current(entry)){entry={...entry,epoch,listeners:new Set()};rotateReceipt(entry);fields.set(key,entry);refreshStatus(workspaceId);}
      entry.touched=++serial;return entry;
    }
    entry={key,workspaceId,panel,field,actor,epoch,group:JSON.stringify([actor,workspaceId,panel]),value:typeof initial==='function'?initial():initial,listeners:new Set(),storageKey:`biolens:tool-draft:v${requireActor?2:1}:`+key,persist:(!requireActor||actor!==null)&&!panel.includes(':replay')&&(panel==='submissions'||persisted.has(field)||field.startsWith('ownership:')),touched:++serial,saved:false,storageError:null,legacyQuarantined:false};
    if(entry.persist)try{
      if(requireActor)entry.legacyQuarantined=storage().getItem('biolens:tool-draft:v1:'+JSON.stringify([workspaceId||'unscoped',panel,field]))!==null;
      const text=storage().getItem(entry.storageKey);entry.wrapperDigest=wrapperDigest(text);
      if(text){const saved=JSON.parse(text);if(saved.version===(requireActor?2:1)&&Object.hasOwn(saved,'value')&&(typeof saved.value===typeof entry.value||typeof acceptSavedValue==='function'&&acceptSavedValue(saved.value)===true)){entry.draftIntent=readToolDraftIntent(saved);entry.value=saved.value;entry.saved=true;}else entry.draftIntent='unknown';}
    }catch(error){entry.storageError=error.message;}
    rotateReceipt(entry);entry.bytes=entryWeight(entry);fields.set(key,entry);sweep(entry);
    if(entry.legacyQuarantined)refreshStatus(workspaceId);
    else if(entry.storageError||pressure)queueMicrotask(()=>refreshStatus(workspaceId));
    return entry;
  }
  function canonical(entry){return fields.get(entry.key)||acquire(entry.workspaceId,entry.panel,entry.field,entry.value);}
  // React may detach/rebind subscriptions within one passive commit. Keep the
  // original field until that synchronous handoff finishes, then apply the same
  // dormant-cache limits once; snapshots themselves never resurrect entries.
  let sweepQueued=false;
  function queueSweep(){if(sweepQueued)return;sweepQueued=true;queueMicrotask(()=>{sweepQueued=false;sweep();});}
  function persist(entry){
    if(!entry.persist)return;
    try{const currentText=storage().getItem(entry.storageKey);if(wrapperDigest(currentText)!==(entry.wrapperDigest??null))throw Error('Original local field changed outside its current writer; retained bytes remain unchanged.');const text=updateToolDraftWrapper(currentText,{version:requireActor?2:1,value:entry.value,updatedAt:now(),intent:entry.draftIntent});if(text.length>262144)throw new Error('This draft exceeds the 256 KB local field limit. Export it before closing the browser.');storage().setItem(entry.storageKey,text);entry.wrapperDigest=wrapperDigest(text);entry.storageError=null;entry.saved=true;}
    catch(error){entry.storageError=error.message;}
    refreshStatus(entry.workspaceId);
  }
  function captureLegacyDrafts(workspaceId){
    const entryLimit=Math.min(512,maxEntries),byteLimit=Math.min(8_000_000,maxBytes),fieldByteLimit=262144;
    const entries=[],originals=[];let detectedCount=0,retainedBytes=0,partial=false;
    if(!requireActor||actor===null)return Object.freeze({status:'unavailable',entries:Object.freeze([]),detectedCount:0,scope:'detected-fields-only'});
    for(const entry of fields.values()){
      if(!current(entry)||entry.workspaceId!==workspaceId||!entry.legacyQuarantined)continue;
      detectedCount++;
      if(entries.length>=entryLimit){partial=true;continue;}
      const key='biolens:tool-draft:v1:'+JSON.stringify([workspaceId||'unscoped',entry.panel,entry.field]);
      let raw=null,codeUnits=null,utf8Bytes=null,reason=null;
      try{
        raw=storage().getItem(key);
        if(typeof raw!=='string')reason='Original is no longer available. Review again.';
        else{
          codeUnits=raw.length;
          // UTF-8 uses at least one byte per JS code unit, except a surrogate
          // pair which still uses four bytes for two units. Reject huge strings
          // before allocating an encoded copy; never truncate an original.
          if(raw.length>fieldByteLimit)reason='Original exceeds the bounded export size; it remains stored unchanged.';
          else{
            utf8Bytes=new TextEncoder().encode(raw).length;
            if(utf8Bytes>fieldByteLimit)reason='Original exceeds the bounded export size; it remains stored unchanged.';
            else if(retainedBytes+utf8Bytes>byteLimit)reason='This review reached its retained-byte limit; original remains stored unchanged.';
          }
        }
      }catch{reason='Original storage is inaccessible; no original was changed.';}
      if(reason)partial=true;else retainedBytes+=utf8Bytes;
      entries.push(Object.freeze({panel:entry.panel,field:entry.field,codeUnits,utf8Bytes,exportable:reason===null,reason}));
      originals.push(reason?null:{key,raw});
    }
    const capture=Object.freeze({status:partial?'partial':'ready',entries:Object.freeze(entries),detectedCount,scope:'detected-fields-only',limits:Object.freeze({entries:entryLimit,retainedUtf8Bytes:byteLimit,fieldUtf8Bytes:fieldByteLimit})});
    legacyCaptures.set(capture,{actor,epoch,workspaceId,originals});
    return capture;
  }
  function exportLegacyDraft(capture,index){
    const owner=legacyCaptures.get(capture);
    if(!owner||actor===null||owner.actor!==actor||owner.epoch!==epoch)return {status:'stale'};
    if(!Number.isSafeInteger(index)||index<0||index>=owner.originals.length)return {status:'unavailable'};
    const original=owner.originals[index];if(!original)return {status:'unavailable'};
    try{if(storage().getItem(original.key)!==original.raw)return {status:'stale'};}
    catch{return {status:'unavailable'};}
    return {status:'ready',unowned:true,storageVersion:1,workspaceId:owner.workspaceId,panel:capture.entries[index].panel,field:capture.entries[index].field,originalText:original.raw};
  }
  function writeWithReceipt(entry,next,origin=null){
    if(!current(entry)||requireActor&&actor===null)return null;
    entry=canonical(entry);rotateReceipt(entry);
    const token=receiptStates.get(entry).token;
    const previous=entry.value;entry.value=typeof next==='function'?next(entry.value):next;
    if(origin==='user-edit')entry.reloadUserDraft=true;
    if(origin==='user-edit')entry.draftIntent='user-edit';
    else if(origin==='derived')entry.draftIntent=entry.draftIntent==='user-edit'?'user-edit':entry.draftIntent==='automatic'||entry.draftIntent===undefined&&!entry.saved?'automatic':entry.draftIntent??'unclassified';
    else if(!Object.is(previous,entry.value)&&['user-edit','automatic'].includes(entry.draftIntent))entry.draftIntent='unclassified';
    entry.bytes=entryWeight(entry);entry.touched=++serial;
    if(previous!==entry.value)releaseRecordedPanel(entry);
    persist(entry);publishInput(entry);[...entry.listeners].forEach(fn=>fn());sweep(entry);
    return token;
  }
  function recordedSelectionCell(value,workspaceId,receipt){
    const selection=Object.freeze({actor,epoch,workspaceId,get value(){return value;},receipt});
    return {selection,clear(){value=null;}};
  }
  // Presentation publication only. Typed source/session admission belongs to the
  // caller, which must keep its construction grant through this preparation.
  // No callback runs between the canonical panel and App selection assignments.
  function prepareRecordedInspection(entry,candidate,expectedReceipt){
    let lease=acquireRecordedCandidate(candidate),value=lease?.value;
    if(!lease)return null;
    let selectionRevision=recordedSelectionRevision;
    const valid=()=>recordedSelectionRevision===selectionRevision&&!!entry&&!entry.persist&&entry.field==='recordInspection'&&typeof entry.panel==='string'&&(lease.field==='analyses'?/^optimization(:replay:.*)?$/:lease.field==='researchRuns'?/^research(:replay:.*)?$/:/$a/).test(entry.panel)&&current(entry)&&actor===lease.actorId&&entry.workspaceId===lease.workspaceId&&(!requireActor||actor!==null)&&fields.get(entry.key)===entry&&receiptStates.get(entry)?.token===expectedReceipt&&lease.isCurrent();
    let pending=true;
    const clear=()=>{pending=false;entry=null;value=null;expectedReceipt=null;selectionRevision=null;const old=lease;lease=null;old?.release();};
    if(!valid()){clear();return null;}
    const bytes=weight(value);if(!valid()){clear();return null;}
    return Object.freeze({cancel:clear,commit(){
      if(!pending||!valid()||!lease.commit()||!valid()){clear();return null;}
      const panelLease=lease.capturePanel();if(!panelLease||!valid()){panelLease?.release();clear();return null;}
      const target=entry,previousPanelLease=recordedPanelLeases.get(target);rotateReceipt(target);const receipt=receiptStates.get(target).token;
      target.value=value;target.bytes=bytes;target.touched=++serial;
      recordedPanelLeases.set(target,panelLease);
      // Match original App inspectRun: absent/foreign manifests change only the
      // panel. Their exact recorded artifacts remain inspectable and exportable.
      const appChanged=lease.preserveAppSelection!==true&&value.manifest?.workspaceId===lease.workspaceId;
      const cell=appChanged?recordedSelectionCell(value,target.workspaceId,receipt):null,selection=cell?.selection??null;
      const previousLease=appChanged?recordedSelectionLease:null,previousClear=appChanged?recordedSelectionClear:null;
      if(appChanged){recordedSelectionLease=lease;lease=null;recordedSelection=selection;recordedSelectionClear=cell.clear;}
      previousClear?.();
      recordedSelectionRevision=Object.freeze({});clear();
      // Reentrant subscribers can supersede this commit. Every subscriber reads
      // the same canonical state; a returned receipt is not a currency promise.
      let notificationError=null;
      try{previousPanelLease?.release();}catch(error){notificationError=error;}
      try{previousLease?.release();}catch(error){notificationError=error;}
      for(const listener of [...target.listeners,...(appChanged?recordedSelectionListeners:[])])try{listener();}catch(error){notificationError??=error;}
      sweep(target);
      return Object.freeze({selection,receipt,appChanged,notificationError});
    }});
  }
  // Current private computation completion replaces only the App selection.
  // Its editable field entries and any independent recorded panel are untouched.
  // The same opaque admitted candidate supplies authority; no DTO path exists.
  function prepareRecordedAppInspection(candidate,expectedReceipt=recordedSelection?.receipt??null){
    let lease=acquireRecordedCandidate(candidate),value=lease?.value;
    if(!lease)return null;
    let revision=recordedSelectionRevision,pending=true;
    const valid=()=>pending&&revision===recordedSelectionRevision&&(recordedSelection?.receipt??null)===expectedReceipt&&actor===lease.actorId&&(!requireActor||actor!==null)&&['analyses','researchRuns'].includes(lease.field)&&value?.manifest?.workspaceId===lease.workspaceId&&lease.preserveAppSelection!==true&&lease.isCurrent();
    const clear=()=>{pending=false;value=null;revision=null;expectedReceipt=null;const previous=lease;lease=null;previous?.release();};
    if(!valid()){clear();return null;}
    return Object.freeze({cancel:clear,commit(){
      if(!valid()||!lease.commit()||!valid()){clear();return null;}
      const receipt=Object.freeze({}),cell=recordedSelectionCell(value,lease.workspaceId,receipt),selection=cell.selection,previous=recordedSelectionLease,previousClear=recordedSelectionClear;
      recordedSelection=selection;recordedSelectionClear=cell.clear;recordedSelectionLease=lease;lease=null;recordedSelectionRevision=Object.freeze({});clear();previousClear?.();
      let notificationError=null;try{previous?.release();}catch(error){notificationError=error;}
      for(const listener of [...recordedSelectionListeners])try{listener();}catch(error){notificationError??=error;}
      return Object.freeze({selection,receipt,appChanged:true,notificationError});
    }});
  }
  return {
    captureLegacyDrafts,exportLegacyDraft,
    activateActor(next){
      if(!requireActor)throw new Error('Actor lifecycle requires an actor-scoped field store.');
      if(next!==null&&(typeof next!=='string'||!next))throw new Error('A verified actor identity is required.');
      if(actor===next)return;
      actor=next;epoch++;
      recordedSelection=null;recordedSelectionClear?.();recordedSelectionClear=null;recordedSelectionRevision=Object.freeze({});const previousLease=recordedSelectionLease;recordedSelectionLease=null;
      for(const entry of recordedPanelLeases.keys()){entry.value=null;entry.bytes=weight(null);}
      for(const entry of [...recordedPanelLeases.keys()])releaseRecordedPanel(entry);
      previousLease?.release();
      for(const entry of fields.values())entry.listeners.clear();
      statuses.clear();statusListeners.clear();inputObservers.clear();
      for(const listener of [...actorListeners])listener();
      for(const listener of [...recordedSelectionListeners])listener();
    },
    actorVersion:()=>epoch,
    // Availability is separate from an epoch: null retires strict app authority.
    // Generic stores intentionally retain their pre-actor compatibility contract.
    actorAvailable:(expectedActor)=>!requireActor||(actor!==null&&(expectedActor===undefined||actor===expectedActor)),
    subscribeActor(listener){actorListeners.add(listener);return()=>actorListeners.delete(listener);},
    acquire,value:entry=>current(entry)?(fields.get(entry.key)||entry).value:undefined,
    // PRIVATE protected originals, never native source authority. Read existing
    // exact entries/receipts without constructing fields or parsing raw drafts.
    inspectPrivateRun(workspaceId,panel,kind){
      if(!requireActor||actor===null||!['optimization','research'].includes(panel)||typeof kind!=='string'||!kind)return null;
      const kindEntry=fields.get(keyFor(workspaceId,panel,'kind'));if(!kindEntry||!current(kindEntry)||kindEntry.value!==kind)return null;
      const capturedActor=actor,capturedEpoch=epoch,kindToken=receiptStates.get(kindEntry)?.token,scope=`${panel}:tool:${kind}`,captured=[];
      for(const name of ['runManifest','result','resultInput']){const entry=fields.get(keyFor(workspaceId,scope,name));if(!entry){if(name==='resultInput')continue;return null;}if(!current(entry)||!entry.privateRunMeasurement)return null;captured.push({entry,token:receiptStates.get(entry)?.token,value:entry.value,name,measurement:entry.privateRunMeasurement});}
      let released=false;const ownerCurrent=()=>actor===capturedActor&&epoch===capturedEpoch&&fields.get(kindEntry.key)===kindEntry&&current(kindEntry)&&kindEntry.value===kind&&receiptStates.get(kindEntry)?.token===kindToken;
      const dataCurrent=()=>!released&&ownerCurrent()&&captured.every(item=>fields.get(item.entry.key)===item.entry&&current(item.entry)&&item.entry.value===item.value&&item.entry.privateRunMeasurement===item.measurement&&receiptStates.get(item.entry)?.token===item.token);
      return Object.freeze({origin:'private-protected-fields',actorId:capturedActor,workspaceId,panel,kind,fields:Object.freeze(captured.map(item=>Object.freeze({name:item.name,value:item.value,counts:item.measurement.counts,digest:item.measurement.digest}))),isOwnerCurrent:ownerCurrent,isCurrent:dataCurrent,
        subscribeOwner(listener){if(typeof listener!=='function')throw TypeError('Private owner listener required.');kindEntry.listeners.add(listener);actorListeners.add(listener);return()=>{kindEntry.listeners.delete(listener);actorListeners.delete(listener);};},
        subscribeData(listener){if(typeof listener!=='function')throw TypeError('Private receipt listener required.');const entries=captured.map(item=>item.entry);for(const entry of entries)entry.listeners.add(listener);return()=>{for(const entry of entries)entry.listeners.delete(listener);};},
        releaseData(){released=true;captured.length=0;}});
    },
    receipt:entry=>current(entry)?receiptStates.get(fields.get(entry.key)||entry)?.token:null,
    receiptCurrent(token){const capture=token&&receipts.get(token);return !!capture&&capture.actor===actor&&capture.epoch===epoch&&(!requireActor||actor!==null)&&fields.get(capture.entry.key)===capture.entry&&capture.state.token===token;},
    // An unmount may follow actor retirement. Release only the exact original
    // nonpersistent entry/value; never canonicalize into a replacement owner.
    releaseTransient(entry,expected){
      if(!entry||entry.persist||fields.get(entry.key)!==entry||entry.value!==expected)return false;
      entry.value=null;entry.bytes=weight(null);rotateReceipt(entry);
      releaseRecordedPanel(entry);
      if(current(entry))for(const listener of [...entry.listeners])listener();
      sweep(entry);refreshStatus(entry.workspaceId);return true;
    },
    set(entry,next){writeWithReceipt(entry,next);},
    setWithReceipt:(entry,next)=>writeWithReceipt(entry,next),
    prepareRecordedInspection,prepareRecordedAppInspection,
    recordedSelection:()=>recordedSelection,
    subscribeRecordedSelection(listener){recordedSelectionListeners.add(listener);return()=>recordedSelectionListeners.delete(listener);},
    releaseRecordedSelection(expected){if(recordedSelection!==expected)return false;recordedSelection=null;recordedSelectionClear?.();recordedSelectionClear=null;recordedSelectionRevision=Object.freeze({});const lease=recordedSelectionLease;recordedSelectionLease=null;lease?.release();for(const listener of [...recordedSelectionListeners])listener();return true;},
    setUserWithReceipt:(entry,next)=>writeWithReceipt(entry,next,'user-edit'),
    setDerivedWithReceipt:(entry,next)=>writeWithReceipt(entry,next,'derived'),
    draftIntent:entry=>current(entry)?canonical(entry).draftIntent??'unclassified':'unavailable',
    // Inspection does not construct a default, migrate data or claim an entry.
    inspectToolInput(workspaceId,panel){if(requireActor&&actor===null)return null;const entry=fields.get(keyFor(workspaceId,panel,'input'));return entry&&current(entry)?{receipt:receiptStates.get(entry)?.token,value:entry.value,intent:entry.draftIntent??'unclassified',saved:entry.saved,storageError:entry.storageError}:null;},
    // PRIVATE raw editable input only. Exact original fields/receipts are
    // captured without acquire(), defaults, parsing, persistence or migration.
    inspectEditableToolInput(workspaceId,panel,kind,expectedReceipt){
      if(!requireActor||actor===null||!['optimization','research'].includes(panel)||typeof kind!=='string'||!kind||!expectedReceipt)return null;
      let kindEntry=fields.get(keyFor(workspaceId,panel,'kind')),entry=fields.get(keyFor(workspaceId,`${panel}:tool:${kind}`,'input'));
      if(!kindEntry||!entry||!current(kindEntry)||!current(entry)||kindEntry.value!==kind||typeof entry.value!=='string'||receiptStates.get(entry)?.token!==expectedReceipt)return null;
      const capturedActor=actor,capturedEpoch=epoch;let kindReceipt=receiptStates.get(kindEntry)?.token,released=false,revoked=false;const subscriptions=new Set();
      const clear=()=>{for(const unsubscribe of [...subscriptions])unsubscribe();entry=null;kindEntry=null;expectedReceipt=null;kindReceipt=null;};
      const valid=()=>{if(released||revoked)return false;const ready=actor===capturedActor&&epoch===capturedEpoch&&fields.get(kindEntry.key)===kindEntry&&fields.get(entry.key)===entry&&current(kindEntry)&&current(entry)&&kindEntry.value===kind&&receiptStates.get(kindEntry)?.token===kindReceipt&&receiptStates.get(entry)?.token===expectedReceipt&&typeof entry.value==='string';if(!ready){revoked=true;clear();}return ready;};
      return Object.freeze({actorId:capturedActor,actorEpoch:capturedEpoch,workspaceId,panel,kind,get receipt(){return valid()?expectedReceipt:null;},get text(){return valid()?entry.value:null;},isCurrent:valid,
        subscribe(listener){if(typeof listener!=='function')throw TypeError('Original editable input observer required.');if(!valid())return()=>{};let input=entry,owner=kindEntry,live=true;input.listeners.add(listener);owner.listeners.add(listener);actorListeners.add(listener);const unsubscribe=()=>{if(!live)return;live=false;input.listeners.delete(listener);owner.listeners.delete(listener);actorListeners.delete(listener);input=null;owner=null;subscriptions.delete(unsubscribe);};subscriptions.add(unsubscribe);return unsubscribe;},
        release(){if(released)return;released=true;clear();}});
    },
    hasVolatileUserWork(workspaceId){
      for(const entry of fields.values()){if(!current(entry)||workspaceId!==undefined&&entry.workspaceId!==workspaceId)continue;
        if(entry.storageError||active(entry)||(entry.draftIntent==='user-edit'||entry.reloadUserDraft===true)&&!entry.saved)return true;
        if(entry.persist&&entry.saved)try{if(wrapperDigest(storage().getItem(entry.storageKey))!==(entry.wrapperDigest??null))return true;}catch{return true;}
      }return false;
    },
    inspectDeclaredField(workspaceId,panel,field){if(requireActor&&actor===null)return null;const entry=fields.get(keyFor(workspaceId,panel,field));return entry&&current(entry)?{receipt:receiptStates.get(entry)?.token,value:entry.value,intent:entry.draftIntent??'unclassified',saved:entry.saved,storageError:entry.storageError}:null;},
    subscribeToolInputs(workspaceId,listener){let group=inputObservers.get(workspaceId);if(!group){group={token:Object.freeze({}),listeners:new Set(),pending:false};inputObservers.set(workspaceId,group);}group.listeners.add(listener);return()=>{group.listeners.delete(listener);if(!group.listeners.size&&inputObservers.get(workspaceId)===group)inputObservers.delete(workspaceId);};},
    toolInputsSnapshot:workspaceId=>inputObservers.get(workspaceId)?.token??null,
    subscribe(entry,listener){if(!current(entry))return()=>{};entry=canonical(entry);entry.listeners.add(listener);return()=>{entry.listeners.delete(listener);queueSweep();};},
    status,
    subscribeStatus(id,listener){if(!statusListeners.has(id))statusListeners.set(id,new Set());const listeners=statusListeners.get(id);listeners.add(listener);return()=>{listeners.delete(listener);if(!listeners.size)statusListeners.delete(id);sweep();};},
    sweep,
    diagnostics:()=>({entries:fields.size,bytes:[...fields.values()].reduce((sum,entry)=>sum+entry.bytes,0),statuses:statuses.size,statusListenerGroups:statusListeners.size,statusListeners:[...statusListeners.values()].reduce((sum,listeners)=>sum+listeners.size,0),listeners:[...fields.values()].reduce((sum,entry)=>sum+entry.listeners.size,0),maxEntries,maxBytes,pressure}),
  };
}
