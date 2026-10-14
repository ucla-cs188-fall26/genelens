// Declared simulated coordinate records, not a biological or native-device claim.
import {initialState,applyAction} from '../../shared/model.js';
import {retrieveStructureEvidence} from '../../server/structure-evidence.js';
import {createProjectArchive,verifyProjectArchive} from '../../shared/project-archive.js';
import {validateProjectBundle} from '../../shared/import-format.js';
const residues=3000,accession='Q8N158',sequence='M'.repeat(residues);
let cif='data_declared_simulation\nloop_\n_pdbx_poly_seq_scheme.asym_id\n_pdbx_poly_seq_scheme.seq_id\n_pdbx_poly_seq_scheme.mon_id\n';
for(let i=1;i<=residues;i++)cif+=`A ${i} MET\n`;
cif+='loop_\n'+['id','label_atom_id','type_symbol','label_alt_id','label_comp_id','label_asym_id','label_entity_id','label_seq_id','auth_asym_id','auth_seq_id','pdbx_PDB_ins_code','Cartn_x','Cartn_y','Cartn_z','occupancy','pdbx_PDB_model_num'].map(key=>'_atom_site.'+key).join('\n')+'\n';
let atom=1;for(let i=1;i<=residues;i++)for(const name of ['N','CA','C','O'])cif+=`${atom++} ${name} ${name==='N'?'N':name==='O'?'O':'C'} . MET A 1 ${i} A ${i} . ${i} 0 0 1 1\n`;
const state=applyAction(initialState(),{id:'load',type:'load',payload:{genome:'custom',chrom:'declared-simulation',start:0,sequence:'ATG'.repeat(residues),source:'SIMULATED coordinate-size fixture',tracks:[]}}),work={id:'archive-bound-reproduction',initial:state,state,events:[],revision:0};
const records=[1,2].map(fragment=>({entryId:`AF-${accession}-F${fragment}`,uniprotAccession:accession,uniprotSequence:sequence,uniprotStart:1,uniprotEnd:residues,cifUrl:`https://alphafold.ebi.ac.uk/files/AF-${accession}-F${fragment}-model_v6.cif`}));
const fetcher=async url=>url.includes('/api/')?Response.json(records):new Response(cif);
for(const record of records)await retrieveStructureEvidence(work,{accession,entryId:record.entryId},async()=>{},fetcher);
const bundle=await createProjectArchive(work);await verifyProjectArchive(bundle);
let rejection=null;try{validateProjectBundle(bundle);}catch(error){rejection=error.message;}
let nodes=0;const count=value=>{nodes++;if(value&&typeof value==='object')for(const child of Object.values(value))count(child);};count(bundle);
console.log(JSON.stringify({scope:'Declared simulated protein-coordinate fixture; actual parsers, persistence bounds, archive checksums and project validation used. No network or real-person data.',residues,atomsPerMap:residues*4,maps:work.structureEvidence.length,mapBytes:work.structureEvidence.map(item=>Buffer.byteLength(JSON.stringify(item.coordinateMap))),supplementalBytes:Buffer.byteLength(JSON.stringify(work.structureEvidence)),workspaceBytes:Buffer.byteLength(JSON.stringify(work)),archiveBytes:Buffer.byteLength(JSON.stringify(bundle)),archiveNodes:nodes,importRejection:rejection},null,2));
if(!rejection)throw Error('Expected current archive import bound counterexample did not reproduce.');
