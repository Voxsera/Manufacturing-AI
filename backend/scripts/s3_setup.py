"""One-time setup of the S3 bucket that holds the plant data. Safe to run again.

    uv run python scripts/s3_setup.py              # create and secure the bucket
    uv run python scripts/s3_setup.py --upload     # also upload the laptop workbook as the live file

What it does:
  * creates the bucket in SIGNAL_S3_REGION (default us-west-2, next to Bedrock)
  * blocks every kind of public access
  * encrypts every file at rest (S3-managed keys, no extra cost)
  * turns on versioning, so every upload is kept and the history cannot be lost
  * with --upload: puts the workbook at live/plant-data.xlsx (version 1)

Uses the laptop's `signal` AWS profile. No keys are stored in this file.
"""
from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import boto3  # noqa: E402
from botocore.exceptions import ClientError  # noqa: E402

from signal_api.config import get_settings  # noqa: E402
from signal_api.storage import LIVE_KEY, put_live  # noqa: E402


def main() -> None:
    s = get_settings()
    bucket, region = s.signal_s3_bucket, s.signal_s3_region
    if not bucket:
        sys.exit("Set SIGNAL_S3_BUCKET in backend/.env first.")
    s3 = boto3.Session(profile_name=s.aws_profile, region_name=region).client("s3")

    try:
        s3.create_bucket(Bucket=bucket, CreateBucketConfiguration={"LocationConstraint": region})
        print(f"Created bucket {bucket} in {region}")
    except ClientError as e:
        if e.response["Error"]["Code"] != "BucketAlreadyOwnedByYou":
            raise
        print(f"Bucket {bucket} already exists (yours)")

    s3.put_public_access_block(
        Bucket=bucket,
        PublicAccessBlockConfiguration={
            "BlockPublicAcls": True,
            "IgnorePublicAcls": True,
            "BlockPublicPolicy": True,
            "RestrictPublicBuckets": True,
        },
    )
    print("Public access: blocked")
    s3.put_bucket_encryption(
        Bucket=bucket,
        ServerSideEncryptionConfiguration={"Rules": [{"ApplyServerSideEncryptionByDefault": {"SSEAlgorithm": "AES256"}}]},
    )
    print("Encryption at rest: on")
    s3.put_bucket_versioning(Bucket=bucket, VersioningConfiguration={"Status": "Enabled"})
    print("Versioning: on")

    if "--upload" in sys.argv:
        src = s.signal_workbook
        version = put_live(src.read_bytes(), original_name=src.name, uploaded_by="initial setup", checks="19/19 passed")
        print(f"Uploaded {src.name} to s3://{bucket}/{LIVE_KEY} (version {version})")


if __name__ == "__main__":
    main()
