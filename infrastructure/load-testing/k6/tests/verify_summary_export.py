"""Verify the baseline JSON percentiles against a network-isolated fixture."""

import json
import subprocess
import tempfile
import uuid
from pathlib import Path

FIXTURE = (
    "ghcr.io/ifpebj-ti/controle-acesso-veiculos-frontend@"
    "sha256:bde090ec0682ef91dfb94196071274e683b7c8c4c18d7e79a80229e4e019fa3d"
)
K6_IMAGE = (
    "grafana/k6:2.3.0@"
    "sha256:2dd4756ec6e14e62778916e1eb850108e4b499304c02df56760fa0bdb0fba0b8"
)
CONFIG = """pid /tmp/k6-fixture-nginx.pid;
events {}
http {
  server {
    listen 127.0.0.1:8080;
    default_type application/json;
    location / { return 200 '{}'; }
  }
}
"""


def docker(*args):
    return subprocess.run(
        ["docker", *args], check=True, capture_output=True, text=True, timeout=120
    ).stdout


def main():
    name = "cav-k6-summary-" + uuid.uuid4().hex[:12]
    script = Path(__file__).resolve().parents[1] / "baseline.js"
    with tempfile.TemporaryDirectory() as temp:
        config = Path(temp) / "nginx.conf"
        config.write_text(CONFIG, encoding="utf-8")
        docker("run", "--detach", "--rm", "--name", name, "--network", "none",
               "--mount", f"type=bind,source={config},target=/fixture.conf,readonly",
               "--entrypoint", "nginx", FIXTURE, "-c", "/fixture.conf", "-g", "daemon off;")
        try:
            docker("exec", name, "sh", "-ec",
                   "for attempt in 1 2 3 4 5; do wget -q -O /dev/null "
                   "http://127.0.0.1:8080/health/ready && exit 0; sleep 1; done; exit 1")
            stdout = docker(
                "run", "--rm", "--network", f"container:{name}",
                "--mount", f"type=bind,source={script},target=/baseline.js,readonly",
                "-e", "K6_API_BASE_URL=http://127.0.0.1:8080/api",
                "-e", "K6_ACCESS_TOKEN=fictitious-local-fixture",
                "-e", "K6_SUMMARY_PATH=/dev/null", K6_IMAGE,
                "run", "--quiet", "--no-color", "--iterations", "1", "/baseline.js",
            )
            start = stdout.index('{\n  "generatedAtUtc"')
            summary, _ = json.JSONDecoder().raw_decode(stdout[start:])
            for metric in ("http_req_duration", "open_access_duration", "daily_summary_duration"):
                for percentile in ("p(50)", "p(95)", "p(99)"):
                    value = summary["metrics"][metric]["values"].get(percentile)
                    if type(value) not in (int, float) or value < 0:
                        raise RuntimeError(f"Missing or invalid {metric} {percentile}")
            print("All three duration metrics exported p50, p95 and p99.")
        finally:
            docker("stop", name)


if __name__ == "__main__":
    main()
