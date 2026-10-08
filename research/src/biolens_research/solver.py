from time import perf_counter
import numpy as np
import pyomo.environ as pyo

def solve(model, time_limit=30, gap=0.0, warmstart=False):
    """Return an incumbent only after checking every bound and constraint."""
    solver = pyo.SolverFactory("appsi_highs")
    solver.options["time_limit"] = time_limit
    solver.options["mip_rel_gap"] = gap
    solver.config.load_solution = False
    start = perf_counter()
    result = solver.solve(model, load_solutions=False, warmstart=warmstart)
    runtime = perf_counter()-start
    status = str(result.solver.termination_condition)
    feasible = False
    if result.solution:
        model.solutions.load_from(result)
        feasible = True
        for variable in model.component_data_objects(pyo.Var):
            value = pyo.value(variable, exception=False)
            if value is None or not np.isfinite(value) or (variable.lb is not None and value<variable.lb-1e-6) or (variable.ub is not None and value>variable.ub+1e-6) or (variable.is_integer() and abs(value-round(value))>1e-5):
                feasible=False
        for constraint in model.component_data_objects(pyo.Constraint, active=True):
            body=pyo.value(constraint.body, exception=False)
            if body is None or (constraint.lower is not None and body<pyo.value(constraint.lower)-1e-5) or (constraint.upper is not None and body>pyo.value(constraint.upper)+1e-5):
                feasible=False
    lower=float(result.problem.lower_bound) if result.problem.lower_bound is not None else None
    upper=float(result.problem.upper_bound) if result.problem.upper_bound is not None else None
    reported_gap=abs(upper-lower)/max(1,abs(upper)) if lower is not None and upper is not None and np.isfinite(lower) and np.isfinite(upper) else None
    return {"status":status,"feasible":feasible,"optimal":status=="optimal" and feasible,"runtime":runtime,"gap":reported_gap,"objective":float(pyo.value(model.objective)) if feasible else None,"solver":"Pyomo / HiGHS"}
