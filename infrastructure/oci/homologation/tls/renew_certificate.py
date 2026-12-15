#!/usr/bin/env python3
"""DNS-01 renewal of the homologation TLS certificate into OCI Certificates (Issue #509).

The private VM runs lego with the OCI DNS provider and instance principal, then
imports the new certificate as a new CURRENT version of the OCI Certificates
resource used by the Load Balancer listener. Rollback makes an earlier version
CURRENT again. The script never prints PEM content, private keys, OCIDs or
e-mail addresses.

Exit codes:
  0  success, or nothing to do
  1  check: renewal window reached or public endpoint differs from OCI CURRENT
  2  configuration error
  3  validation refused the certificate
  4  external command failed (lego, OCI CLI, openssl, TLS connection)
  5  refused by policy (for example, staging certificate into the listener)
"""

from __future__ import annotations

import argparse
import datetime as dt
import json
import os
import re
import shutil
import socket
import ssl
import stat
import subprocess
import sys
import tempfile
import time
from dataclasses import dataclass, field
from pathlib import Path

EXIT_OK = 0
EXIT_ATTENTION = 1
EXIT_CONFIG = 2
EXIT_VALIDATION = 3
EXIT_EXTERNAL = 4
EXIT_POLICY = 5

DEFAULT_ENV_FILE = "/etc/cav-tls-renewal/environment"
ACME_SERVERS = {
    "production": "https://acme-v02.api.letsencrypt.org/directory",
    "staging": "https://acme-staging-v02.api.letsencrypt.org/directory",
}
DNS_PROPAGATION_WAIT = "120s"
# lego --key-type -> OCI Certificates key-algorithm. OCI refuses a new version whose algorithm
# differs from the certificate's ("new key algorithm does not match the existing key algorithm").
OCI_KEY_ALGORITHMS = {
    "RSA2048": "RSA2048",
    "RSA3072": "RSA3072",
    "RSA4096": "RSA4096",
    "EC256": "ECDSA_P256",
    "EC384": "ECDSA_P384",
}
STAGING_ISSUER_MARKERS = ("staging", "fake", "(staging)", "pebble")
DOMAIN_PATTERN = re.compile(r"^(?=.{4,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$")
OCID_PATTERN = re.compile(r"ocid1\.[a-z0-9]+\.[a-z0-9-]*\.[a-z0-9-]*\.[a-z0-9]+", re.IGNORECASE)
EMAIL_PATTERN = re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}")
PEM_PATTERN = re.compile(r"-----BEGIN [A-Z ]+-----.*?-----END [A-Z ]+-----", re.DOTALL)
CERT_BLOCK = re.compile(r"-----BEGIN CERTIFICATE-----.*?-----END CERTIFICATE-----\s*", re.DOTALL)


class RenewalError(Exception):
    """A sanitized, publishable failure with an exit code."""

    def __init__(self, message: str, code: int) -> None:
        super().__init__(message)
        self.code = code


def normalize_serial(value: str) -> str:
    return value.replace(":", "").strip().upper().lstrip("0") or "0"


def normalize_oci_serial(value: str) -> str:
    """OCI Certificates returns serial-number as a decimal integer; openssl prints hex.

    Octet notation (with ':' or spaces) or any hex letter is kept as hex; a plain
    run of digits is the decimal form observed on the API and is converted.
    """
    text = value.strip()
    if text.isdigit() and not any(separator in value for separator in (":", " ")):
        return format(int(text), "X")
    return normalize_serial(text.replace(" ", ""))


def mask_ocid(value: str) -> str:
    return f"ocid1…{value[-6:]}" if value else ""


def sanitize(text: str) -> str:
    text = PEM_PATTERN.sub("<pem omitido>", text)
    text = OCID_PATTERN.sub(lambda match: mask_ocid(match.group(0)), text)
    return EMAIL_PATTERN.sub("<email omitido>", text)


# --------------------------------------------------------------------------- configuration


@dataclass(frozen=True)
class Config:
    domain: str
    email: str
    acme_server: str
    certificate_ocid: str
    compartment_ocid: str
    renew_days: int = 30
    state_dir: Path = Path("/var/lib/cav-tls-renewal")
    lego_path: str = "/usr/local/bin/lego"
    key_type: str = "RSA2048"
    auto_import: bool = False
    publish_metric: bool = True
    propagation_timeout: int = 300
    activation_timeout: int = 900

    @property
    def acme_url(self) -> str:
        return ACME_SERVERS[self.acme_server]

    @property
    def lego_state(self) -> Path:
        # Separate lego accounts and certificates per CA, so staging never mixes with production.
        return self.state_dir / self.acme_server


def parse_env_file(text: str) -> dict[str, str]:
    values: dict[str, str] = {}
    for number, raw in enumerate(text.splitlines(), start=1):
        line = raw.strip()
        if not line or line.startswith("#"):
            continue
        key, separator, value = line.partition("=")
        if not separator or not re.fullmatch(r"[A-Z][A-Z0-9_]*", key.strip()):
            raise RenewalError(f"Linha {number} do arquivo de ambiente é inválida.", EXIT_CONFIG)
        values[key.strip()] = value.strip().strip('"').strip("'")
    return values


def check_env_file_permissions(path: Path) -> None:
    info = path.stat()
    if os.name == "posix" and (info.st_uid != 0 or info.st_mode & (stat.S_IRWXG | stat.S_IRWXO)):
        raise RenewalError("O arquivo de ambiente precisa pertencer ao root com modo 0600.", EXIT_CONFIG)


def _bool(value: str, name: str) -> bool:
    if value.lower() in ("1", "true", "yes"):
        return True
    if value.lower() in ("0", "false", "no", ""):
        return False
    raise RenewalError(f"{name} deve ser true ou false.", EXIT_CONFIG)


def build_config(values: dict[str, str]) -> Config:
    def required(name: str) -> str:
        value = values.get(name, "")
        if not value or "<" in value:
            raise RenewalError(f"Defina {name} no arquivo de ambiente.", EXIT_CONFIG)
        return value

    domain = required("CAV_TLS_DOMAIN").lower()
    if not DOMAIN_PATTERN.fullmatch(domain):
        raise RenewalError("CAV_TLS_DOMAIN não é um nome DNS válido.", EXIT_CONFIG)
    email = required("CAV_TLS_EMAIL")
    if not EMAIL_PATTERN.fullmatch(email):
        raise RenewalError("CAV_TLS_EMAIL não é um endereço válido.", EXIT_CONFIG)
    server = values.get("CAV_TLS_ACME_SERVER", "staging")
    if server not in ACME_SERVERS:
        raise RenewalError("CAV_TLS_ACME_SERVER deve ser staging ou production.", EXIT_CONFIG)
    for name in ("CAV_TLS_CERTIFICATE_OCID", "CAV_TLS_COMPARTMENT_OCID"):
        if not OCID_PATTERN.fullmatch(required(name)):
            raise RenewalError(f"{name} não é um OCID válido.", EXIT_CONFIG)
    try:
        renew_days = int(values.get("CAV_TLS_RENEW_DAYS", "30"))
        propagation = int(values.get("CAV_TLS_PROPAGATION_TIMEOUT", "300"))
        activation = int(values.get("CAV_TLS_ACTIVATION_TIMEOUT", "900"))
    except ValueError:
        raise RenewalError("Prazos devem ser números inteiros.", EXIT_CONFIG) from None
    if not 7 <= renew_days <= 60:
        raise RenewalError("CAV_TLS_RENEW_DAYS deve ficar entre 7 e 60.", EXIT_CONFIG)
    key_type = values.get("CAV_TLS_KEY_TYPE", "RSA2048")
    if key_type not in ("RSA2048", "RSA3072", "RSA4096", "EC256", "EC384"):
        raise RenewalError("CAV_TLS_KEY_TYPE não suportado.", EXIT_CONFIG)
    return Config(
        domain=domain,
        email=email,
        acme_server=server,
        certificate_ocid=values["CAV_TLS_CERTIFICATE_OCID"],
        compartment_ocid=values["CAV_TLS_COMPARTMENT_OCID"],
        renew_days=renew_days,
        state_dir=Path(values.get("CAV_TLS_STATE_DIR", "/var/lib/cav-tls-renewal")),
        lego_path=values.get("CAV_TLS_LEGO", "/usr/local/bin/lego"),
        key_type=key_type,
        auto_import=_bool(values.get("CAV_TLS_AUTO_IMPORT", "false"), "CAV_TLS_AUTO_IMPORT"),
        publish_metric=_bool(values.get("CAV_TLS_PUBLISH_METRIC", "true"), "CAV_TLS_PUBLISH_METRIC"),
        propagation_timeout=propagation,
        activation_timeout=activation,
    )


def load_config(path: Path, enforce_permissions: bool = True) -> Config:
    if not path.is_file():
        raise RenewalError("Arquivo de ambiente não encontrado.", EXIT_CONFIG)
    if enforce_permissions:
        check_env_file_permissions(path)
    return build_config(parse_env_file(path.read_text(encoding="utf-8")))


# --------------------------------------------------------------------------- external commands


class Runner:
    """Runs external commands; tests replace it with a fake."""

    def run(self, args: list[str], env: dict[str, str] | None = None, timeout: int = 600) -> subprocess.CompletedProcess:
        merged = None if env is None else {**os.environ, **env}
        try:
            return subprocess.run(args, capture_output=True, text=True, env=merged, timeout=timeout, check=False)
        except FileNotFoundError:
            raise RenewalError(f"Comando ausente: {Path(args[0]).name}.", EXIT_EXTERNAL) from None
        except subprocess.TimeoutExpired:
            raise RenewalError(f"Tempo esgotado em {Path(args[0]).name}.", EXIT_EXTERNAL) from None


def checked(runner: Runner, args: list[str], what: str, env: dict[str, str] | None = None, timeout: int = 600) -> str:
    result = runner.run(args, env=env, timeout=timeout)
    if result.returncode != 0:
        lines = (result.stderr or result.stdout or "").strip().splitlines()
        detail = sanitize(lines[-1]) if lines else ""
        raise RenewalError(f"{what} falhou (código {result.returncode}). {detail}".strip(), EXIT_EXTERNAL)
    return result.stdout


def oci_args(*args: str) -> list[str]:
    return ["oci", *args, "--auth", "instance_principal"]


# --------------------------------------------------------------------------- certificate inspection


@dataclass(frozen=True)
class CertInfo:
    serial: str
    not_after: dt.datetime
    sans: frozenset[str]
    issuer: str
    subject: str

    def days_left(self, now: dt.datetime) -> int:
        return int((self.not_after - now).total_seconds() // 86400)


def parse_openssl_time(value: str) -> dt.datetime:
    return dt.datetime.fromtimestamp(ssl.cert_time_to_seconds(value.strip()), dt.timezone.utc)


def inspect_certificate(runner: Runner, cert_path: Path) -> CertInfo:
    output = checked(
        runner,
        ["openssl", "x509", "-in", str(cert_path), "-noout", "-serial", "-enddate", "-issuer", "-subject",
         "-ext", "subjectAltName", "-nameopt", "RFC2253"],
        "Leitura do certificado",
    )
    fields: dict[str, str] = {}
    sans: set[str] = set()
    for line in output.splitlines():
        stripped = line.strip()
        if stripped.startswith("DNS:"):
            sans.update(part.strip()[4:].lower() for part in stripped.split(",") if part.strip().startswith("DNS:"))
        elif "=" in stripped:
            key, _, value = stripped.partition("=")
            fields[key.strip()] = value.strip()
    if "notAfter" not in fields or "serial" not in fields:
        raise RenewalError("Certificado sem validade ou serial legível.", EXIT_VALIDATION)
    return CertInfo(
        serial=normalize_serial(fields["serial"]),
        not_after=parse_openssl_time(fields["notAfter"]),
        sans=frozenset(sans),
        issuer=fields.get("issuer", ""),
        subject=fields.get("subject", ""),
    )


def public_key_of(runner: Runner, args: list[str], what: str) -> str:
    return "".join(checked(runner, args, what).split())


def key_matches_certificate(runner: Runner, cert_path: Path, key_path: Path) -> bool:
    cert_key = public_key_of(runner, ["openssl", "x509", "-in", str(cert_path), "-noout", "-pubkey"], "Chave do certificado")
    private_key = public_key_of(runner, ["openssl", "pkey", "-in", str(key_path), "-pubout"], "Chave privada")
    return bool(cert_key) and cert_key == private_key


def is_staging_issuer(issuer: str) -> bool:
    lowered = issuer.lower()
    return any(marker in lowered for marker in STAGING_ISSUER_MARKERS)


@dataclass(frozen=True)
class IssuedFiles:
    leaf: Path
    chain: Path
    key: Path


def split_bundle(bundle_path: Path, workdir: Path) -> IssuedFiles:
    """lego writes <domain>.crt as leaf + issuers; OCI wants them separately."""
    blocks = CERT_BLOCK.findall(bundle_path.read_text(encoding="utf-8"))
    if len(blocks) < 2:
        raise RenewalError("O certificado emitido não contém a cadeia intermediária.", EXIT_VALIDATION)
    leaf = workdir / "certificate.pem"
    chain = workdir / "chain.pem"
    leaf.write_text(blocks[0].strip() + "\n", encoding="utf-8")
    chain.write_text("".join(block.strip() + "\n" for block in blocks[1:]), encoding="utf-8")
    key = bundle_path.with_suffix(".key")
    return IssuedFiles(leaf=leaf, chain=chain, key=key)


def validate_issued(
    runner: Runner,
    files: IssuedFiles,
    domain: str,
    current_not_after: dt.datetime | None,
) -> CertInfo:
    if not files.key.is_file():
        raise RenewalError("Chave privada emitida não encontrada.", EXIT_VALIDATION)
    leaf = inspect_certificate(runner, files.leaf)
    if not key_matches_certificate(runner, files.leaf, files.key):
        raise RenewalError("A chave privada não corresponde ao certificado.", EXIT_VALIDATION)
    if leaf.sans != frozenset({domain}):
        raise RenewalError("O SAN do certificado difere do domínio configurado.", EXIT_VALIDATION)
    chain_head = inspect_certificate(runner, files.chain)
    if chain_head.subject != leaf.issuer:
        raise RenewalError("A cadeia não corresponde ao emissor do certificado.", EXIT_VALIDATION)
    if current_not_after is not None and leaf.not_after <= current_not_after:
        raise RenewalError("O novo certificado não vence depois da versão atual.", EXIT_VALIDATION)
    return leaf


# --------------------------------------------------------------------------- OCI Certificates


@dataclass(frozen=True)
class OciVersion:
    number: int
    stages: tuple[str, ...]
    not_after: dt.datetime | None
    serial: str


def _parse_iso(value: str | None) -> dt.datetime | None:
    if not value:
        return None
    return dt.datetime.fromisoformat(value.replace("Z", "+00:00")).astimezone(dt.timezone.utc)


def list_versions(runner: Runner, certificate_ocid: str) -> list[OciVersion]:
    output = checked(
        runner,
        oci_args("certs-mgmt", "certificate-version", "list", "--certificate-id", certificate_ocid, "--all"),
        "Consulta das versões do certificado",
    )
    items = json.loads(output or "{}").get("data", {})
    items = items.get("items", items) if isinstance(items, dict) else items
    versions = []
    for item in items or []:
        validity = item.get("validity") or {}
        versions.append(
            OciVersion(
                number=int(item["version-number"]),
                stages=tuple(item.get("stages") or ()),
                not_after=_parse_iso(validity.get("time-of-validity-not-after")),
                serial=normalize_oci_serial(str(item["serial-number"])) if item.get("serial-number") else "",
            )
        )
    return sorted(versions, key=lambda version: version.number)


def target_key_algorithm(runner: Runner, certificate_ocid: str) -> str:
    output = checked(
        runner,
        oci_args("certs-mgmt", "certificate", "get", "--certificate-id", certificate_ocid),
        "Consulta do certificado de destino",
    )
    return str((json.loads(output or "{}").get("data") or {}).get("key-algorithm") or "")


def enforce_key_algorithm(config: Config, target_algorithm: str) -> None:
    expected = OCI_KEY_ALGORITHMS[config.key_type]
    if target_algorithm and target_algorithm != expected:
        raise RenewalError(
            f"CAV_TLS_KEY_TYPE={config.key_type} gera {expected}, mas o certificado de destino usa "
            f"{target_algorithm}; ajuste CAV_TLS_KEY_TYPE e emita de novo.",
            EXIT_VALIDATION,
        )


def current_version(versions: list[OciVersion]) -> OciVersion:
    for version in versions:
        if "CURRENT" in version.stages:
            return version
    raise RenewalError("Nenhuma versão CURRENT no OCI Certificates.", EXIT_EXTERNAL)


def build_import_payload(certificate_ocid: str, files: IssuedFiles, version_name: str) -> dict:
    return {
        "certificateId": certificate_ocid,
        "certificatePem": files.leaf.read_text(encoding="utf-8"),
        "certChainPem": files.chain.read_text(encoding="utf-8"),
        "privateKeyPem": files.key.read_text(encoding="utf-8"),
        "stage": "CURRENT",
        "versionName": version_name,
    }


def import_command(payload_path: Path) -> list[str]:
    return oci_args(
        "certs-mgmt", "certificate", "update-certificate-by-importing-config-details",
        "--from-json", f"file://{payload_path}", "--force",
        "--wait-for-state", "ACTIVE", "--max-wait-seconds", "600",
    )


def rollback_command(certificate_ocid: str, version: int) -> list[str]:
    return oci_args(
        "certs-mgmt", "certificate", "update",
        "--certificate-id", certificate_ocid,
        "--current-version-number", str(version),
        "--force", "--wait-for-state", "ACTIVE", "--max-wait-seconds", "600",
    )


def enforce_import_policy(config: Config, target_ocid: str, leaf: CertInfo) -> None:
    listener_target = target_ocid == config.certificate_ocid
    if listener_target and config.acme_server != "production":
        raise RenewalError(
            "Certificado de staging não pode ser importado no certificado do listener; use --target-certificate-ocid de laboratório.",
            EXIT_POLICY,
        )
    if listener_target and is_staging_issuer(leaf.issuer):
        raise RenewalError("Emissor de teste detectado; importação no listener recusada.", EXIT_POLICY)


# --------------------------------------------------------------------------- public endpoint


def fetch_public_certificate(domain: str, timeout: int = 10) -> bytes:
    if os.environ.get("SSLKEYLOGFILE"):
        raise RenewalError("SSLKEYLOGFILE não é permitido.", EXIT_CONFIG)
    context = ssl.create_default_context()
    context.minimum_version = ssl.TLSVersion.TLSv1_2
    try:
        with socket.create_connection((domain, 443), timeout=timeout) as raw:
            with context.wrap_socket(raw, server_hostname=domain) as tls:
                return tls.getpeercert(binary_form=True)
    except ssl.SSLCertVerificationError:
        raise RenewalError("Cadeia ou hostname público inválido.", EXIT_EXTERNAL) from None
    except OSError:
        raise RenewalError("Falha de conexão TLS com o endpoint público.", EXIT_EXTERNAL) from None


def public_certificate_info(runner: Runner, domain: str, fetch=fetch_public_certificate) -> CertInfo:
    der = fetch(domain)
    with tempfile.TemporaryDirectory(prefix="cav-tls-") as workdir:
        path = Path(workdir) / "public.pem"
        path.write_text(ssl.DER_cert_to_PEM_cert(der), encoding="utf-8")
        return inspect_certificate(runner, path)


# --------------------------------------------------------------------------- metrics


def metric_payload(config: Config, name: str, value: float, now: dt.datetime) -> list[dict]:
    return [{
        "namespace": "cav_tls",
        "compartmentId": config.compartment_ocid,
        "name": name,
        "dimensions": {"domain": config.domain},
        "datapoints": [{"timestamp": now.isoformat(), "value": float(value), "count": 1}],
    }]


def publish_metric(runner: Runner, config: Config, name: str, value: float, now: dt.datetime) -> None:
    if not config.publish_metric:
        return
    with tempfile.TemporaryDirectory(prefix="cav-tls-metric-") as workdir:
        path = Path(workdir) / "metric.json"
        path.write_text(json.dumps(metric_payload(config, name, value, now)), encoding="utf-8")
        checked(runner, oci_args("monitoring", "metric-data", "post", "--metric-data", f"file://{path}"),
                "Publicação da métrica")


# --------------------------------------------------------------------------- commands


@dataclass
class Context:
    config: Config
    runner: Runner = field(default_factory=Runner)
    now: dt.datetime = field(default_factory=lambda: dt.datetime.now(dt.timezone.utc))
    fetch_public: object = fetch_public_certificate
    sleep: object = time.sleep
    out: object = print


def renewal_due(days_left: int, window: int) -> bool:
    return days_left <= window


def cmd_check(ctx: Context) -> int:
    current = current_version(list_versions(ctx.runner, ctx.config.certificate_ocid))
    if current.not_after is None:
        raise RenewalError("A versão CURRENT não informa validade.", EXIT_EXTERNAL)
    days = int((current.not_after - ctx.now).total_seconds() // 86400)
    public = public_certificate_info(ctx.runner, ctx.config.domain, ctx.fetch_public)
    public_days = public.days_left(ctx.now)
    serial_match = not current.serial or current.serial == public.serial
    ctx.out(f"versão OCI CURRENT: {current.number}; dias restantes: {days}")
    ctx.out(f"endpoint público: dias restantes {public_days}; serial igual ao CURRENT: {'sim' if serial_match else 'não'}")
    publish_metric(ctx.runner, ctx.config, "days_remaining", min(days, public_days), ctx.now)
    if renewal_due(min(days, public_days), ctx.config.renew_days) or not serial_match:
        ctx.out("atenção: janela de renovação atingida ou endpoint diferente do CURRENT")
        return EXIT_ATTENTION
    return EXIT_OK


def lego_command(config: Config, force: bool) -> list[str]:
    args = [
        config.lego_path, "run",
        "--server", config.acme_url,
        "--path", str(config.lego_state),
        "--email", config.email,
        "--accept-tos",
        "--domains", config.domain,
        "--dns", "oraclecloud",
        "--key-type", config.key_type,
        "--renew-days", str(config.renew_days),
        "--no-random-sleep",
        # A fixed wait instead of lego's lookups. On the VM, the VCN resolver cached NODATA for the
        # zone's SOA minimum (1800 s, not editable in OCI DNS), past the propagation timeout; and the
        # CA's multi-perspective resolvers rejected the TXT right after the nearest authoritative
        # node served it. Nobody queries the name early, so no negative answer gets cached.
        "--dns.propagation.wait", DNS_PROPAGATION_WAIT,
        "--log.format", "text",
    ]
    if force:
        args.append("--renew-force")
    return args


def lego_environment(config: Config) -> dict[str, str]:
    return {
        "OCI_AUTH_TYPE": "instance_principal",
        "OCI_COMPARTMENT_OCID": config.compartment_ocid,
        "OCI_PROPAGATION_TIMEOUT": str(config.propagation_timeout),
        "OCI_TTL": "60",
    }


def issued_bundle(config: Config) -> Path:
    return config.lego_state / "certificates" / f"{config.domain}.crt"


def cmd_renew(ctx: Context, force: bool, target_ocid: str | None) -> int:
    config = ctx.config
    current = current_version(list_versions(ctx.runner, config.certificate_ocid))
    days = None if current.not_after is None else int((current.not_after - ctx.now).total_seconds() // 86400)
    if not force and days is not None and not renewal_due(days, config.renew_days):
        ctx.out(f"renovação não necessária: {days} dias restantes (janela {config.renew_days})")
        publish_metric(ctx.runner, config, "days_remaining", days, ctx.now)
        return EXIT_OK
    config.lego_state.mkdir(parents=True, exist_ok=True, mode=0o700)
    ctx.out(f"emitindo certificado por DNS-01 ({config.acme_server})")
    checked(ctx.runner, lego_command(config, force), "Emissão ACME", env=lego_environment(config), timeout=1800)
    if not config.auto_import and target_ocid is None:
        ctx.out("emissão concluída; importação automática desativada")
        return EXIT_OK
    return cmd_import(ctx, target_ocid)


def cmd_import(ctx: Context, target_ocid: str | None) -> int:
    config = ctx.config
    target = target_ocid or config.certificate_ocid
    if not OCID_PATTERN.fullmatch(target):
        raise RenewalError("OCID de destino inválido.", EXIT_CONFIG)
    bundle = issued_bundle(config)
    if not bundle.is_file():
        raise RenewalError("Nenhum certificado emitido pelo lego para importar.", EXIT_VALIDATION)
    enforce_key_algorithm(config, target_key_algorithm(ctx.runner, target))
    versions = list_versions(ctx.runner, target)
    current = current_version(versions)
    workdir = Path(tempfile.mkdtemp(prefix="cav-tls-import-"))
    try:
        os.chmod(workdir, 0o700)
        files = split_bundle(bundle, workdir)
        leaf = validate_issued(ctx.runner, files, config.domain, current.not_after)
        enforce_import_policy(config, target, leaf)
        payload = workdir / "payload.json"
        fd = os.open(payload, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
        with os.fdopen(fd, "w", encoding="utf-8") as handle:
            json.dump(build_import_payload(target, files, f"acme-{ctx.now:%Y%m%dT%H%M%SZ}"), handle)
        checked(ctx.runner, import_command(payload), "Importação no OCI Certificates", timeout=900)
    finally:
        shutil.rmtree(workdir, ignore_errors=True)
    new_current = wait_for_imported_version(ctx, target, current.number)
    ctx.out(f"versão anterior: {current.number}; nova versão CURRENT: {new_current.number}; vence em {leaf.not_after:%Y-%m-%d}")
    ctx.out(f"rollback: renew_certificate.py rollback --to-version {current.number}")
    if target == config.certificate_ocid:
        publish_metric(ctx.runner, config, "days_remaining", leaf.days_left(ctx.now), ctx.now)
        return wait_for_public_serial(ctx, leaf.serial)
    return EXIT_OK


def wait_for_imported_version(ctx: Context, target: str, previous: int) -> OciVersion:
    """OCI validates an imported version asynchronously; a rejected chain ends as FAILED."""
    waited = 0
    while True:
        versions = list_versions(ctx.runner, target)
        latest = max(versions, key=lambda version: version.number)
        if latest.number > previous and "FAILED" in latest.stages:
            raise RenewalError(
                f"A OCI recusou a versão {latest.number} importada; a versão {previous} continua CURRENT.", EXIT_EXTERNAL
            )
        if latest.number > previous and "CURRENT" in latest.stages:
            return latest
        if waited >= ctx.config.activation_timeout:
            raise RenewalError("A versão importada não se tornou CURRENT no prazo.", EXIT_EXTERNAL)
        ctx.sleep(15)
        waited += 15


def wait_for_public_serial(ctx: Context, serial: str) -> int:
    deadline = ctx.config.activation_timeout
    waited = 0
    while True:
        public = public_certificate_info(ctx.runner, ctx.config.domain, ctx.fetch_public)
        if public.serial == serial:
            ctx.out(f"endpoint público apresenta a nova versão após ~{waited} s")
            return EXIT_OK
        if waited >= deadline:
            ctx.out("atenção: endpoint público ainda apresenta outra versão")
            return EXIT_ATTENTION
        ctx.sleep(30)
        waited += 30


def cmd_verify(ctx: Context, expect_serial: str | None) -> int:
    public = public_certificate_info(ctx.runner, ctx.config.domain, ctx.fetch_public)
    ctx.out(f"cadeia e hostname válidos; SAN igual ao domínio: {'sim' if ctx.config.domain in public.sans else 'não'}")
    ctx.out(f"serial: {public.serial}; vence em {public.not_after:%Y-%m-%d} ({public.days_left(ctx.now)} dias)")
    if ctx.config.domain not in public.sans:
        return EXIT_VALIDATION
    if expect_serial and public.serial != normalize_serial(expect_serial):
        ctx.out("serial diferente do esperado")
        return EXIT_ATTENTION
    return EXIT_OK


def cmd_rollback(ctx: Context, version: int, target_ocid: str | None) -> int:
    target = target_ocid or ctx.config.certificate_ocid
    versions = list_versions(ctx.runner, target)
    selected = next((item for item in versions if item.number == version), None)
    if selected is None:
        raise RenewalError("Versão solicitada não existe.", EXIT_CONFIG)
    if "CURRENT" in selected.stages:
        ctx.out("a versão solicitada já é CURRENT")
        return EXIT_OK
    if selected.not_after is not None and selected.not_after <= ctx.now:
        raise RenewalError("A versão solicitada está vencida.", EXIT_POLICY)
    checked(ctx.runner, rollback_command(target, version), "Rollback da versão", timeout=900)
    ctx.out(f"versão {version} definida como CURRENT")
    if target == ctx.config.certificate_ocid and selected.serial:
        return wait_for_public_serial(ctx, selected.serial)
    return EXIT_OK


def cmd_versions(ctx: Context, target_ocid: str | None) -> int:
    for version in list_versions(ctx.runner, target_ocid or ctx.config.certificate_ocid):
        expires = f"{version.not_after:%Y-%m-%d}" if version.not_after else "?"
        ctx.out(f"versão {version.number}: {','.join(version.stages) or '-'}; vence em {expires}")
    return EXIT_OK


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(description="Renovação DNS-01 do certificado da homologação (#509).")
    parser.add_argument("--env-file", default=DEFAULT_ENV_FILE)
    sub = parser.add_subparsers(dest="command", required=True)
    sub.add_parser("check", help="dias restantes da versão CURRENT e do endpoint público")
    renew = sub.add_parser("renew", help="emite por DNS-01 dentro da janela")
    renew.add_argument("--force", action="store_true")
    renew.add_argument("--target-certificate-ocid")
    imp = sub.add_parser("import", help="importa o último certificado emitido como nova versão CURRENT")
    imp.add_argument("--target-certificate-ocid")
    verify = sub.add_parser("verify", help="confere cadeia, hostname e serial públicos")
    verify.add_argument("--expect-serial")
    rollback = sub.add_parser("rollback", help="define uma versão anterior como CURRENT")
    rollback.add_argument("--to-version", type=int, required=True)
    rollback.add_argument("--target-certificate-ocid")
    versions = sub.add_parser("versions", help="lista versões sem conteúdo sensível")
    versions.add_argument("--target-certificate-ocid")
    return parser


def dispatch(args: argparse.Namespace, ctx: Context) -> int:
    if args.command == "check":
        return cmd_check(ctx)
    if args.command == "renew":
        return cmd_renew(ctx, args.force, args.target_certificate_ocid)
    if args.command == "import":
        return cmd_import(ctx, args.target_certificate_ocid)
    if args.command == "verify":
        return cmd_verify(ctx, args.expect_serial)
    if args.command == "rollback":
        return cmd_rollback(ctx, args.to_version, args.target_certificate_ocid)
    return cmd_versions(ctx, args.target_certificate_ocid)


def main(argv: list[str] | None = None) -> int:
    args = build_parser().parse_args(argv)
    try:
        ctx = Context(config=load_config(Path(args.env_file)))
        return dispatch(args, ctx)
    except RenewalError as error:
        print(f"erro: {sanitize(str(error))}", file=sys.stderr)
        if error.code in (EXIT_EXTERNAL, EXIT_VALIDATION) and "ctx" in locals():
            try:
                publish_metric(ctx.runner, ctx.config, "renewal_failure", 1, ctx.now)
            except RenewalError as metric_error:
                print(
                    f"aviso: métrica renewal_failure não publicada: {sanitize(str(metric_error))}",
                    file=sys.stderr,
                )
        return error.code


if __name__ == "__main__":
    sys.exit(main())
