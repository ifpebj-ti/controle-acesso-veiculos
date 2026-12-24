import json
from pathlib import Path
import subprocess
import sys
import unittest

from benchmark import Observation, edit_distance, summarize, wilson


class BenchmarkTest(unittest.TestCase):
    def test_edit_distance_includes_insertions_deletions_and_substitutions(self):
        self.assertEqual(edit_distance("ABC1D23", "ABC1D2"), 1)
        self.assertEqual(edit_distance("ABC1D23", "ABC1D243"), 1)
        self.assertEqual(edit_distance("ABC1D23", "ABX1D23"), 1)
        self.assertEqual(edit_distance("ABC1D23", ""), 7)

    def test_all_attempts_count_towards_accuracy_distance_and_latency(self):
        rows = [
            Observation("synthetic", "normal", "DEM1A23", "DEM1A23", "read", 10),
            Observation("synthetic", "normal", "DEM1A23", "DEM1A2", "read", 20),
            Observation("synthetic", "normal", "DEM1A23", None, "abstained", 30),
            Observation("synthetic", "normal", "DEM1A23", None, "failed", 40),
        ]
        result, = summarize(rows)
        self.assertEqual(result["exact_rate"], 0.25)
        self.assertEqual(result["abstained"], 1)
        self.assertEqual(result["failed"], 1)
        self.assertEqual(result["wrong_reads"], 1)
        self.assertEqual(result["edits_per_reference_character"], 15 / 28)
        self.assertEqual(result["median_ms"], 25)
        self.assertEqual(result["p95_ms"], 40)

    def test_wilson_interval_matches_known_values_and_stays_in_range(self):
        low, high = wilson(8, 10)
        self.assertAlmostEqual(low, 0.4902, places=4)
        self.assertAlmostEqual(high, 0.9433, places=4)
        self.assertAlmostEqual(wilson(0, 10)[0], 0)
        self.assertAlmostEqual(wilson(10, 10)[1], 1)
        self.assertGreater(wilson(0, 10)[1], 0.2)

    def test_grouping_and_nearest_rank_percentile(self):
        rows = [Observation("synthetic", "normal", "DEM1234", "DEM1234", "read", i)
                for i in range(1, 21)]
        rows.append(Observation("synthetic", "angled", "DEM1A23", None, "abstained", 41))
        groups = {(row["format"], row["condition"]): row for row in summarize(rows)}
        self.assertEqual(groups["legacy", "normal"]["p95_ms"], 19)
        self.assertEqual(groups["mercosur", "angled"]["exact"], 0)

    def test_invalid_status_data_and_latency_are_rejected(self):
        for prediction, status, latency in [
            (None, "read", 0), ("DEM1A23", "failed", 0),
            ("DEM1A23", "read", float("nan")), ("DEM1A23", "read", -1),
        ]:
            with self.subTest(status=status, latency=latency), self.assertRaises(ValueError):
                Observation("synthetic", "normal", "DEM1A23", prediction, status, latency)
        with self.assertRaises(ValueError):
            summarize([])

    def test_cli_outputs_aggregates_only(self):
        folder = Path(__file__).resolve().parent
        run = subprocess.run([sys.executable, "benchmark.py", "synthetic.jsonl"],
                             cwd=folder, capture_output=True, text=True, check=True)
        result = json.loads(run.stdout)
        self.assertEqual(sum(row["attempts"] for row in result), 5)
        self.assertNotIn("DEM1A23", run.stdout)
        self.assertNotIn("DEM1234", run.stdout)


if __name__ == "__main__":
    unittest.main()
