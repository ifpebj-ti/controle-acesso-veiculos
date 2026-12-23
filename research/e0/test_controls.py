import unittest
from unittest.mock import patch

import controls


class PilotTests(unittest.TestCase):
  def test_unique_controls(self):
    self.assertEqual(set(controls.CONTROLS), {"R1", "R2"})
    self.assertEqual(len({d.lower() for v in controls.CONTROLS.values() for d in v}), 8)

  @patch("controls.fetch")
  def test_doi_mismatch_fails(self, fetch):
    fetch.return_value = {"message": {"DOI": "other"}}
    with self.assertRaises(ValueError):
      controls.crossref("example")

  @patch("controls.fetch")
  def test_bad_field_cannot_count_as_zero(self, fetch):
    fetch.return_value = {"esearchresult": {"count": "0", "errorlist": {"fieldsnotfound": ["bad"]}}}
    with self.assertRaises(ValueError):
      controls.search("query[bad]")

  @patch("controls.search")
  def test_unmatched_doi_is_not_a_fragment_miss(self, search):
    search.side_effect = [{"count": "100", "querytranslation": "translated"}, {"count": "0"}]
    result = controls.pubmed({"a": [], "b": ["123"]}, "terms")
    self.assertEqual(result["control_hits"], {"b": False})
    self.assertEqual(result["total"], 100)
    search.assert_called_with("(terms) AND (123[uid])")
