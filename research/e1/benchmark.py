"""Summarize offline ALPR observations without emitting plate strings."""

import argparse
from collections import defaultdict
from dataclasses import dataclass
import json
import math
from pathlib import Path
import re
from statistics import median

PLATE = re.compile(r"[A-Z]{3}[0-9](?:[A-Z][0-9]{2}|[0-9]{3})")
SOURCES = {"synthetic", "rodosol", "ufpr"}
CONDITIONS = {"normal", "low_light", "angled", "blurred", "other"}


@dataclass(frozen=True)
class Observation:
    source: str
    condition: str
    expected: str
    prediction: str | None
    status: str
    latency_ms: float

    def __post_init__(self):
        if self.source not in SOURCES or self.condition not in CONDITIONS:
            raise ValueError("Unknown data source or scene condition.")
        if not PLATE.fullmatch(self.expected):
            raise ValueError("Expected plate must be canonical.")
        if self.status not in {"read", "abstained", "failed"}:
            raise ValueError("Unknown observation status.")
        # "?" stands for a character the reader produced outside A-Z and 0-9.
        if self.status == "read":
            if not self.prediction or not re.fullmatch(r"[A-Z0-9?]{1,32}", self.prediction):
                raise ValueError("A read requires canonical OCR output.")
        elif self.prediction is not None:
            raise ValueError("Only a read can carry a prediction.")
        if not math.isfinite(self.latency_ms) or self.latency_ms < 0:
            raise ValueError("Latency must be finite and non-negative.")

    @property
    def plate_format(self):
        return "mercosur" if self.expected[4].isalpha() else "legacy"


def edit_distance(expected, prediction):
    previous = list(range(len(prediction) + 1))
    for i, target in enumerate(expected, start=1):
        current = [i]
        for j, actual in enumerate(prediction, start=1):
            current.append(min(current[-1] + 1, previous[j] + 1,
                               previous[j - 1] + (target != actual)))
        previous = current
    return previous[-1]


def wilson(successes, count, z=1.959963984540054):
    """Two-sided 95% Wilson score interval for a proportion."""
    rate = successes / count
    scale = 1 + z * z / count
    center = (rate + z * z / (2 * count)) / scale
    margin = z * math.sqrt(rate * (1 - rate) / count + z * z / (4 * count * count)) / scale
    return [max(0.0, center - margin), min(1.0, center + margin)]


def metrics(group):
    """Aggregate one non-empty group. Every attempt stays in the denominator."""
    latencies = sorted(row.latency_ms for row in group)
    count = len(group)
    exact = sum(row.expected == row.prediction for row in group)
    edits = sum(edit_distance(row.expected, row.prediction or "") for row in group)
    characters = sum(len(row.expected) for row in group)
    read = sum(row.status == "read" for row in group)
    return {
        "attempts": count,
        "exact": exact,
        "exact_rate": exact / count,
        "exact_ci95": wilson(exact, count),
        "wrong_reads": read - exact,
        "abstained": sum(row.status == "abstained" for row in group),
        "failed": sum(row.status == "failed" for row in group),
        "edits_per_reference_character": edits / characters,
        "median_ms": median(latencies),
        "p95_ms": latencies[math.ceil(count * 0.95) - 1],
    }


def summarize(rows):
    groups = defaultdict(list)
    for row in rows:
        groups[row.source, row.plate_format, row.condition].append(row)
    if not groups:
        raise ValueError("At least one observation is required.")
    return [{"source": source, "format": plate_format, "condition": condition,
             **metrics(group)}
            for (source, plate_format, condition), group in sorted(groups.items())]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("observations", type=Path, help="JSON Lines, one row per attempt.")
    args = parser.parse_args()
    observations = []
    with args.observations.open(encoding="utf-8") as stream:
        for index, line in enumerate(stream, start=1):
            if not line.strip():
                continue
            try:
                observations.append(Observation(**json.loads(line)))
            except (TypeError, ValueError, OverflowError):
                parser.error(f"Invalid observation on line {index}.")
    if not observations:
        parser.error("At least one observation is required.")
    print(json.dumps(summarize(observations), indent=2, allow_nan=False))


if __name__ == "__main__":
    main()
