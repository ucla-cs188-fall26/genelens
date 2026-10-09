"""Presentation-only review plots from immutable saved rare experiment CSVs.

No scientific model imports or execution. Refuses an existing output directory.
"""
import argparse
import hashlib
import importlib.metadata
import json
from pathlib import Path

import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt
from matplotlib.lines import Line2D
import numpy as np
import pandas as pd


def render(source, output):
    source, output = Path(source).resolve(), Path(output).resolve()
    if output.exists():
        raise FileExistsError(f'Refusing to overwrite {output}')
    names = ['rare_benchmarks.csv', 'rare_warmstart.csv', 'rare_manifest.json']
    inputs = {name: (source / name).read_bytes() for name in names}
    frame = pd.read_csv(source / names[0])
    warm = pd.read_csv(source / names[1])
    reference = frame[frame.scenario == 'reference'].copy()
    if reference.empty or reference.policy.duplicated().any():
        raise ValueError('Expected one reference row per policy')
    output.mkdir(parents=True)
    positions = np.arange(len(reference))
    failed = reference.solver_failures.to_numpy() > 0
    fig, axes = plt.subplots(1, 2, figsize=(17, 8), sharey=True)
    for ax, metric, label in zip(axes, ['expected_benefit', 'realized_diagnoses'],
                                ['Weighted expected benefit', 'Realized diagnoses (count)']):
        bars = ax.barh(positions, reference[metric], color=np.where(failed, '#b94a48', '#327ca7'))
        for index, (bar, row) in enumerate(zip(bars, reference.itertuples())):
            value = getattr(row, metric)
            text = f'{value:.2f}' if metric == 'expected_benefit' else f'{int(value)}'
            if row.solver_failures:
                bar.set_hatch('///')
                ax.scatter([value], [index], marker='x', color='#9f1717', s=55, zorder=4)
                text += f'  FAILED {int(row.solver_failures)}/{int(row.months)} months'
            elif value == 0:
                text += '  valid zero (no failed months)'
            ax.annotate(text, (value, index), xytext=(6, 0), textcoords='offset points',
                        va='center', fontsize=8, color='#9f1717' if row.solver_failures else '#222222')
        ax.set_yticks(positions, reference.policy)
        ax.invert_yaxis() if not ax.yaxis_inverted() else None
        ax.set_xlim(0, max(reference[metric].max(), 1) * 1.65)
        ax.set_xlabel(label)
        ax.grid(axis='x', alpha=.2)
    fig.suptitle('SIMULATED cold reference: failed solver months are not valid zero-benefit policies')
    fig.text(.5, .02, 'Usable time-limited incumbents are not proven optima. Metrics have separate units. '
             'See CSV status/gap fields and results commentary.', ha='center', fontsize=9)
    fig.tight_layout(rect=(0, .05, 1, .95))
    fig.savefig(output / 'rare_methods_review.png', dpi=160)
    plt.close(fig)

    keys = ['capacity', 'cases', 'months', 'discovery_rate', 'uncertainty',
            'clinical_weight', 'review_log_sigma', 'calibration_bias', 'robust_radius']
    policies = sorted(frame.policy.unique())
    colors = {policy: plt.get_cmap('tab20')(index % 20) for index, policy in enumerate(policies)}
    # One page per sensitivity avoids fitting several failure labels at one point.
    for key in keys:
        subset = frame[frame.scenario.str.startswith(key + '=')].copy()
        fig, (ax, table_ax) = plt.subplots(2, 1, figsize=(11, 8),
                                         gridspec_kw={'height_ratios': [3, 2]})
        rows = []
        for policy, group in subset.groupby('policy', sort=True):
            group = group.sort_values(key)
            ax.plot(group[key], group.expected_benefit.where(group.solver_failures == 0),
                    'o-', color=colors[policy], label=policy)
            failures = group[group.solver_failures > 0]
            ax.scatter(failures[key], failures.expected_benefit, marker='x', s=90,
                       color=colors[policy], linewidths=2)
            for record in group.itertuples():
                rows.append([policy, f'{getattr(record, key):g}', f'{record.expected_benefit:.3f}',
                             f'{int(record.solver_failures)}/{int(record.months)}', 'cold'])
        if key in ['capacity', 'cases']:
            followup = warm[warm.scenario == ('low_capacity' if key == 'capacity' else 'scale_5000')]
            for record in followup.itertuples():
                ax.scatter(getattr(record, key), record.expected_benefit, marker='*', s=145,
                           facecolor=colors[record.policy], edgecolor='black', zorder=5)
                rows.append([record.policy, f'{getattr(record, key):g}', f'{record.expected_benefit:.3f}',
                             f'{int(record.solver_failures)}/{int(record.months)}', 'warm followup'])
        handles, labels = ax.get_legend_handles_labels()
        handles.extend([Line2D([], [], marker='x', color='black', linestyle='None', label='failed month(s)'),
                        Line2D([], [], marker='*', color='black', linestyle='None', label='separate warm followup')])
        ax.legend(handles=handles, fontsize=8, loc='best', ncol=2)
        ax.set(xlabel=key, ylabel='Weighted expected benefit')
        ax.margins(x=.08, y=.15)
        ax.grid(alpha=.2)
        table_ax.axis('off')
        table = table_ax.table(cellText=rows,
                              colLabels=['Policy', key, 'Benefit', 'Failed / total months', 'Run'],
                              loc='center', cellLoc='center')
        table.auto_set_font_size(False)
        table.set_fontsize(8)
        table.scale(1, 1.25)
        fig.suptitle(f'SIMULATED sensitivity: {key}\nFailure counts retained; no optimality or causal runtime claim')
        fig.tight_layout(rect=(0, .02, 1, .93))
        fig.savefig(output / f'rare_sweep_{key}_review.png', dpi=160)
        plt.close(fig)
    manifest = {'schema': 'rare-presentation-review/1', 'scientific_reexecution': False,
                'source_directory': str(source),
                'input_sha256': {name: hashlib.sha256(data).hexdigest() for name, data in inputs.items()},
                'renderer_sha256': hashlib.sha256(Path(__file__).read_bytes()).hexdigest(),
                'libraries': {name: importlib.metadata.version(name) for name in ['numpy', 'pandas', 'matplotlib']},
                'limitations': 'Only saved metrics rendered. Failure is distinct from valid zero; feasible does not mean optimal. Warm followups are separate executions.',
                'outputs': sorted(path.name for path in output.glob('*.png'))}
    (output / 'presentation_manifest.json').write_text(json.dumps(manifest, indent=2), encoding='utf-8')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--source', required=True)
    parser.add_argument('--output', required=True)
    args = parser.parse_args()
    render(args.source, args.output)
