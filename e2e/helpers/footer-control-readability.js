import {measureRecoveryFooterButton} from './recovery-footer-readability.js';
// Same bounded, read-only glyph/viewport/native-center measurement for a named footer control.
export async function measureFooterControl(button){const value=await measureRecoveryFooterButton(button);return {...value,scope:'Original named classic footer control; viewport clipping and native center hit only. No control invocation, sync/recovery action or all-overlay/AT certificate.'};}
