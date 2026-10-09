"""Cumulative evidence opportunities; completed reviews are not independent retries."""
import numpy as np

MODEL_VERSION = 'cumulative-evidence-review-v2'

def conditional_opportunity(probability, reviewed_floor):
    """Probability of newly diagnosable evidence conditional on a negative review."""
    p, floor = np.broadcast_arrays(np.asarray(probability, dtype=float), np.asarray(reviewed_floor, dtype=float))
    if not np.isfinite(p).all() or not np.isfinite(floor).all() or np.any((p < 0) | (p > 1)) or np.any((floor < 0) | (floor > 1)):
        raise ValueError('Evidence probabilities must be finite and between zero and one.')
    return np.divide(np.maximum(p-floor, 0), 1-floor, out=np.zeros_like(p), where=floor < 1)

def cumulative_forecast(probabilities, reviewed_floor=0):
    """A later review retains earlier available evidence; no invented repeat gain."""
    p=conditional_opportunity(probabilities,0)
    floor=np.asarray(reviewed_floor,dtype=float)
    if floor.ndim:floor=floor[:,None]
    return conditional_opportunity(np.maximum.accumulate(p,axis=1),floor)

def probability_interval_coverage(estimated,truth,radius):
    """Descriptive coverage in the supplied probability domain, never a guarantee."""
    estimated=np.asarray(estimated,dtype=float);truth=np.asarray(truth,dtype=float)
    if estimated.shape!=truth.shape or not np.isfinite(estimated).all() or not np.isfinite(truth).all() or not np.isfinite(radius) or radius<0:
        raise ValueError('Coverage requires matching finite probabilities and a nonnegative radius.')
    count=int(estimated.size)
    return {'count':count,'coverage':float(np.mean(np.abs(estimated-truth)<=radius)) if count else None}
