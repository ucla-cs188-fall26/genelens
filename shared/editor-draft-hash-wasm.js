// A local lazy module lets the bundler remove unrelated hash implementations.
import {createSHA256} from 'hash-wasm';
export const createDraftHasher=()=>createSHA256();
