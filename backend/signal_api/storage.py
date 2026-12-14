"""Plant data in Amazon S3.

Layout of the bucket (versioning on, so nothing is ever overwritten for good):
  live/plant-data.xlsx          the file Signal runs on. Every accepted upload is a new version of it.
  rejected/<time>_<name>        uploads that failed the checks, kept for the record.

Each file carries who uploaded it, when, its original name and the check result, so the version
list doubles as the change log. The backend keeps a local copy of the live file and downloads it
again only when S3 has a newer version.
"""
from __future__ import annotations

import json
from datetime import datetime, timezone
from pathlib import Path

import boto3

from .config import BACKEND_DIR, get_settings

LIVE_KEY = "live/plant-data.xlsx"
REJECTED_PREFIX = "rejected/"
CACHE_DIR = BACKEND_DIR / "data_cache"
CACHE_FILE = CACHE_DIR / "live" / "plant-data.xlsx"
CACHE_VERSION = CACHE_DIR / "live" / "version.json"
INCOMING_FILE = CACHE_DIR / "incoming" / "plant-data.xlsx"


def enabled() -> bool:
    return bool(get_settings().signal_s3_bucket.strip())


def _client():
    s = get_settings()
    return boto3.Session(profile_name=s.aws_profile or None, region_name=s.signal_s3_region).client("s3")


def _now() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def _meta(original_name: str, uploaded_by: str, checks: str) -> dict[str, str]:
    # S3 metadata must be plain ASCII text.
    clean = lambda v: v.encode("ascii", "replace").decode()[:200]  # noqa: E731
    return {
        "uploaded-by": clean(uploaded_by),
        "uploaded-at": _now(),
        "original-name": clean(original_name),
        "checks": clean(checks),
    }


def put_live(data: bytes, original_name: str, uploaded_by: str, checks: str) -> str:
    """Store an accepted file as the new live version. Returns its version id."""
    r = _client().put_object(
        Bucket=get_settings().signal_s3_bucket,
        Key=LIVE_KEY,
        Body=data,
        Metadata=_meta(original_name, uploaded_by, checks),
        ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    )
    return r.get("VersionId", "")


def put_rejected(data: bytes, original_name: str, uploaded_by: str, checks: str) -> str:
    """Keep a rejected upload for the record. It never becomes live."""
    safe = "".join(ch if ch.isalnum() or ch in "._-" else "_" for ch in original_name)[:80] or "upload.xlsx"
    key = f"{REJECTED_PREFIX}{_now().replace(':', '')}_{safe}"
    _client().put_object(
        Bucket=get_settings().signal_s3_bucket, Key=key, Body=data, Metadata=_meta(original_name, uploaded_by, checks)
    )
    return key


def sync_live() -> dict:
    """Make sure the local copy matches the newest live version in S3. Returns that version's details."""
    s3 = _client()
    bucket = get_settings().signal_s3_bucket
    head = s3.head_object(Bucket=bucket, Key=LIVE_KEY)
    version = head.get("VersionId", "")
    details = {"version": version, **head.get("Metadata", {})}
    current = json.loads(CACHE_VERSION.read_text()) if CACHE_VERSION.exists() else {}
    if current.get("version") != version or not CACHE_FILE.exists():
        CACHE_FILE.parent.mkdir(parents=True, exist_ok=True)
        tmp = CACHE_FILE.with_suffix(".download")
        s3.download_file(bucket, LIVE_KEY, str(tmp), ExtraArgs={"VersionId": version} if version else None)
        tmp.replace(CACHE_FILE)
        CACHE_VERSION.write_text(json.dumps(details))
    return details


def mark_cached(details: dict) -> None:
    """Record which S3 version the local copy is (after an upload was accepted)."""
    CACHE_VERSION.parent.mkdir(parents=True, exist_ok=True)
    CACHE_VERSION.write_text(json.dumps(details))


def cached_details() -> dict:
    return json.loads(CACHE_VERSION.read_text()) if CACHE_VERSION.exists() else {}


def history(limit: int = 50) -> list[dict]:
    """Every upload, accepted or rejected, newest first. This is the change log."""
    s3 = _client()
    bucket = get_settings().signal_s3_bucket
    out = []
    for prefix, status in ((LIVE_KEY, "accepted"), (REJECTED_PREFIX, "rejected")):
        resp = s3.list_object_versions(Bucket=bucket, Prefix=prefix, MaxKeys=limit)
        for v in resp.get("Versions", []):
            meta = s3.head_object(Bucket=bucket, Key=v["Key"], VersionId=v["VersionId"]).get("Metadata", {})
            out.append(
                {
                    "status": status,
                    "live": bool(v.get("IsLatest")) and status == "accepted",
                    "version": v["VersionId"],
                    "key": v["Key"],
                    "size": v["Size"],
                    "uploaded_at": meta.get("uploaded-at") or v["LastModified"].strftime("%Y-%m-%dT%H:%M:%SZ"),
                    "uploaded_by": meta.get("uploaded-by", "unknown"),
                    "original_name": meta.get("original-name", v["Key"].rsplit("/", 1)[-1]),
                    "checks": meta.get("checks", ""),
                }
            )
    out.sort(key=lambda r: r["uploaded_at"], reverse=True)
    return out[:limit]
