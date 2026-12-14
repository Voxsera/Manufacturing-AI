"""All settings in one place. Values come from environment variables or backend/.env.

The AI model is a single setting (SIGNAL_MODEL_ID): change that one line to switch models.
"""
from functools import lru_cache
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_DIR = Path(__file__).resolve().parent.parent
REPO_DIR = BACKEND_DIR.parent


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=BACKEND_DIR / ".env", env_file_encoding="utf-8", extra="ignore")

    # Plant data: the BIW workbook (later: a folder of CSV files with the same table names)
    signal_workbook: Path = REPO_DIR.parent / "BIW_One_Week_Data.xlsx"
    # Plant data in Amazon S3. When a bucket is set, the live file comes from S3 (live/plant-data.xlsx)
    # and admins can upload new files from the website. Empty = use signal_workbook on this computer.
    signal_s3_bucket: str = ""
    signal_s3_region: str = "us-west-2"
    # Largest file an admin may upload, in megabytes
    signal_max_upload_mb: int = 50
    # DuckDB file the workbook is loaded into. Rebuilt automatically when the workbook changes.
    signal_db: Path = BACKEND_DIR / "signal.duckdb"

    # How the plant is labelled on screen
    signal_plant_name: str = "BIW Works"
    signal_dataset_name: str = "Synthetic BIW Works v1.0 (sample data)"
    signal_timezone: str = "America/Chicago"

    # Amazon Bedrock
    aws_profile: str | None = "signal"
    aws_region: str = "us-west-2"
    signal_model_id: str = "qwen.qwen3-32b-v1:0"
    signal_max_answer_tokens: int = 800

    # Browsers allowed to call the API (the Next.js site). Comma-separated.
    signal_cors_origins: str = "http://localhost:3000"

    # Sign-in (Amazon Cognito). Both empty = sign-in off (laptop preview with a role picker).
    # Neither is a secret: the website needs both to show the sign-in form.
    cognito_user_pool_id: str = ""
    cognito_client_id: str = ""

    @property
    def cors_origins(self) -> list[str]:
        return [o.strip() for o in self.signal_cors_origins.split(",") if o.strip()]

    @property
    def auth_enabled(self) -> bool:
        return bool(self.cognito_user_pool_id.strip() and self.cognito_client_id.strip())

    @property
    def cognito_region(self) -> str:
        """The pool ID starts with its region, e.g. us-west-2_AbC123."""
        return self.cognito_user_pool_id.split("_", 1)[0] if "_" in self.cognito_user_pool_id else self.aws_region


@lru_cache
def get_settings() -> Settings:
    return Settings()
