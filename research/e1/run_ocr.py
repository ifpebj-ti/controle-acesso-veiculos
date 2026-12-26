"""Run plate-crop OCR readers on synthetic plates, single process, CPU only.

`develop` compares candidate configurations on the development seed, chooses an
abstention threshold for each and freezes one configuration per package.
`test` runs only the frozen configurations on the test seed.
"""

import argparse
from collections import Counter
from importlib.metadata import version
import hashlib
import json
import os
from pathlib import Path
import platform
from time import perf_counter_ns

from benchmark import Observation, metrics, summarize
from generate_plates import fingerprint, generate

DEV_SEED, TEST_SEED, WARMUP_SEED = 1033, 2033, 3033
DEV_PER_CELL, TEST_PER_CELL, WARMUP_PER_CELL = 50, 150, 3
INTRA_OP_THREADS = INTER_OP_THREADS = 1
PACKAGES = ("fast-plate-ocr", "rapidocr", "onnxruntime", "numpy",
            "opencv-python-headless", "pillow")
CANDIDATES = {
  "fast-plate-ocr/cct-s-v2": "fast-plate-ocr",
  "fast-plate-ocr/cct-xs-v2": "fast-plate-ocr",
  "rapidocr/ppocrv6-small-rec": "rapidocr",
  "rapidocr/ppocrv6-small-det-rec": "rapidocr",
}
# Digests published by the projects (GitHub release assets, RapidOCR registry).
MODEL_SHA256 = {
  "cct_s_v2_global.onnx": "384bbbd2cea3ef54761d3df70822ef3a349ee1a112aeafddbe0e3ba06bc6e47b",
  "cct_xs_v2_global.onnx": "8031afb5fdc6b4d80462c9d542f1284ebd2cfddf5dbacd62609848d7e2855f44",
  "cct_s_v2_global_plate_config.yaml":
    "0335c74a305173bb6f393efed0fde03cadeaa0b649ed8e19f431016d8232d0a6",
  "cct_xs_v2_global_plate_config.yaml":
    "0335c74a305173bb6f393efed0fde03cadeaa0b649ed8e19f431016d8232d0a6",
  "PP-OCRv6_rec_small.onnx": "6f327246b50388f3c176ae304bd95767ea6dc0c9ae92153ef8cbe210b3c14884",
  "PP-OCRv6_det_small.onnx": "090f04abcd9d9a7498bc4ebf677e4cb9bdce1fe4197ddb7e529f1ef44e1ff94f",
}


def verified(path):
  """Return {file name: digest}, or stop before an unexpected model is used."""
  digest = hashlib.sha256(Path(path).read_bytes()).hexdigest()
  if digest != MODEL_SHA256[Path(path).name]:
    raise ValueError(f"Unexpected SHA-256 for {Path(path).name}.")
  return {Path(path).name: digest}


def load_reader(name, models_dir):
  """Return (read, model digests). `read` maps an RGB array to (text, confidence)."""
  import cv2
  import onnxruntime as ort

  cv2.setNumThreads(1)
  ort.disable_telemetry_events()
  if name.startswith("fast-plate-ocr/"):
    from fast_plate_ocr import LicensePlateRecognizer
    from fast_plate_ocr.inference.hub import download_model

    model = name.split("/")[1] + "-global-model"
    folder = models_dir / model
    folder.mkdir(parents=True, exist_ok=True)
    onnx_path, config_path = download_model(model, save_directory=folder)
    digests = verified(onnx_path) | verified(config_path)
    options = ort.SessionOptions()
    options.intra_op_num_threads = INTRA_OP_THREADS
    options.inter_op_num_threads = INTER_OP_THREADS
    recognizer = LicensePlateRecognizer(
      onnx_model_path=onnx_path, plate_config_path=config_path,
      providers=["CPUExecutionProvider"], sess_options=options)

    def read(image):
      result = recognizer.run_one(image, return_confidence=True)
      # The weakest visible character decides whether the plate is usable.
      return result.plate, float(min(result.char_probs[:len(result.plate)], default=0))

    return read, digests

  import rapidocr
  detect = name.endswith("det-rec")
  folder = Path(rapidocr.__file__).parent / "models"
  digests = verified(folder / "PP-OCRv6_rec_small.onnx")
  if detect:
    digests |= verified(folder / "PP-OCRv6_det_small.onnx")
  engine = rapidocr.RapidOCR(params={
    "Global.use_det": detect, "Global.use_cls": False, "Global.text_score": 0.0,
    "Global.log_level": "error",
    "EngineConfig.onnxruntime.intra_op_num_threads": INTRA_OP_THREADS,
    "EngineConfig.onnxruntime.inter_op_num_threads": INTER_OP_THREADS,
  })

  def read(image):
    result = engine(image[:, :, ::-1].copy())  # The library expects BGR arrays.
    if not result.txts:
      return "", 0.0
    if not detect:
      return result.txts[0], float(result.scores[0])
    # Main line of the plate: the detected text box with the largest area.
    areas = [cv2.contourArea(box.astype("float32")) for box in result.boxes]
    best = areas.index(max(areas))
    return result.txts[best], float(result.scores[best])

  return read, digests


def canonical(text):
  """Drop separators only. Foreign characters become "?" and stay as errors."""
  kept = [character for character in text.upper() if character.isalnum()]
  return "".join(c if c.isascii() else "?" for c in kept)[:32]


def attempt(read, sample, image):
  start = perf_counter_ns()
  try:
    text, confidence = read(image)
    failed = False
  except Exception:  # A reader error is an outcome to report, not to discard.
    text, confidence, failed = "", 0.0, True
  return {"expected": sample.text, "condition": sample.condition,
          "text": canonical(text), "confidence": confidence, "failed": failed,
          "latency_ms": (perf_counter_ns() - start) / 1e6}


def to_observation(raw, threshold):
  if raw["failed"]:
    status = "failed"
  elif not raw["text"] or raw["confidence"] < threshold:
    status = "abstained"
  else:
    status = "read"
  return Observation("synthetic", raw["condition"], raw["expected"],
                     raw["text"] if status == "read" else None, status, raw["latency_ms"])


def score(raws, threshold):
  """Exact reads minus wrong reads: a wrong suggestion costs what a right one gains."""
  result = metrics([to_observation(raw, threshold) for raw in raws])
  return result["exact"] - result["wrong_reads"]


def choose_threshold(raws):
  """Best development score on a fixed 0.00-0.99 grid. Ties keep the lowest value."""
  return max((step / 100 for step in range(100)),
             key=lambda threshold: (score(raws, threshold), -threshold))


def confusions(raws):
  """Aggregated substitutions (expected>read) when the length is right."""
  pairs = Counter(f"{a}>{b}" for raw in raws if len(raw["text"]) == len(raw["expected"])
                  for a, b in zip(raw["expected"], raw["text"]) if a != b)
  return dict(sorted(pairs.items(), key=lambda item: (-item[1], item[0])))


def run(read, samples):
  import numpy as np

  for sample in generate(WARMUP_SEED, WARMUP_PER_CELL):
    attempt(read, sample, np.asarray(sample.image))
  return [attempt(read, sample, np.asarray(sample.image)) for sample in samples]


def cpu_model():
  if platform.system() == "Windows":
    import winreg
    with winreg.OpenKey(winreg.HKEY_LOCAL_MACHINE,
                        r"HARDWARE\DESCRIPTION\System\CentralProcessor\0") as key:
      return winreg.QueryValueEx(key, "ProcessorNameString")[0].strip()
  if Path("/proc/cpuinfo").exists():
    for line in Path("/proc/cpuinfo").read_text().splitlines():
      if line.startswith("model name"):
        return line.split(":", 1)[1].strip()
  return "unknown"


def environment():
  return {
    "cpu": cpu_model(), "logical_cpus": os.cpu_count(), "system": platform.system(),
    "python": platform.python_version(),
    "packages": {package: version(package) for package in PACKAGES},
    "execution_provider": "CPUExecutionProvider", "batch_size": 1, "processes": 1,
    "intra_op_threads": INTRA_OP_THREADS, "inter_op_threads": INTER_OP_THREADS,
    "opencv_threads": 1, "warmup_images": WARMUP_PER_CELL * 8,
  }


def dataset(seed, per_cell):
  samples = generate(seed, per_cell)
  return samples, {"source": "synthetic", "seed": seed, "per_format_and_condition": per_cell,
                   "images": len(samples), "sha256": fingerprint(samples)}


def develop(models_dir):
  samples, description = dataset(DEV_SEED, DEV_PER_CELL)
  report = {"environment": environment(), "development_set": description,
            "candidates": {}, "frozen": {}}
  for name, package in CANDIDATES.items():
    read, digests = load_reader(name, models_dir)
    raws = run(read, samples)
    threshold = choose_threshold(raws)
    report["candidates"][name] = {
      "package": package, "threshold": threshold, "score": score(raws, threshold),
      "models": digests,
      "without_threshold": metrics([to_observation(raw, 0) for raw in raws]),
      "with_threshold": metrics([to_observation(raw, threshold) for raw in raws]),
      "confusions": confusions(raws),
    }
  for package in dict.fromkeys(CANDIDATES.values()):
    name = max((n for n, p in CANDIDATES.items() if p == package),
               key=lambda n: (report["candidates"][n]["score"],
                              -report["candidates"][n]["with_threshold"]["median_ms"]))
    chosen = report["candidates"][name]
    report["frozen"][name] = {"threshold": chosen["threshold"], "models": chosen["models"]}
  return report


def test(frozen, models_dir, observations_dir):
  samples, description = dataset(TEST_SEED, TEST_PER_CELL)
  report = {"environment": environment(), "test_set": description, "readers": {}}
  if report["environment"]["packages"] != frozen["environment"]["packages"]:
    raise ValueError("Package versions differ from the frozen configuration.")
  observations_dir.mkdir(parents=True, exist_ok=True)
  for name, choice in frozen["frozen"].items():
    read, digests = load_reader(name, models_dir)
    if digests != choice["models"]:
      raise ValueError("Models differ from the frozen configuration.")
    raws = run(read, samples)
    rows = [to_observation(raw, choice["threshold"]) for raw in raws]
    path = observations_dir / (name.replace("/", "_") + ".jsonl")
    with path.open("w", encoding="utf-8", newline="\n") as stream:
      for row in rows:
        stream.write(json.dumps(vars(row)) + "\n")
    report["readers"][name] = {
      "threshold": choice["threshold"], "models": digests,
      "overall": metrics(rows),
      "overall_without_threshold": metrics([to_observation(raw, 0) for raw in raws]),
      "groups": summarize(rows),
    }
  return report


def main():
  parser = argparse.ArgumentParser(description=__doc__)
  parser.add_argument("stage", choices=("develop", "test"))
  parser.add_argument("--out", type=Path, required=True, help="Aggregated JSON. Never replaced.")
  parser.add_argument("--models-dir", type=Path, required=True)
  parser.add_argument("--frozen", type=Path, help="Output of the develop stage.")
  parser.add_argument("--observations-dir", type=Path,
                      help="Folder outside the repository for one JSONL per reader.")
  args = parser.parse_args()
  if args.out.exists():
    parser.error("The output already exists. Keep it and choose another name.")
  if args.stage == "develop":
    report = develop(args.models_dir)
  elif args.frozen and args.observations_dir:
    report = test(json.loads(args.frozen.read_text(encoding="utf-8")),
                  args.models_dir, args.observations_dir)
  else:
    parser.error("The test stage needs --frozen and --observations-dir.")
  args.out.parent.mkdir(parents=True, exist_ok=True)
  with args.out.open("w", encoding="utf-8", newline="\n") as stream:
    json.dump(report, stream, indent=2, allow_nan=False)
    stream.write("\n")


if __name__ == "__main__":
  main()
