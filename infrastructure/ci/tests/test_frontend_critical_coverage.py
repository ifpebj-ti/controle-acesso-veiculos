import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from assert_frontend_critical_coverage import FAMILIES, METRICS, measure, passes


def report():
    files = {}
    for folders, entries in FAMILIES.values():
        for filename in (*entries, *(f"features/{folder}/example.ts" for folder in folders)):
            files["src/" + filename] = {
                metric: {"covered": 9, "total": 10} for metric in METRICS
            }
    return files


class CriticalCoverageTests(unittest.TestCase):
    def test_accepts_exact_threshold_and_windows_paths(self):
        files = {"C:\\checkout\\" + filename.replace("/", "\\"): counts
                 for filename, counts in report().items()}
        self.assertTrue(passes(measure(files)))

    def test_detects_branch_regression_despite_rounded_display(self):
        files = report()
        files["src/pages/LoginPage.tsx"]["branches"] = {"covered": 89995, "total": 100000}
        self.assertFalse(passes(measure(files)))

    def test_counts_new_files_with_zero_coverage(self):
        files = report()
        files["src/features/authentication/uncovered.ts"] = {
            metric: {"covered": 0, "total": 4} for metric in METRICS
        }
        self.assertFalse(passes(measure(files)))

    def test_rejects_missing_entry_or_folder(self):
        for filename in ("src/pages/LoginPage.tsx", "src/features/authentication/example.ts"):
            with self.subTest(filename=filename):
                files = report()
                del files[filename]
                with self.assertRaisesRegex(ValueError, "Missing coverage"):
                    measure(files)

    def test_rejects_empty_denominator_and_invalid_counts(self):
        files = report()
        for metrics in files.values():
            metrics["branches"] = {"covered": 0, "total": 0}
        with self.assertRaisesRegex(ValueError, "Empty branches"):
            measure(files)
        files["src/pages/LoginPage.tsx"]["branches"]["covered"] = 1
        with self.assertRaisesRegex(ValueError, "Invalid branches"):
            measure(files)
