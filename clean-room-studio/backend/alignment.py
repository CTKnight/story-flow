"""Weighted monotone session matching from StoryFlow §5.3, equations 1–4."""
from collections import Counter
from itertools import groupby


def best_translation(left, right, left_step=1, right_step=1):
    """Return offset and common actors made level by that offset.

    Distances are in baseline widths. A zero step represents a bundled group.
    Round only the histogram key, so equal decimal spacings remain tied.
    """
    index = {a: i for i, a in enumerate(right)}
    delta = {a: round(i*left_step - index[a]*right_step, 10)
             for i, a in enumerate(left) if a in index}
    if not delta:
        return 0, []
    freq = Counter(delta.values())
    shift = min(freq, key=lambda d: (-freq[d], abs(d), d))
    return shift, [actor for actor, d in delta.items() if d == shift]


def match(left, right, steps=None, base=1):
    """Rows are top-to-bottom lists of actors in each session.

    The published formula uses 1-based indices. The optional zero base is
    restricted to the sensitivity test for the discrepancy in Figure 6.
    """
    m, n = len(left), len(right)
    if steps is None:
        steps = ([1] * m, [1] * n)
    table = [[0.] * (n+1) for _ in range(m+1)]
    moves = {}
    for i, group in enumerate(left, 1):
        for j, other in enumerate(right, 1):
            _, actors = best_translation(group, other, steps[0][i-1], steps[1][j-1])
            score = len(actors) + .1 * (1 - abs((i-1+base)/m - (j-1+base)/n))
            choices = [
                (table[i-1][j-1] + score, 3 if actors else 0, (i-1, j-1, actors)),
                (table[i-1][j], 2, (i-1, j, [])),
                (table[i][j-1], 1, (i, j-1, [])),
            ]
            value, _, move = max(choices, key=lambda p: (round(p[0], 12), p[1]))
            table[i][j] = value
            moves[i, j] = move
    selected = []
    i, j = m, n
    while i and j:
        i, j, actors = moves[i, j]
        if actors:
            selected.append((i, j, actors))
    return table[m][n], selected[::-1]


def align(tree, order, bundles, gap):
    groups, steps = [], []
    for f, row in zip(tree, order):
        current = [(s, list(members)) for s, members in groupby(row, f.session)]
        groups.append([members for s, members in current])
        steps.append([0 if s in bundles else gap for s, members in current])
    pairs = []
    for t in range(len(tree)-1):
        if tree[t].time["end"] != tree[t+1].time["start"]:
            continue
        _, chosen = match(groups[t], groups[t+1], (steps[t], steps[t+1]))
        pairs.extend((t, a) for _, _, actors in chosen for a in actors)
    return pairs
