/** Execution completion is separate from a feasible/optimal solver outcome.
 * Only summarize reported fields; absent or sampled rows prove no global success. */
export function researchSolverWarning(result){
  const metrics=result?.metrics||{},rows=Array.isArray(result?.monthly)?result.monthly:[];
  const reported=Number.isSafeInteger(metrics.solver_failures)&&metrics.solver_failures>=0?metrics.solver_failures:null;
  const failed=rows.filter(row=>row?.feasible===false).length;
  const limited=rows.filter(row=>row?.feasible===true&&/^(maxTimeLimit|maxIterations|time_limit|iteration_limit)$/i.test(row.solver_status||'')).length;
  if(reported>0||failed>0)return {title:'Simulation completed with solver failures',
    message:`${reported>0?`${reported} reported month(s)`:`${failed} displayed month(s)`} had no verified feasible solver solution. Their zero allocations or benefit are not evidence that the optimum is zero. Inspect monthly solver status and gaps.`};
  if(limited)return {title:'Simulation completed with limited solver solutions',
    message:`${limited} displayed month(s) used a feasible solution after a solver limit. These solutions are not proven optimal; inspect monthly status and gaps. Displayed rows may be sampled.`};
  return null;
}
