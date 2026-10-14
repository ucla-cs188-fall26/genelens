const number=(value,fallback=0)=>{const result=value??fallback;if(!Number.isFinite(result))throw new Error('Expected a finite number.');return result;};
// Same scientific eligibility for the solver and population preparation. This
// only selects candidates; it never substitutes compatibility or coverage data.
export function eligibleCoverGuide(g,input,kind){
 const gc=number(g.gc,0.5),off=number(g.offTarget,0);
 return gc>=number(input.gcMin,0.4)&&gc<=number(input.gcMax,0.6)&&off<=number(input.maxOffTarget,0.3)&&g.unique!==false&&g.localUnique!==false&&(g.localMatches===undefined||number(g.localMatches)===1)&&(input.requireGenomeWideUnique!==true||g.genomeWideUnique===true)&&(kind!=='population-crispr'||number(g.efficiency,0)>=number(input.minEfficiency,0.5))&&!(g.motifs||[]).some(m=>(input.avoidMotifs||[]).includes(m))&&(g.pam==null||g.pam===''||typeof g.pam==='string'&&/^[ACGT]GG$/i.test(g.pam));
}
