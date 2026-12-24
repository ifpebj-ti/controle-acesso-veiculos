"""Recheck known controls only. Run manually with Python 3.11 or newer."""

from datetime import datetime, timezone
import json
from time import sleep
from urllib.parse import urlencode
from urllib.request import Request, urlopen

CONTROLS = {
  "R1": [
    "10.1016/j.measurement.2015.03.039", "10.1109/IJCNN.2018.8489629",
    "10.5220/0010846800003124", "10.1038/s41598-026-47210-5",
  ],
  "R2": [
    "10.1016/j.acra.2004.05.012", "10.1148/radiol.222176",
    "10.1145/3449287", "10.1145/3579605",
  ],
}
FRAGMENT = ('("automation bias"[Title/Abstract] OR "incorrect advice"[Title/Abstract]) '
            'AND (performance[Title/Abstract] OR mammography[Title/Abstract])')
EXPANDED = ('(' + FRAGMENT + ') OR ("computer-aided detection"[Title/Abstract] '
            'AND incorrect[Title/Abstract] AND mammography[Title/Abstract])')


def fetch(url):
  sleep(0.5)
  request = Request(url, headers={"User-Agent": "DAT-review-control-pilot/0.6"})
  with urlopen(request, timeout=20) as response:
    return json.load(response)


def crossref(doi):
  work = fetch("https://api.crossref.org/works/" + doi)["message"]
  if work["DOI"].lower() != doi.lower():
    raise ValueError("Unexpected DOI for " + doi)
  return {
    "doi": doi, "first_author": work["author"][0]["family"],
    "year": work["published"]["date-parts"][0][0],
    "title": work["title"][0].strip().rstrip(":").strip(),
  }


def search(term):
  params = urlencode({"db": "pubmed", "term": term, "retmode": "json", "retmax": 10})
  result = fetch("https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi?" + params)["esearchresult"]
  errors = result.get("errorlist", {})
  if errors.get("fieldsnotfound") or result.get("ERROR") or (
      errors.get("phrasesnotfound") and not term.endswith("[doi]")):
    raise ValueError("Review PubMed translation for " + term)
  return result


def pubmed(indexed, fragment):
  result = search(fragment)
  hits = {}
  for doi, pmids in indexed.items():
    if pmids:
      clause = " OR ".join(pmid + "[uid]" for pmid in pmids)
      hits[doi] = int(search(f"({fragment}) AND ({clause})")["count"]) > 0
  return {"query": fragment, "translated": result["querytranslation"],
          "total": int(result["count"]), "control_hits": hits}


def run():
  report = {"started_utc": datetime.now(timezone.utc).isoformat(), "pilot_only": True}
  report["crossref"] = {key: [crossref(d) for d in values] for key, values in CONTROLS.items()}
  dois = [item["doi"].lower() for rows in report["crossref"].values() for item in rows]
  report["duplicate_control_dois"] = len(dois) - len(set(dois))
  indexed = {}
  report["doi_diagnostics"] = {}
  for doi in CONTROLS["R2"]:
    result = search(doi + "[doi]")
    if len(result["idlist"]) != int(result["count"]):
      raise ValueError("Incomplete control IDs")
    indexed[doi] = result["idlist"]
    if result.get("errorlist"):
      report["doi_diagnostics"][doi] = result["errorlist"]
  report["pubmed_doi_matches"] = indexed
  report["pubmed_r2"] = [pubmed(indexed, query) for query in (FRAGMENT, EXPANDED)]
  return report


if __name__ == "__main__":
  print(json.dumps(run(), ensure_ascii=False, indent=2))
