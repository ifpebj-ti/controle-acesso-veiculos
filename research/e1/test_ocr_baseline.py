import sys
import tempfile
import types
import unittest
from collections import Counter
from pathlib import Path
from unittest.mock import patch

try:
  import PIL  # noqa: F401
except ModuleNotFoundError as error:
  raise unittest.SkipTest("Pillow is required to draw plates.") from error

import generate_plates
import run_ocr
from benchmark import PLATE


def raw(text="DEM1A23", confidence=0.9, failed=False, expected="DEM1A23"):
  return {"expected": expected, "condition": "normal", "text": text,
          "confidence": confidence, "failed": failed, "latency_ms": 5.0}


class GeneratorTests(unittest.TestCase):
  def test_same_seed_repeats_labels_and_pixels(self):
    first = generate_plates.fingerprint(generate_plates.generate(11, 2))
    self.assertEqual(first, generate_plates.fingerprint(generate_plates.generate(11, 2)))
    self.assertNotEqual(first, generate_plates.fingerprint(generate_plates.generate(12, 2)))

  def test_formats_and_conditions_are_balanced_and_labels_are_unique(self):
    samples = generate_plates.generate(11, 3)
    cells = Counter((s.plate_format, s.condition) for s in samples)
    self.assertEqual(len(cells), 8)
    self.assertEqual(set(cells.values()), {3})
    self.assertEqual(len({s.text for s in samples}), len(samples))
    for sample in samples:
      self.assertTrue(PLATE.fullmatch(sample.text))
      self.assertEqual(sample.text[4].isalpha(), sample.plate_format == "mercosur")
      self.assertEqual(sample.image.size, generate_plates.OUTPUT_SIZE)

  def test_development_test_and_warmup_sets_do_not_share_labels(self):
    with patch.object(generate_plates, "render", return_value=None):
      sets = [{s.text for s in generate_plates.generate(seed, count)} for seed, count in (
        (run_ocr.DEV_SEED, run_ocr.DEV_PER_CELL), (run_ocr.TEST_SEED, run_ocr.TEST_PER_CELL),
        (run_ocr.WARMUP_SEED, run_ocr.WARMUP_PER_CELL))]
    self.assertFalse(sets[0] & sets[1] or sets[0] & sets[2] or sets[1] & sets[2])

  def test_empty_design_is_rejected(self):
    with self.assertRaises(ValueError):
      generate_plates.generate(1, 0)


class RunnerTests(unittest.TestCase):
  def test_separators_are_dropped_and_foreign_characters_stay_as_errors(self):
    self.assertEqual(run_ocr.canonical("dem-1 a.23"), "DEM1A23")
    self.assertEqual(run_ocr.canonical("D\u00c9M1A23"), "D?M1A23")
    self.assertEqual(run_ocr.canonical("--"), "")
    self.assertEqual(run_ocr.to_observation(raw("D?M1A23"), 0).prediction, "D?M1A23")

  def test_row_conversion_keeps_reads_abstentions_and_failures_apart(self):
    self.assertEqual(run_ocr.to_observation(raw(), 0.9).status, "read")
    for value in (raw(confidence=0.89), raw(text="", confidence=1)):
      row = run_ocr.to_observation(value, 0.9)
      self.assertEqual((row.status, row.prediction), ("abstained", None))
    row = run_ocr.to_observation(raw(text="", failed=True), 0)
    self.assertEqual((row.status, row.prediction), ("failed", None))

  def test_reader_exception_becomes_a_failed_attempt_with_latency(self):
    def broken(_):
      raise RuntimeError("reader")
    sample = types.SimpleNamespace(text="DEM1A23", condition="blurred")
    result = run_ocr.attempt(broken, sample, None)
    self.assertTrue(result["failed"])
    self.assertGreaterEqual(result["latency_ms"], 0)
    self.assertEqual(run_ocr.to_observation(result, 0).status, "failed")

  def test_threshold_drops_wrong_reads_and_ties_keep_the_lowest(self):
    raws = [raw(confidence=0.8), raw(confidence=0.7), raw("DEM1A28", 0.35)]
    self.assertEqual(run_ocr.choose_threshold(raws), 0.36)
    self.assertEqual(run_ocr.choose_threshold([raw(), raw()]), 0)

  def test_confusions_are_aggregated_only_for_same_length_reads(self):
    raws = [raw("DEM1A28"), raw("OEM1A28"), raw("DEM1A2"), raw()]
    self.assertEqual(run_ocr.confusions(raws), {"3>8": 2, "D>O": 1})

  def test_stub_package_receives_the_configured_threads_and_verified_model(self):
    seen = {}

    class Recognizer:
      def __init__(self, **options):
        seen.update(options)

      def run_one(self, image, return_confidence):
        return types.SimpleNamespace(plate="DEM1A23", char_probs=[0.9] * 6 + [0.4] + [0.1] * 3)

    with tempfile.TemporaryDirectory() as folder:
      paths = [Path(folder) / "stub.onnx", Path(folder) / "stub.yaml"]
      for path in paths:
        path.write_bytes(b"stub")
      digest = "5f8a1c0f"
      modules = {
        "cv2": types.SimpleNamespace(setNumThreads=lambda count: None),
        "onnxruntime": types.SimpleNamespace(
          SessionOptions=types.SimpleNamespace, disable_telemetry_events=lambda: None),
        "fast_plate_ocr": types.SimpleNamespace(LicensePlateRecognizer=Recognizer),
        "fast_plate_ocr.inference": types.ModuleType("fast_plate_ocr.inference"),
        "fast_plate_ocr.inference.hub": types.SimpleNamespace(
          download_model=lambda model, save_directory: paths),
      }
      with patch.dict(sys.modules, modules):
        with patch.dict(run_ocr.MODEL_SHA256, {p.name: digest for p in paths}):
          with self.assertRaises(ValueError):
            run_ocr.load_reader("fast-plate-ocr/cct-s-v2", Path(folder))
        with patch.object(run_ocr, "verified", side_effect=lambda path: {path.name: digest}):
          read, digests = run_ocr.load_reader("fast-plate-ocr/cct-s-v2", Path(folder))
    self.assertEqual(read(None), ("DEM1A23", 0.4))
    self.assertEqual(set(digests), {"stub.onnx", "stub.yaml"})
    self.assertEqual(seen["sess_options"].intra_op_num_threads, run_ocr.INTRA_OP_THREADS)
    self.assertEqual(seen["providers"], ["CPUExecutionProvider"])


if __name__ == "__main__":
  unittest.main()
