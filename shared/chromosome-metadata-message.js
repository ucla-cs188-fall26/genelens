export function chromosomeMetadataMessage(assembly,status,knownSizes=false){
 if(status.status==='ready')return `Chromosome metadata for ${assembly} is available.`;
 const text=status.status==='pending'?(knownSizes?`Refreshing chromosome metadata for ${assembly}; last verified sizes remain available.`:`Loading chromosome metadata for ${assembly}.`):(knownSizes?`Chromosome metadata refresh unavailable for ${assembly}; last verified sizes remain available.`:`Chromosome metadata unavailable for ${assembly}.`);
 return text+(!knownSizes?' Reference chromosome controls are unavailable.':'')+(status.error?' '+status.error:'');
}
