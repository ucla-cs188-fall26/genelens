import React from 'react';
import {RecoveryOverviewContext} from './recovery-overview-context.js';
import {useRecoveryCenterSnapshot} from './use-recovery-center-snapshot.js';
// A context update reaches only recovery consumers. The passed scene/editor
// children keep their original owners and are not rebuilt by a journal tick.
export default function RecoveryOverviewProvider({children,...source}){
 const overview=useRecoveryCenterSnapshot(source);
 return <RecoveryOverviewContext.Provider value={overview}>{children}</RecoveryOverviewContext.Provider>;
}
