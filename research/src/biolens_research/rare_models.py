'''Rare-disease optimization models and stateless allocation policies.'''
import numpy as np
import pyomo.environ as pyo
from .solver import solve
from .rare_evidence import cumulative_forecast

def static_milp(cases, probabilities, capacity, *, fairness_min_share=0, max_disparity=None, robust_radius=0, urgency=None,time_limit=15,warmstart=True):
    """Radius is in the supplied conditional opportunity domain, not raw evidence."""
    n=len(cases);m=pyo.ConcreteModel();m.I=pyo.RangeSet(0,n-1) if n else pyo.Set(initialize=[])
    m.x=pyo.Var(m.I,domain=pyo.Binary)
    weights=np.maximum(0,np.asarray(probabilities)-robust_radius)*cases.clinical_value.to_numpy()
    m.objective=pyo.Objective(expr=pyo.quicksum(float(weights[i])*m.x[i] for i in m.I),sense=pyo.maximize)
    m.capacity=pyo.Constraint(expr=pyo.quicksum(float(cases.review_hours.iloc[i])*m.x[i] for i in m.I)<=capacity) if n else pyo.Constraint(expr=pyo.Constraint.Feasible)
    m.rules=pyo.ConstraintList();groups=sorted(cases.group.unique())
    total=pyo.quicksum(m.x[i] for i in m.I)
    for group in groups:
        indices=np.flatnonzero(cases.group.to_numpy()==group)
        if fairness_min_share>0:m.rules.add(pyo.quicksum(m.x[int(i)] for i in indices)>=fairness_min_share*total)
    if max_disparity is not None:
        for a in groups:
            for b in groups:
                ia=np.flatnonzero(cases.group.to_numpy()==a);ib=np.flatnonzero(cases.group.to_numpy()==b)
                if a!=b:m.rules.add(pyo.quicksum(m.x[int(i)] for i in ia)/len(ia)-pyo.quicksum(m.x[int(i)] for i in ib)/len(ib)<=max_disparity)
    for i in urgency or []:m.rules.add(m.x[int(i)]==1)
    seed=[]
    if not fairness_min_share and max_disparity is None and not urgency:
        seed=ranked_policy(cases,np.maximum(0,np.asarray(probabilities)-robust_radius),capacity,'greedy',np.random.default_rng(0),np.zeros(n))
    for i in m.I:m.x[i].value=int(i in seed)
    result=solve(m,time_limit,warmstart=warmstart and not urgency);result["selected"]=[i for i in m.I if result["feasible"] and pyo.value(m.x[i])>.5]
    return result

def multiperiod_milp(cases, probabilities, capacity, cooldown=3,max_reviews=3,*,fairness_min_share=0,max_disparity=None,robust_radius=0,time_limit=15,current_month=0,enforce_urgency=False,warmstart=True):
    """Forecasts/radius describe remaining cumulative opportunity after past reviews.

    They are conditioned at entry; no claim transforms a raw evidence interval
    into the same-radius conditional interval after hypothetical future reviews.
    """
    n,h=probabilities.shape;m=pyo.ConcreteModel();m.I=pyo.RangeSet(0,n-1);m.T=pyo.RangeSet(0,h-1);m.x=pyo.Var(m.I,m.T,domain=pyo.Binary);m.rules=pyo.ConstraintList()
    p=np.maximum(0,cumulative_forecast(probabilities)-robust_radius)
    m.u=pyo.Var(m.I,range(h+1),bounds=(0,1));m.z=pyo.Var(m.I,m.T,bounds=(0,1))
    for i in m.I:
        m.rules.add(m.u[i,0]==1)
        for t in m.T:
            m.rules.add(m.z[i,t]<=m.u[i,t]);m.rules.add(m.z[i,t]<=m.x[i,t]);m.rules.add(m.z[i,t]>=m.u[i,t]+m.x[i,t]-1)
            # A review at t exhausts cumulative evidence p[t]. Repeating the
            # same evidence does not supply another independent success chance.
            m.rules.add(m.u[i,t+1]==m.u[i,t]+float(1-p[i,t])*m.x[i,t]-m.z[i,t])
    m.objective=pyo.Objective(expr=pyo.quicksum(float(cases.clinical_value.iloc[i])*(m.u[i,t]-m.u[i,t+1]) for i in m.I for t in m.T),sense=pyo.maximize)
    for t in m.T:
        m.rules.add(pyo.quicksum(float(cases.review_hours.iloc[i])*m.x[i,t] for i in m.I)<=capacity)
        total=pyo.quicksum(m.x[i,t] for i in m.I)
        for group in sorted(cases.group.unique()):
            ids=np.flatnonzero(cases.group.to_numpy()==group)
            if fairness_min_share:m.rules.add(pyo.quicksum(m.x[int(i),t] for i in ids)>=fairness_min_share*total)
        if max_disparity is not None:
            groups=sorted(cases.group.unique())
            for a in groups:
                for b in groups:
                    ia=np.flatnonzero(cases.group.to_numpy()==a);ib=np.flatnonzero(cases.group.to_numpy()==b)
                    if a!=b:m.rules.add(pyo.quicksum(m.x[int(i),t] for i in ia)/len(ia)-pyo.quicksum(m.x[int(i),t] for i in ib)/len(ib)<=max_disparity)
    for i in m.I:
        remaining=int(cases.max_remaining.iloc[i]) if "max_remaining" in cases else max_reviews
        m.rules.add(pyo.quicksum(m.x[i,t] for t in m.T)<=remaining)
        available=int(cases.available_in.iloc[i]) if "available_in" in cases else 0
        for t in m.T:
            if t<available:m.rules.add(m.x[i,t]==0)
            m.rules.add(pyo.quicksum(m.x[i,k] for k in range(t,min(h,t+cooldown)))<=1)
        deadline=int(cases.urgency_month.iloc[i])-current_month if "urgency_month" in cases else -1
        if enforce_urgency and 'urgency_month' in cases and int(cases.urgency_month.iloc[i])>=0 and deadline<h:
            m.rules.add(pyo.quicksum(m.x[i,t] for t in range(max(0,deadline)+1))>=1)
    # Supply a fully feasible incumbent to make tight time limits useful.
    # Unconstrained models use a sequential greedy schedule; fairness uses zero.
    selected=np.zeros((n,h),dtype=int);count=np.zeros(n,dtype=int);last=np.full(n,-cooldown)
    available=cases.available_in.to_numpy() if 'available_in' in cases else np.zeros(n)
    remaining=cases.max_remaining.to_numpy() if 'max_remaining' in cases else np.full(n,max_reviews)
    if not fairness_min_share and max_disparity is None and not enforce_urgency:
        for t in range(h):
            eligible=np.flatnonzero((t>=available)&(t-last>=cooldown)&(count<remaining))
            subset=cases.iloc[eligible].reset_index(drop=True)
            picks=ranked_policy(subset,p[eligible,t],capacity,'greedy',np.random.default_rng(0),np.zeros(len(eligible)))
            chosen=eligible[picks];selected[chosen,t]=1;count[chosen]+=1;last[chosen]=t
    for i in m.I:
        survival=1.;m.u[i,0].value=survival
        for t in m.T:
            m.x[i,t].value=int(selected[i,t]);m.z[i,t].value=survival*selected[i,t]
            if selected[i,t]:survival=1-p[i,t]
            m.u[i,t+1].value=float(survival)
    result=solve(m,time_limit,warmstart=warmstart and not enforce_urgency);result['schedule']=[(i,t) for i in m.I for t in m.T if result['feasible'] and pyo.value(m.x[i,t])>.5];result['selected']=[i for i,t in result['schedule'] if t==0];return result

def ranked_policy(cases,p,capacity,method,rng,wait,future=None):
    value=cases.clinical_value.to_numpy();cost=cases.review_hours.to_numpy()
    if method=='random':score=rng.random(len(cases))
    elif method=='oldest':score=np.asarray(wait)
    elif method=='probability':score=p
    elif method=='severity':score=value
    elif method=='benefit':score=p*value
    elif method=='dynamic':
        # One-step waiting option: favor current benefit over expected future gain,
        # add aging exploration; a tractable approximate dynamic priority index.
        gain=np.maximum(0,future-p) if future is not None else 0
        score=(p*value-.5*gain*value+.02*np.sqrt(np.asarray(wait)+1))/cost
    else:score=p*value/cost
    selected=[];used=0
    for i in np.argsort(-score,kind='stable'):
        if used+cost[i]<=capacity+1e-9:selected.append(int(i));used+=cost[i]
    return selected
