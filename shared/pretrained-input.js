export function validatePretrained(config) {
  if (!config || !['base','chat'].includes(config.mode)) throw new Error('Choose base completion or pretrained chat.');
  const model=config.mode==='chat'?'HuggingFaceTB/SmolLM2-135M-Instruct':'HuggingFaceTB/SmolLM2-135M';
  if(config.model!==undefined&&config.model!==model)throw new Error('Only the selected allowlisted pretrained model is supported.');
  if(typeof config.prompt!=='string'||!config.prompt.trim()||config.prompt.length>12000)throw new Error('Enter a pretrained prompt of 1–12,000 characters.');
  if(config.messages!==undefined&&(config.mode!=='chat'||!Array.isArray(config.messages)||config.messages.length>16||config.messages.some(message=>!message||!['system','user','assistant'].includes(message.role)||typeof message.content!=='string'||!message.content.trim()||message.content.length>12000)||config.messages.reduce((sum,message)=>sum+message.content.length,0)+config.prompt.length>12000))throw new Error('Chat history supports up to 16 messages and 12,000 total characters.');
  if(config.maxTokens!==undefined&&(!Number.isInteger(config.maxTokens)||config.maxTokens<1||config.maxTokens>256))throw new Error('Pretrained generation length is 1–256 tokens.');
  if(config.temperature!==undefined&&(!Number.isFinite(config.temperature)||config.temperature<0||config.temperature>2))throw new Error('Temperature is 0–2.');
  return {model,mode:config.mode,prompt:config.prompt,...(config.mode==='chat'?{messages:(config.messages||[]).map(({role,content})=>({role,content}))}:{}),maxTokens:config.maxTokens??128,temperature:config.temperature??0};
}
/** Only immutable analysis events in the supplied (possibly replayed) state. */
export function pretrainedHistory(state){return (state?.analyses||[]).filter(record=>record.kind==='pretrained'&&record.manifest?.status==='completed'&&record.manifest.inputs&&record.result);}
