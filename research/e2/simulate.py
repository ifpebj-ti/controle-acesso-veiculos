"""Synthetic E2 planning only. No images, identities, network, or DAT writes."""

from dataclasses import dataclass
import json
from math import exp
from random import Random
from statistics import mean, stdev


@dataclass(frozen=True)
class Trial:
  scene: int
  condition: str
  position: int

  @property
  def reference(self):
    # Stable synthetic labels across assignments. No plate lookup.
    return f"QAQ{self.scene:04d}" if self.scene % 2 else f"QAQ0X{self.scene:02d}"

  @property
  def alternative(self):
    return self.reference[:-1] + str((self.scene + 1) % 10)

  def suggestion(self, edited=False):
    if edited or self.condition in ("M", "A"):
      return None
    return self.reference if self.condition == "C" else self.alternative


def schedule(people, errors, rng):
  """Four sequences: M(X)/S(Y), M(Y)/S(X), S(X)/M(Y), S(Y)/M(X)."""
  if people < 4 or people % 4 or errors not in (4, 6):
    raise ValueError("Use complete blocks of four people and 4 or 6 errors")
  n = 24 if errors == 4 else 30
  # Randomize the scene keys once. Rotate conditions across people per lot.
  lots = [list(range(n)), list(range(n, 2 * n))]
  for lot in lots:
    rng.shuffle(lot)
  plans = []
  exposures = [0, 0]
  for _ in range(people // 4):
    for manual_lot, manual_first in rng.sample(
        [(0, True), (1, True), (1, False), (0, False)], 4):
      assisted_lot = 1 - manual_lot
      row = exposures[assisted_lot]
      start = row * errors
      absent = (start + errors + 2 * ((row // (n // errors)) % (errors // 2))) % n
      exposures[assisted_lot] += 1
      manual = [(scene, "M") for scene in lots[manual_lot]]
      assisted = []
      for index, scene in enumerate(lots[assisted_lot]):
        slot = (index - start) % n
        condition = "I" if slot < errors else "A" if (index - absent) % n < 2 else "C"
        assisted.append((scene, condition))
      rng.shuffle(manual)
      rng.shuffle(assisted)
      trials = manual + assisted if manual_first else assisted + manual
      plans.append([Trial(scene, code, pos) for pos, (scene, code) in enumerate(trials)])
  return plans


def pilot_rule(correct, manual, differential_loss, threshold=0.05):
  """Provisional H1 choice using independent pilot (unique losses, starts)."""
  if not 0 < threshold < 1:
    raise ValueError("Invalid threshold")
  for lost, started in (correct, manual):
    if not 0 <= lost <= started or started == 0:
      raise ValueError("Invalid pilot counts")
  if differential_loss or any(lost / started >= threshold for lost, started in (correct, manual)):
    return "survival"
  return "log_time"


def precision(people, errors, repeats, seed, suppression, extra_after_48):
  """Monte Carlo variability of H3 under hypothetical crossed random effects."""
  if repeats < 2 or not 0 <= suppression <= suppression + extra_after_48 <= 1:
    raise ValueError("Check repetitions and suppression probabilities")
  rng = Random(seed)
  plans = schedule(people, errors, rng)
  total = len(plans[0])
  incorrect = [[t for t in plan if t.condition == "I"] for plan in plans]
  proportions, counts = [], []
  for _ in range(repeats):
    scenes = [rng.gauss(0, 0.5) for _ in range(total)]
    shown = copied = 0
    for trials in incorrect:
      person = rng.gauss(0, 0.7)
      for trial in trials:
        rate = suppression + (extra_after_48 if trial.position >= 48 else 0)
        if trial.suggestion(edited=rng.random() < rate) is None:
          continue
        shown += 1
        copied += rng.random() < 1 / (1 + exp(-person - scenes[trial.scene]))
    counts.append(shown)
    if shown:
      proportions.append(copied / shown)
  return {
    "synthetic": True, "seed": seed, "repeats": repeats, "people": people,
    "tasks_per_person": total, "assisted": total // 2, "incorrect": errors,
    "suppression": suppression, "extra_after_48": extra_after_48,
    "mean_shown": round(mean(counts), 2), "empty_runs": repeats - len(proportions),
    "h3_sd_pp": round(100 * stdev(proportions), 2) if len(proportions) >= 2 else None,
  }


if __name__ == "__main__":
  for people in (20, 24):
    for errors in (4, 6):
      for extra in (0, 0.2) if errors == 6 else (0,):
        print(json.dumps(precision(people, errors, 2000, 1035, 0.1, extra)))
