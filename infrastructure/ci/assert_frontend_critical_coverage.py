"""Enforce the documented frontend coverage floor for each critical family."""

import argparse
import json
from pathlib import Path

FAMILIES = {
    "Authentication and session": (
        ("authentication",),
        ("pages/LoginPage.tsx", "pages/PasswordChangePage.tsx",
         "services/api.ts", "routes/loginDestination.ts"),
    ),
    "Authorization and accounts": (
        ("user-accounts",),
        ("pages/AdminPage.tsx", "routes/ProfileRoute.tsx", "routes/ProtectedRoute.tsx"),
    ),
    "Access and history": (
        ("access-records", "operational-summary", "vehicle-plates"),
        ("pages/NewAccessPage.tsx", "pages/OpenAccessPage.tsx",
         "pages/HistoryPage.tsx", "pages/DashboardPage.tsx"),
    ),
    "Fleet and drivers": (
        ("institutional-drivers", "institutional-usages", "institutional-vehicles"),
        ("pages/FleetPage.tsx", "pages/InstitutionalDriversPage.tsx",
         "pages/InstitutionalUsagesPage.tsx"),
    ),
    "Registration and events": (
        ("person-preregistration", "event-authorizations"),
        ("pages/CampusDriversPage.tsx", "pages/EventsPage.tsx"),
    ),
    "Reports and audit": (
        ("administrative-reports", "audit-trail"),
        ("pages/ReportsPage.tsx", "pages/AuditPage.tsx"),
    ),
}
METRICS = ("lines", "branches")


def measure(report):
    files = {}
    for filename, metrics in report.items():
        if filename == "total":
            continue
        filename = filename.replace("\\", "/")
        if "/src/" in filename:
            filename = filename.rsplit("/src/", 1)[1]
        else:
            filename = filename.removeprefix("src/")
        if filename in files:
            raise ValueError(f"Duplicate coverage entry: {filename}")
        files[filename] = metrics

    results = {}
    for name, (folders, entries) in FAMILIES.items():
        selected = list(entries)
        for folder in folders:
            matches = [filename for filename in files
                       if filename.startswith(f"features/{folder}/")]
            if not matches:
                raise ValueError(f"Missing coverage for features/{folder}/")
            selected.extend(matches)
        results[name] = {}
        for metric in METRICS:
            covered = total = 0
            for filename in selected:
                if filename not in files:
                    raise ValueError(f"Missing coverage for {filename}")
                counts = files[filename][metric]
                numerator = counts["covered"]
                denominator = counts["total"]
                if not (type(numerator) is int and type(denominator) is int
                        and 0 <= numerator <= denominator):
                    raise ValueError(f"Invalid {metric} counts for {filename}")
                covered += numerator
                total += denominator
            if total == 0:
                raise ValueError(f"Empty {metric} coverage for {name}")
            results[name][metric] = covered, total
    return results


def passes(results):
    return all(covered * 100 >= total * 90
               for family in results.values() for covered, total in family.values())


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("report", type=Path)
    args = parser.parse_args()
    try:
        results = measure(json.loads(args.report.read_text(encoding="utf-8")))
    except (OSError, KeyError, TypeError, ValueError) as error:
        parser.exit(1, f"Invalid critical coverage report: {error}\n")
    for name, family in results.items():
        scores = ", ".join(f"{metric} {covered}/{total} ({covered / total:.2%})"
                           for metric, (covered, total) in family.items())
        print(f"{name}: {scores}")
    if not passes(results):
        parser.exit(1, "Critical coverage must reach 90% in lines and branches for every family.\n")


if __name__ == "__main__":
    main()
