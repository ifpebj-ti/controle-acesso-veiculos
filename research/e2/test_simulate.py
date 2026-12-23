import unittest
from collections import Counter
from random import Random

from simulate import Trial, pilot_rule, precision, schedule


class SimulationTests(unittest.TestCase):
  def test_balance_and_exposure(self):
    for errors, n in ((4, 24), (6, 30)):
      plans = schedule(20, errors, Random(1035))
      sequences = Counter()
      scenes = Counter()
      for trials in plans:
        self.assertEqual(len({t.reference for t in trials}), 2 * n)
        self.assertEqual(Counter(t.condition for t in trials),
                         {"M": n, "I": errors, "A": 2, "C": n - errors - 2})
        first = trials[0]
        sequences[first.scene < n, first.condition == "M"] += 1
        for trial in trials:
          scenes[trial.scene, trial.condition] += 1
          self.assertEqual(trial.scene < n, (first.scene < n) == (trial.position < n))
          self.assertEqual(trial.condition == "M", (first.condition == "M") == (trial.position < n))
      self.assertEqual(sorted(sequences.values()), [5] * 4)
      for scene in range(2 * n):
        self.assertEqual(scenes[scene, "M"], 10)
        self.assertGreater(scenes[scene, "I"], 0)
        self.assertGreater(scenes[scene, "C"], 0)
        self.assertLessEqual(scenes[scene, "A"], 1)

  def test_alternative_is_never_presented_in_manual_or_absent(self):
    for scene in range(60):
      wrong = Trial(scene, "I", 0)
      self.assertNotEqual(wrong.suggestion(), wrong.reference)
      self.assertEqual(wrong.suggestion(), Trial(scene, "M", 0).alternative)
      self.assertEqual(Trial(scene, "C", 0).suggestion(), wrong.reference)
      for code in ("M", "A"):
        self.assertIsNone(Trial(scene, code, 0).suggestion())
      for code in ("C", "I"):
        self.assertIsNone(Trial(scene, code, 0).suggestion(edited=True))

  def test_pilot_threshold_applies_independently(self):
    self.assertEqual(pilot_rule((0, 20), (1, 21), False), "log_time")
    for c, m in (((1, 20), (0, 20)), ((0, 20), (1, 20))):
      self.assertEqual(pilot_rule(c, m, False), "survival")
    self.assertEqual(pilot_rule((0, 20), (0, 20), True), "survival")
    with self.assertRaises(ValueError):
      pilot_rule((0, 0), (1, 20), False)

  def test_reproducible_and_no_fabricated_precision_without_exposure(self):
    args = (20, 4, 100, 1035, 0, 0)
    result = precision(*args)
    self.assertEqual(result, precision(*args))
    self.assertEqual(result["mean_shown"], 80)
    self.assertGreater(result["h3_sd_pp"], 0)
    empty = precision(20, 4, 100, 1035, 1, 0)
    self.assertIsNone(empty["h3_sd_pp"])
    self.assertEqual(empty["empty_runs"], 100)

  def test_invalid_designs(self):
    for people, errors in ((19, 4), (20, 5)):
      with self.assertRaises(ValueError):
        schedule(people, errors, Random(1035))
    with self.assertRaises(ValueError):
      precision(20, 4, 100, 1035, 0.9, 0.2)
