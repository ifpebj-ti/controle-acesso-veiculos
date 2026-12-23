"""Offline tests for the DNS-01 renewal tooling (Issue #509).

Fictitious certificates are generated at runtime with the openssl CLI so no
private key is versioned. OCI CLI and lego calls go to a fake runner.
"""

from __future__ import annotations

import datetime as dt
import importlib.util
import io
import json
import os
import shutil
import subprocess
import sys
import tempfile
import unittest
from contextlib import redirect_stderr
from pathlib import Path

TLS_DIR = Path(__file__).resolve().parents[2] / "tls"
_spec = importlib.util.spec_from_file_location("renew_certificate", TLS_DIR / "renew_certificate.py")
rc = importlib.util.module_from_spec(_spec)
assert _spec.loader is not None
sys.modules["renew_certificate"] = rc  # dataclasses resolve annotations through sys.modules
_spec.loader.exec_module(rc)

OPENSSL = shutil.which("openssl")
LISTENER = "ocid1.certificate.oc1.sa-saopaulo-1.amaaaaaalistenerfixture000000000001"
LAB = "ocid1.certificate.oc1.sa-saopaulo-1.amaaaaaalabfixture00000000000000002"
COMPARTMENT = "ocid1.compartment.oc1..aaaaaaaacompartmentfixture0000000003"
NOW = dt.datetime(2027, 1, 1, 12, 0, tzinfo=dt.timezone.utc)


def make_config(root: Path, server: str = "staging", **overrides) -> rc.Config:
    values = {
        "domain": "lab.invalid",
        "email": "operador@exemplo.invalid",
        "acme_server": server,
        "certificate_ocid": LISTENER,
        "compartment_ocid": COMPARTMENT,
        "state_dir": root / "state",
        "publish_metric": True,
        "activation_timeout": 60,
    }
    values.update(overrides)
    return rc.Config(**values)


def version_list(*versions: tuple[int, list[str], str, str]) -> str:
    items = [
        {"version-number": number, "stages": stages, "serial-number": serial,
         "validity": {"time-of-validity-not-before": "2026-01-01T00:00:00+00:00",
                      "time-of-validity-not-after": not_after}}
        for number, stages, not_after, serial in versions
    ]
    return json.dumps({"data": {"items": items}})


class FakeRunner(rc.Runner):
    """Records calls; openssl runs for real, oci/lego get scripted answers."""

    def __init__(self) -> None:
        self.calls: list[tuple[list[str], dict | None]] = []
        self.version_answers: list[str] = []
        self.fail_prefix: tuple[str, ...] | None = None
        self.payload_seen: dict | None = None
        self.payload_path: Path | None = None
        self.key_algorithm = "RSA2048"

    def run(self, args, env=None, timeout=600):
        self.calls.append((list(args), env))
        if args[0] == "openssl":
            return subprocess.run([OPENSSL, *args[1:]], capture_output=True, text=True, check=False)
        if self.fail_prefix and tuple(args[: len(self.fail_prefix)]) == self.fail_prefix:
            return subprocess.CompletedProcess(args, 1, "", f"ServiceError {LISTENER} operador@exemplo.invalid")
        if args[:4] == ["oci", "certs-mgmt", "certificate", "get"]:
            return subprocess.CompletedProcess(args, 0, json.dumps({"data": {"key-algorithm": self.key_algorithm}}), "")
        if args[:4] == ["oci", "certs-mgmt", "certificate-version", "list"]:
            return subprocess.CompletedProcess(args, 0, self.version_answers.pop(0), "")
        if "update-certificate-by-importing-config-details" in args:
            source = args[args.index("--from-json") + 1].removeprefix("file://")
            self.payload_path = Path(source)
            self.payload_seen = json.loads(self.payload_path.read_text(encoding="utf-8"))
            return subprocess.CompletedProcess(args, 0, "{}", "")
        return subprocess.CompletedProcess(args, 0, "{}", "")

    def commands(self, prefix: str) -> list[list[str]]:
        return [args for args, _ in self.calls if " ".join(args).startswith(prefix)]


@unittest.skipUnless(OPENSSL, "openssl CLI is required to generate fictitious certificates")
class CertificateFixtures(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.tmp = Path(tempfile.mkdtemp(prefix="cav-tls-test-"))
        # Isolate certificate generation from any host OPENSSL_CONF.
        cls.openssl_conf = cls.tmp / "openssl.cnf"
        cls.openssl_conf.write_text("[req]\ndistinguished_name = dn\nprompt = no\n[dn]\n", encoding="utf-8")
        cls.ca = cls._ca("ca", "CAV Lab Root")
        cls.staging_ca = cls._ca("staging-ca", "(STAGING) Fake Lab CA")
        cls.leaf_key = cls._key("leaf")
        cls.other_key = cls._key("other")
        cls.leaf = cls._leaf("leaf", cls.leaf_key, "lab.invalid", cls.ca, "0x1A2B")
        cls.wrong_san = cls._leaf("wrong-san", cls.leaf_key, "other.invalid", cls.ca, "0x1A2C")
        cls.staging_leaf = cls._leaf("staging-leaf", cls.leaf_key, "lab.invalid", cls.staging_ca, "0x1A2D")
        cls.leaf_not_after = rc.inspect_certificate(rc.Runner(), cls.leaf).not_after

    @classmethod
    def tearDownClass(cls) -> None:
        shutil.rmtree(cls.tmp, ignore_errors=True)

    @classmethod
    def _openssl(cls, *args: str) -> None:
        env = {**os.environ, "OPENSSL_CONF": str(cls.openssl_conf)}
        subprocess.run([OPENSSL, *args], check=True, capture_output=True, env=env)

    @classmethod
    def _key(cls, name: str) -> Path:
        path = cls.tmp / f"{name}.key"
        cls._openssl("genpkey", "-algorithm", "RSA", "-pkeyopt", "rsa_keygen_bits:2048", "-out", str(path))
        return path

    @classmethod
    def _ca(cls, name: str, common_name: str) -> tuple[Path, Path]:
        key = cls._key(name)
        cert = cls.tmp / f"{name}.crt"
        cls._openssl("req", "-x509", "-new", "-key", str(key), "-days", "3650", "-subj", f"/CN={common_name}",
                     "-out", str(cert))
        return cert, key

    @classmethod
    def _leaf(cls, name: str, key: Path, san: str, ca: tuple[Path, Path], serial: str) -> Path:
        csr = cls.tmp / f"{name}.csr"
        ext = cls.tmp / f"{name}.ext"
        cert = cls.tmp / f"{name}.crt"
        ext.write_text(f"subjectAltName=DNS:{san}\n", encoding="utf-8")
        cls._openssl("req", "-new", "-key", str(key), "-subj", f"/CN={san}", "-out", str(csr))
        cls._openssl("x509", "-req", "-in", str(csr), "-CA", str(ca[0]), "-CAkey", str(ca[1]), "-set_serial", serial,
                     "-days", "3000", "-extfile", str(ext), "-out", str(cert))
        return cert

    def stage_issued(self, root: Path, config: rc.Config, leaf: Path, ca: tuple[Path, Path], key: Path) -> None:
        bundle = rc.issued_bundle(config)
        bundle.parent.mkdir(parents=True, exist_ok=True)
        bundle.write_text(leaf.read_text() + ca[0].read_text(), encoding="utf-8")
        bundle.with_suffix(".key").write_text(key.read_text(), encoding="utf-8")


class ValidationTests(CertificateFixtures):
    def files(self, leaf: Path, key: Path, ca: tuple[Path, Path] | None = None) -> rc.IssuedFiles:
        return rc.IssuedFiles(leaf=leaf, chain=(ca or self.ca)[0], key=key)

    def test_accepts_matching_certificate(self) -> None:
        info = rc.validate_issued(rc.Runner(), self.files(self.leaf, self.leaf_key), "lab.invalid", NOW)
        self.assertEqual(info.serial, "1A2B")
        self.assertEqual(info.sans, frozenset({"lab.invalid"}))

    def test_rejects_key_mismatch(self) -> None:
        with self.assertRaises(rc.RenewalError) as caught:
            rc.validate_issued(rc.Runner(), self.files(self.leaf, self.other_key), "lab.invalid", NOW)
        self.assertEqual(caught.exception.code, rc.EXIT_VALIDATION)
        self.assertIn("chave privada", str(caught.exception))

    def test_rejects_san_mismatch(self) -> None:
        with self.assertRaises(rc.RenewalError) as caught:
            rc.validate_issued(rc.Runner(), self.files(self.wrong_san, self.leaf_key), "lab.invalid", NOW)
        self.assertIn("SAN", str(caught.exception))

    def test_rejects_certificate_expiring_before_current_version(self) -> None:
        later = self.leaf_not_after + dt.timedelta(days=1)
        with self.assertRaises(rc.RenewalError) as caught:
            rc.validate_issued(rc.Runner(), self.files(self.leaf, self.leaf_key), "lab.invalid", later)
        self.assertIn("não vence depois", str(caught.exception))

    def test_rejects_chain_from_another_issuer(self) -> None:
        with self.assertRaises(rc.RenewalError) as caught:
            rc.validate_issued(rc.Runner(), self.files(self.leaf, self.leaf_key, self.staging_ca), "lab.invalid", NOW)
        self.assertIn("cadeia", str(caught.exception))

    def test_split_bundle_requires_chain(self) -> None:
        with tempfile.TemporaryDirectory() as work:
            lonely = Path(work) / "lab.invalid.crt"
            lonely.write_text(self.leaf.read_text(), encoding="utf-8")
            with self.assertRaises(rc.RenewalError):
                rc.split_bundle(lonely, Path(work))


class ImportPolicyTests(CertificateFixtures):
    def setUp(self) -> None:
        self.root = Path(tempfile.mkdtemp(prefix="cav-tls-run-"))
        self.out: list[str] = []

    def tearDown(self) -> None:
        shutil.rmtree(self.root, ignore_errors=True)

    def context(self, config: rc.Config, runner: FakeRunner, public_serial: str = "1A2B") -> rc.Context:
        leaf_der = rc.ssl.PEM_cert_to_DER_cert(self.leaf.read_text())
        return rc.Context(config=config, runner=runner, now=NOW, fetch_public=lambda domain: leaf_der,
                          sleep=lambda seconds: None, out=self.out.append)

    def test_oci_decimal_serial_matches_public_hex(self) -> None:
        # Regression: the OCI API returns serial-number in decimal (0x1A2B == 6699), so
        # check always reported a different endpoint and rollback waited for a serial
        # that could never match.
        self.assertEqual(rc.normalize_oci_serial("6699"), "1A2B")
        self.assertEqual(rc.normalize_oci_serial("1A:2B"), "1A2B")
        self.assertEqual(rc.normalize_oci_serial("1a 2b"), "1A2B")
        self.assertEqual(rc.normalize_oci_serial("461635811116424786185185891055299719546509"),
                         "54CA02F33FBD27525D1445D646061E7468D")
        config = make_config(self.root, "production")
        runner = FakeRunner()
        runner.version_answers = [version_list((1, ["CURRENT"], self.leaf_not_after.isoformat(), "6699"))]
        rc.cmd_check(self.context(config, runner))
        self.assertIn("serial igual ao CURRENT: sim", "\n".join(self.out))

    def test_rollback_waits_for_decimal_serial_from_oci(self) -> None:
        config = make_config(self.root, "production")
        runner = FakeRunner()
        runner.version_answers = [version_list(
            (1, ["PREVIOUS"], self.leaf_not_after.isoformat(), "6699"),
            (2, ["CURRENT", "LATEST"], self.leaf_not_after.isoformat(), "4660"))]
        self.assertEqual(rc.cmd_rollback(self.context(config, runner), 1, None), rc.EXIT_OK)
        self.assertIn("endpoint público apresenta a nova versão", "\n".join(self.out))

    def test_staging_import_into_listener_is_refused(self) -> None:
        config = make_config(self.root, "staging")
        self.stage_issued(self.root, config, self.leaf, self.ca, self.leaf_key)
        runner = FakeRunner()
        runner.version_answers = [version_list((1, ["CURRENT", "LATEST"], "2027-01-24T00:00:00+00:00", "03:99"))]
        with self.assertRaises(rc.RenewalError) as caught:
            rc.cmd_import(self.context(config, runner), None)
        self.assertEqual(caught.exception.code, rc.EXIT_POLICY)
        self.assertEqual(runner.commands("oci certs-mgmt certificate update"), [])

    def test_staging_issuer_into_listener_is_refused_even_in_production_mode(self) -> None:
        config = make_config(self.root, "production")
        self.stage_issued(self.root, config, self.staging_leaf, self.staging_ca, self.leaf_key)
        runner = FakeRunner()
        runner.version_answers = [version_list((1, ["CURRENT"], "2027-01-24T00:00:00+00:00", "03:99"))]
        with self.assertRaises(rc.RenewalError) as caught:
            rc.cmd_import(self.context(config, runner), None)
        self.assertEqual(caught.exception.code, rc.EXIT_POLICY)

    def test_staging_import_into_lab_certificate_uses_json_file_and_cleans_up(self) -> None:
        config = make_config(self.root, "staging")
        self.stage_issued(self.root, config, self.leaf, self.ca, self.leaf_key)
        runner = FakeRunner()
        runner.version_answers = [
            version_list((1, ["CURRENT"], "2027-01-24T00:00:00+00:00", "03:99")),
            version_list((1, ["PREVIOUS"], "2027-01-24T00:00:00+00:00", "03:99"),
                         (2, ["CURRENT", "LATEST"], self.leaf_not_after.isoformat(), "1A:2B")),
        ]
        code = rc.cmd_import(self.context(config, runner), LAB)
        self.assertEqual(code, rc.EXIT_OK)
        imports = runner.commands("oci certs-mgmt certificate update-certificate-by-importing-config-details")
        self.assertEqual(len(imports), 1)
        argv = " ".join(imports[0])
        self.assertNotIn("BEGIN", argv)
        self.assertIn("--auth instance_principal", argv)
        self.assertEqual(runner.payload_seen["certificateId"], LAB)
        self.assertEqual(runner.payload_seen["stage"], "CURRENT")
        self.assertEqual(runner.payload_seen["certificatePem"].count("BEGIN CERTIFICATE"), 1)
        self.assertGreaterEqual(runner.payload_seen["certChainPem"].count("BEGIN CERTIFICATE"), 1)
        self.assertFalse(runner.payload_path.exists())
        self.assertFalse(runner.payload_path.parent.exists())
        joined = "\n".join(self.out)
        self.assertIn("rollback --to-version 1", joined)
        self.assertNotIn("ocid1", joined)

    def test_production_import_into_listener_waits_for_public_serial(self) -> None:
        config = make_config(self.root, "production")
        self.stage_issued(self.root, config, self.leaf, self.ca, self.leaf_key)
        runner = FakeRunner()
        runner.version_answers = [
            version_list((1, ["CURRENT"], "2027-01-24T00:00:00+00:00", "03:99")),
            version_list((2, ["CURRENT"], self.leaf_not_after.isoformat(), "1A:2B")),
        ]
        self.assertEqual(rc.cmd_import(self.context(config, runner), None), rc.EXIT_OK)
        self.assertTrue(any("nova versão" in line for line in self.out))
        self.assertEqual(len(runner.commands("oci monitoring metric-data post")), 1)


    def test_import_rejected_by_oci_fails_instead_of_reporting_success(self) -> None:
        # Regression: on the VM, OCI marked the imported version FAILED (untrusted staging chain)
        # and the script still printed success with the old version as CURRENT.
        config = make_config(self.root, "staging")
        self.stage_issued(self.root, config, self.leaf, self.ca, self.leaf_key)
        runner = FakeRunner()
        runner.version_answers = [
            version_list((1, ["CURRENT", "LATEST"], "2026-01-24T00:00:00+00:00", "03:99")),
            version_list((1, ["CURRENT"], "2026-01-24T00:00:00+00:00", "03:99"),
                         (2, ["LATEST", "FAILED"], self.leaf_not_after.isoformat(), "1A:2B")),
        ]
        with self.assertRaises(rc.RenewalError) as caught:
            rc.cmd_import(self.context(config, runner), LAB)
        self.assertEqual(caught.exception.code, rc.EXIT_EXTERNAL)

    def test_import_refuses_key_algorithm_different_from_target(self) -> None:
        # Regression: the listener certificate is ECDSA_P256 and an RSA2048 issuance was
        # rejected by OCI only after the import, as a FAILED version.
        config = make_config(self.root, "production")
        self.stage_issued(self.root, config, self.leaf, self.ca, self.leaf_key)
        runner = FakeRunner()
        runner.key_algorithm = "ECDSA_P256"
        with self.assertRaises(rc.RenewalError) as caught:
            rc.cmd_import(self.context(config, runner), None)
        self.assertEqual(caught.exception.code, rc.EXIT_VALIDATION)
        self.assertIn("ECDSA_P256", str(caught.exception))
        self.assertEqual(runner.commands("oci certs-mgmt certificate update"), [])

    def test_import_waits_while_new_version_is_pending(self) -> None:
        config = make_config(self.root, "production")
        self.stage_issued(self.root, config, self.leaf, self.ca, self.leaf_key)
        runner = FakeRunner()
        runner.version_answers = [
            version_list((1, ["CURRENT"], "2027-01-24T00:00:00+00:00", "03:99")),
            version_list((1, ["CURRENT"], "2027-01-24T00:00:00+00:00", "03:99"),
                         (2, ["PENDING", "LATEST"], self.leaf_not_after.isoformat(), "1A:2B")),
            version_list((1, ["PREVIOUS"], "2027-01-24T00:00:00+00:00", "03:99"),
                         (2, ["CURRENT", "LATEST"], self.leaf_not_after.isoformat(), "1A:2B")),
        ]
        self.assertEqual(rc.cmd_import(self.context(config, runner), None), rc.EXIT_OK)
        self.assertIn("nova versão CURRENT: 2", "\n".join(self.out))

class WindowAndCommandTests(unittest.TestCase):
    def setUp(self) -> None:
        self.root = Path(tempfile.mkdtemp(prefix="cav-tls-window-"))
        self.out: list[str] = []

    def tearDown(self) -> None:
        shutil.rmtree(self.root, ignore_errors=True)

    def ctx(self, config: rc.Config, runner: FakeRunner) -> rc.Context:
        return rc.Context(config=config, runner=runner, now=NOW, fetch_public=lambda d: b"", sleep=lambda s: None,
                          out=self.out.append)

    def test_window_boundaries(self) -> None:
        self.assertTrue(rc.renewal_due(30, 30))
        self.assertTrue(rc.renewal_due(0, 30))
        self.assertFalse(rc.renewal_due(31, 30))

    def test_renew_outside_window_does_not_call_lego(self) -> None:
        runner = FakeRunner()
        runner.version_answers = [version_list((1, ["CURRENT"], "2027-03-01T00:00:00+00:00", "01"))]
        self.assertEqual(rc.cmd_renew(self.ctx(make_config(self.root), runner), False, None), rc.EXIT_OK)
        self.assertFalse(any(args[0].endswith("lego") for args, _ in runner.calls))
        self.assertTrue(any("não necessária" in line for line in self.out))

    def test_renew_inside_window_runs_lego_with_instance_principal(self) -> None:
        runner = FakeRunner()
        runner.version_answers = [version_list((1, ["CURRENT"], "2027-01-20T00:00:00+00:00", "01"))]
        config = make_config(self.root, "staging")
        self.assertEqual(rc.cmd_renew(self.ctx(config, runner), False, None), rc.EXIT_OK)
        lego = [(args, env) for args, env in runner.calls if args[0].endswith("lego")]
        self.assertEqual(len(lego), 1)
        args, env = lego[0]
        self.assertEqual(args[1], "run")
        self.assertIn(rc.ACME_SERVERS["staging"], args)
        self.assertIn("oraclecloud", args)
        self.assertNotIn("--renew-force", args)
        # Regression: early TXT lookups cached NODATA (VCN resolver and CA) during the VM rehearsal.
        self.assertEqual(args[args.index("--dns.propagation.wait") + 1], "120s")
        self.assertEqual(env["OCI_AUTH_TYPE"], "instance_principal")
        self.assertTrue(str(config.lego_state).endswith("staging"))

    def test_force_adds_renew_force(self) -> None:
        self.assertIn("--renew-force", rc.lego_command(make_config(self.root), True))

    def test_rollback_command_composition(self) -> None:
        command = rc.rollback_command(LISTENER, 1)
        self.assertEqual(command[:4], ["oci", "certs-mgmt", "certificate", "update"])
        self.assertEqual(command[command.index("--current-version-number") + 1], "1")
        self.assertEqual(command[command.index("--auth") + 1], "instance_principal")

    def test_rollback_refuses_unknown_and_expired_versions(self) -> None:
        runner = FakeRunner()
        runner.version_answers = [
            version_list((1, ["DEPRECATED"], "2026-12-01T00:00:00+00:00", "01"),
                         (2, ["CURRENT"], "2027-03-01T00:00:00+00:00", "02")),
            version_list((1, ["DEPRECATED"], "2026-12-01T00:00:00+00:00", "01"),
                         (2, ["CURRENT"], "2027-03-01T00:00:00+00:00", "02")),
        ]
        ctx = self.ctx(make_config(self.root), runner)
        with self.assertRaises(rc.RenewalError) as unknown:
            rc.cmd_rollback(ctx, 9, None)
        self.assertEqual(unknown.exception.code, rc.EXIT_CONFIG)
        with self.assertRaises(rc.RenewalError) as expired:
            rc.cmd_rollback(ctx, 1, None)
        self.assertEqual(expired.exception.code, rc.EXIT_POLICY)
        self.assertEqual(runner.commands("oci certs-mgmt certificate update"), [])

    def test_metric_payload(self) -> None:
        payload = rc.metric_payload(make_config(self.root), "days_remaining", 12, NOW)[0]
        self.assertEqual(payload["namespace"], "cav_tls")
        self.assertEqual(payload["dimensions"], {"domain": "lab.invalid"})
        self.assertEqual(payload["datapoints"][0]["value"], 12.0)


class SanitizationAndConfigTests(unittest.TestCase):
    def test_sanitize_masks_ocids_emails_and_pem(self) -> None:
        text = f"{LISTENER} operador@exemplo.invalid -----BEGIN PRIVATE KEY-----\nabc\n-----END PRIVATE KEY-----"
        cleaned = rc.sanitize(text)
        self.assertNotIn(LISTENER, cleaned)
        self.assertNotIn("operador@", cleaned)
        self.assertNotIn("abc", cleaned)
        self.assertIn("ocid1…", cleaned)

    def test_failed_command_message_is_sanitized(self) -> None:
        runner = FakeRunner()
        runner.fail_prefix = ("oci", "certs-mgmt")
        with self.assertRaises(rc.RenewalError) as caught:
            rc.list_versions(runner, LISTENER)
        self.assertEqual(caught.exception.code, rc.EXIT_EXTERNAL)
        self.assertNotIn(LISTENER, str(caught.exception))
        self.assertNotIn("operador@", str(caught.exception))

    def base_values(self) -> dict[str, str]:
        return {
            "CAV_TLS_DOMAIN": "dat.ernandescosta.me",
            "CAV_TLS_EMAIL": "operador@exemplo.invalid",
            "CAV_TLS_ACME_SERVER": "staging",
            "CAV_TLS_CERTIFICATE_OCID": LISTENER,
            "CAV_TLS_COMPARTMENT_OCID": COMPARTMENT,
        }

    def test_config_defaults_and_placeholders(self) -> None:
        config = rc.build_config(self.base_values())
        self.assertEqual(config.renew_days, 30)
        self.assertFalse(config.auto_import)
        values = self.base_values() | {"CAV_TLS_CERTIFICATE_OCID": "<ocid-do-certificado-do-listener>"}
        with self.assertRaises(rc.RenewalError):
            rc.build_config(values)
        with self.assertRaises(rc.RenewalError):
            rc.build_config(self.base_values() | {"CAV_TLS_ACME_SERVER": "other"})
        with self.assertRaises(rc.RenewalError):
            rc.build_config(self.base_values() | {"CAV_TLS_RENEW_DAYS": "90"})

    def test_example_environment_parses_but_requires_real_values(self) -> None:
        values = rc.parse_env_file((TLS_DIR / "environment.example").read_text(encoding="utf-8"))
        self.assertEqual(values["CAV_TLS_ACME_SERVER"], "staging")
        with self.assertRaises(rc.RenewalError):
            rc.build_config(values)

    def test_main_reports_missing_env_file_without_traceback(self) -> None:
        stderr = io.StringIO()
        with redirect_stderr(stderr):
            code = rc.main(["--env-file", "/nonexistent/cav-tls-env", "check"])
        self.assertEqual(code, rc.EXIT_CONFIG)
        self.assertIn("erro:", stderr.getvalue())


class InstallerContractTests(unittest.TestCase):
    def test_installer_pins_version_and_checksum(self) -> None:
        text = (TLS_DIR / "install_lego.sh").read_text(encoding="utf-8")
        self.assertIn('readonly LEGO_VERSION="5.9.0"', text)
        self.assertRegex(text, r'readonly LEGO_SHA256="[0-9a-f]{64}"')
        self.assertIn("sha256sum --check", text)

    def test_systemd_unit_is_hardened(self) -> None:
        unit = (TLS_DIR / "systemd" / "cav-tls-renewal.service").read_text(encoding="utf-8")
        for directive in ("NoNewPrivileges=true", "PrivateTmp=true", "ProtectSystem=strict",
                          "ReadWritePaths=/var/lib/cav-tls-renewal", "StateDirectoryMode=0700"):
            self.assertIn(directive, unit)
        path_lines = [line for line in unit.splitlines() if line.startswith("Environment=PATH=")]
        self.assertEqual(len(path_lines), 1, "systemd does not inherit the interactive PATH")
        self.assertIn("/opt/cav-protected-backup/bin", path_lines[0].split("=", 2)[2].split(":"))
        timer = (TLS_DIR / "systemd" / "cav-tls-renewal.timer").read_text(encoding="utf-8")
        self.assertIn("RandomizedDelaySec=", timer)


if __name__ == "__main__":
    unittest.main()
