import {useOptimizerInputScope} from './use-optimizer-input-scope.js';
export function useGuideInputScope(options){
 const supported=['crispr','minimal-guides','multiplex-crispr','population-crispr'].includes(options.kind);
 return useOptimizerInputScope({...options,kind:supported?options.kind:null,enabled:supported&&options.enabled});
}
