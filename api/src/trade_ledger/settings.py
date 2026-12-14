import logging
from functools import lru_cache
from pathlib import Path
from typing import Literal, cast

from pydantic import Field, SecretStr
from pydantic_settings import (
    BaseSettings,
    EnvSettingsSource,
    PydanticBaseSettingsSource,
    SettingsConfigDict,
)

CURRENT_ENV_PREFIX = "TRADE_LEDGER_"
LEGACY_ENV_PREFIX = "OBSIDIAN_LEDGER_"
GENERIC_ENV_PREFIX = "LEDGER_"
ENV_PREFIXES = (CURRENT_ENV_PREFIX, LEGACY_ENV_PREFIX, GENERIC_ENV_PREFIX)


class Settings(BaseSettings):
    """Process configuration. Secrets never belong in this model."""

    model_config = SettingsConfigDict(
        env_prefix=GENERIC_ENV_PREFIX,
        hide_input_in_errors=True,
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    host: Literal["127.0.0.1"] = "127.0.0.1"
    port: int = 8000
    cors_origins: str = "http://127.0.0.1:5173,http://localhost:5173"
    data_dir: Path = Path(".ledger-data")
    max_upload_mb: int = Field(default=200, ge=1, le=1024)
    requests_per_minute: int = Field(default=600, ge=1, le=10000)
    request_timeout_seconds: int = Field(default=120, ge=5, le=600)
    default_timezone: str = "UTC"
    # Where provider API keys are kept: "keyring" (Windows Credential Manager) or "memory"
    # (tests only, so they never touch the real keychain).
    llm_secret_store: str = "keyring"
    # Tests only: an OpenAI-compatible mock on this computer, offered as an extra provider.
    llm_test_provider_url: str | None = None

    # Hosts the API answers to. The default is loopback only.
    allowed_hosts: str = "127.0.0.1,localhost"
    # Opt-in public mode: login required, docs off, explicit origins required.
    public: bool = False
    multi_user: bool = False
    google_client_id: str = ""
    google_client_secret: SecretStr = SecretStr("")
    auth_allowed_emails: str = ""
    google_redirect_uri: str = ""
    session_secret: SecretStr = SecretStr("")
    session_idle_minutes: int = Field(default=30, ge=1, le=1440)
    # Opt-in read-only demo: every write is refused at the API layer.
    demo_readonly: bool = False
    persist_journal: bool = False
    # Test and benchmark workspaces explicitly opt in to synthetic uploads.
    allow_sample_imports: bool = False
    # Optional malware scanner already installed on this computer: "off", "clamd", or "defender".
    scanner: Literal["auto", "off", "clamd", "defender"] = "auto"
    # Untrusted files are read in a child process with these limits.
    parse_timeout_seconds: int = Field(default=60, ge=1, le=600)
    parse_memory_mb: int = Field(default=4096, ge=256, le=32768)

    @classmethod
    def settings_customise_sources(
        cls,
        settings_cls: type[BaseSettings],
        init_settings: PydanticBaseSettingsSource,
        env_settings: PydanticBaseSettingsSource,
        dotenv_settings: PydanticBaseSettingsSource,
        file_secret_settings: PydanticBaseSettingsSource,
    ) -> tuple[PydanticBaseSettingsSource, ...]:
        environment = cast(EnvSettingsSource, env_settings)
        dotenv = cast(EnvSettingsSource, dotenv_settings)
        variables = {**dotenv.env_vars, **environment.env_vars}
        for field_name in settings_cls.model_fields:
            current_key = f"{CURRENT_ENV_PREFIX}{field_name}"
            legacy_key = f"{LEGACY_ENV_PREFIX}{field_name}"
            target_key = f"{environment.env_prefix}{field_name}"
            if not environment.case_sensitive:
                current_key, legacy_key, target_key = (
                    current_key.lower(),
                    legacy_key.lower(),
                    target_key.lower(),
                )

            if (
                field_name
                in {
                    "google_client_id",
                    "google_client_secret",
                    "auth_allowed_emails",
                    "google_redirect_uri",
                    "session_secret",
                }
                and field_name in variables
            ):
                variables[target_key] = variables[field_name]
            elif variables.get(current_key) is not None:
                variables[target_key] = variables[current_key]
            elif variables.get(legacy_key) is not None:
                variables[target_key] = variables[legacy_key]
                logging.getLogger(__name__).warning(
                    "%s is deprecated. Use %s instead.",
                    legacy_key.upper(),
                    current_key.upper(),
                )

        environment.env_vars = variables
        return init_settings, environment, file_secret_settings

    @property
    def allowed_host_list(self) -> list[str]:
        return [host.strip().lower() for host in self.allowed_hosts.split(",") if host.strip()]

    @property
    def cors_origin_list(self) -> list[str]:
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()
