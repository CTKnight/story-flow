"""Reproducible solver-only experiment for the clean-room design, §6."""

import json
from pathlib import Path
import platform
from random import Random
from time import perf_counter

import numpy as np
import osqp
import scipy

from .solver import _aligned, _ordered, layout


def synthetic(actor_count=14, interval_count=50, group_size=3):
    """Original fixture. Disjoint shuffled groups at four sibling locations."""
    rng = Random(31)
    actors = [f"a{i}" for i in range(actor_count)]
    story = {
        "actors": [{"id": a, "name": a} for a in actors],
        "locations": [{"id": "home", "parentId": None, "name": "Root"}] + [
            {"id": f"l{k}", "parentId": "home", "name": f"Location {k}"} for k in range(4)
        ],
        "sessions": [],
        "intervals": [],
    }
    for t in range(interval_count):
        story["intervals"].append({"id": f"t{t}", "start": t, "end": t+1, "name": f"Interval {t}"})
        rng.shuffle(actors)
        for i in range(0, actor_count, group_size):
            story["sessions"].append({
                "id": f"s{t}-{i}", "start": t, "end": t+1,
                "actorIds": actors[i:i+group_size], "locationId": f"l{rng.randrange(4)}",
            })
    return story


def measure(story, edits, settings, samples=30):
    _aligned.cache_clear()
    _ordered.cache_clear()
    start = perf_counter()
    first = layout(story, edits, settings)
    cold = (perf_counter() - start) * 1000
    times = []
    for _ in range(samples):
        start = perf_counter()
        warm = layout(story, edits, settings)
        times.append((perf_counter()-start) * 1000)
        for field in ("order", "alignments", "y", "bounds"):
            if warm[field] != first[field]:
                raise RuntimeError(f"Repeated layout changed {field}")
    return {
        "firstMs": cold,
        "warmSamples": samples,
        "medianMs": float(np.median(times)),
        "p95Ms": float(np.percentile(times, 95)),
        "firstMetrics": first["metrics"],
    }


def main():
    path = Path(__file__).resolve().parents[1] / "fog-harbor.json"
    harbor = json.loads(path.read_text(encoding="utf-8"))
    report = {
        "environment": {
            "system": platform.system(), "arch": platform.machine(),
            "python": platform.python_version(), "numpy": np.__version__,
            "scipy": scipy.__version__, "osqp": osqp.__version__,
        },
        "fogAuto": measure(harbor["story"], [], harbor["settings"]),
        "fogEdited": measure(harbor["story"], harbor["edits"], harbor["settings"]),
        "syntheticAuto": measure(synthetic(), [], {}),
    }
    print(json.dumps(report, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
