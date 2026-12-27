"""Configuration management for AI Service."""

import json
from functools import lru_cache
from typing import Annotated, Any, Literal

from pydantic import AliasChoices, Field, field_validator, model_validator
from pydantic.fields import FieldInfo
from pydantic_settings import (
    BaseSettings,
    DotEnvSettingsSource,
    EnvSettingsSource,
    PydanticBaseSettingsSource,
    SettingsConfigDict,
)

_PATH_LIST_FIELDS = frozenset({"deepagent_skills_paths", "deepagent_memory_paths"})


class _PathListEnvSourceMixin:
    """Allow comma-separated list strings for selected settings fields."""

    def prepare_field_value(  # type: ignore[override]
        self,
        field_name: str,
        field: FieldInfo,
        value: Any,
        value_is_complex: bool,
    ) -> Any:
        if field_name in _PATH_LIST_FIELDS and isinstance(value, str):
            stripped = value.strip()
            if not stripped:
                return []
            if not stripped.startswith("["):
                return [item.strip() for item in stripped.split(",") if item.strip()]
        return super().prepare_field_value(field_name, field, value, value_is_complex)


class _PathListEnvSettingsSource(_PathListEnvSourceMixin, EnvSettingsSource):
    pass


class _PathListDotEnvSettingsSource(_PathListEnvSourceMixin, DotEnvSettingsSource):
    pass


class Settings(BaseSettings):
    """Application settings loaded from environment variables."""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        env_ignore_empty=True,
        extra="ignore",
    )

    # API Settings
    app_name: str = "AI Service"
    app_version: str = "1.0.0"
    debug: bool = False

    # Deployment model catalog; deploy/ai is mounted read-only here.
    ai_models_file: str = Field(
        default="/etc/qjudge-ai/models.yml",
        validation_alias=AliasChoices("AI_MODELS_FILE"),
    )

    # Optional role -> models.yml ID pins. The global chat default is unchanged.
    agent_models: dict[
        Literal["orchestrator", "generate", "revise", "verify", "translate", "grade", "analyze", "summarize"],
        Annotated[str, Field(pattern=r"^\S+$")],
    ] = Field(default_factory=dict, validation_alias=AliasChoices("AI_AGENT_MODELS"))
    agent_daily_tokens: int = Field(
        default=1_000_000, gt=0, validation_alias=AliasChoices("AI_AGENT_DAILY_TOKENS")
    )
    agent_active_tasks: int = Field(
        default=5, gt=0, validation_alias=AliasChoices("AI_AGENT_ACTIVE_TASKS")
    )

    # DeepAgent / LangGraph Settings
    ai_state_postgres_url: str = (
        ""  # Postgres URL for checkpoint store (ai_state schema)
    )

    # AI Service-owned persistence. Deliberately has no Django database fallback.
    ai_database_url: str = Field(
        default="",
        validation_alias=AliasChoices("AI_DATABASE_URL"),
    )
    ai_database_schema: str = "ai"
    ai_checkpoint_schema: str = "ai_checkpoint"

    # AI-owned Redis state. Credential material is encrypted before storage.
    ai_redis_url: str = "redis://localhost:6379/2"
    ai_queue_name: str = Field(
        default="qjudge-ai",
        validation_alias=AliasChoices("AI_QUEUE_NAME"),
    )
    ai_queue_key_prefix: str = Field(
        default="qjudge-ai:",
        validation_alias=AliasChoices("AI_QUEUE_KEY_PREFIX"),
    )
    run_heartbeat_seconds: float = Field(
        default=15.0,
        gt=0,
        validation_alias=AliasChoices("AI_RUN_HEARTBEAT_SECONDS"),
    )
    stale_run_seconds: float = Field(
        default=120.0,
        gt=0,
        validation_alias=AliasChoices("AI_STALE_RUN_SECONDS"),
    )
    stale_run_scan_seconds: float = Field(
        default=30.0,
        gt=0,
        validation_alias=AliasChoices("AI_STALE_RUN_SCAN_SECONDS"),
    )
    queue_reconcile_seconds: float = Field(
        default=10.0,
        gt=0,
        validation_alias=AliasChoices("AI_QUEUE_RECONCILE_SECONDS"),
    )
    credential_lease_secret: str = Field(
        default="",
        min_length=32,
        # Empty leaves readiness not_ready; a configured short value is rejected.
        validate_default=False,
    )
    mcp_server_id: str = "qjudge"
    mcp_token_exchange_url: str = (
        "http://backend:8000/api/oauth/token-exchange/"
    )

    # MCP tool source
    qjudge_mcp_url: str = "http://qjudge-mcp:9000/mcp"
    # Backend API used by the worker to write batch grading results.
    qjudge_backend_url: str = Field(
        default="http://backend:8000",
        validation_alias=AliasChoices("QJUDGE_BACKEND_URL"),
    )
    qjudge_public_origin: str = Field(
        default="", validation_alias=AliasChoices("QJUDGE_PUBLIC_ORIGIN")
    )
    mcp_initialize_timeout_seconds: float = 10.0
    mcp_list_tools_timeout_seconds: float = 10.0
    mcp_call_tool_timeout_seconds: float = 30.0
    deepagent_skills_paths: list[str] = ["/app/.deepagents/skills/"]
    deepagent_memory_paths: list[str] = ["/app/.deepagents/AGENTS.md"]

    # AI Service-owned artifact object storage.
    storage_mode: str = Field(default="", validation_alias=AliasChoices("STORAGE_MODE"))
    artifact_storage_endpoint_url: str = Field(
        default="",
        validation_alias=AliasChoices("OBJECT_STORAGE_ENDPOINT_URL"),
    )
    artifact_storage_public_endpoint_url: str = Field(
        default="",
        validation_alias=AliasChoices("OBJECT_STORAGE_PUBLIC_ENDPOINT_URL"),
    )
    artifact_storage_access_key: str = Field(
        default="",
        validation_alias=AliasChoices("OBJECT_STORAGE_ACCESS_KEY"),
    )
    artifact_storage_secret_key: str = Field(
        default="",
        validation_alias=AliasChoices("OBJECT_STORAGE_SECRET_KEY"),
    )
    artifact_s3_bucket: str = Field(
        default="ai-artifacts",
        validation_alias=AliasChoices("OBJECT_STORAGE_BUCKET"),
    )
    artifact_max_bytes: int = Field(
        default=10 * 1024 * 1024,
        validation_alias=AliasChoices("AI_ARTIFACT_MAX_BYTES"),
    )
    artifact_presigned_url_ttl_seconds: int = 300

    @model_validator(mode="after")
    def bundled_storage_uses_public_origin(self) -> "Settings":
        if self.storage_mode == "bundled" and not self.artifact_storage_public_endpoint_url:
            self.artifact_storage_public_endpoint_url = self.qjudge_public_origin.rstrip("/")
        return self

    # CORS Settings (for development)
    cors_origins: list[str] = ["http://localhost:3000", "http://localhost:8000"]

    # Runtime hardening
    stream_max_concurrency: int = 50
    stream_acquire_timeout_seconds: float = 2.0

    @classmethod
    def settings_customise_sources(
        cls,
        settings_cls: type[BaseSettings],
        init_settings: PydanticBaseSettingsSource,
        env_settings: PydanticBaseSettingsSource,
        dotenv_settings: PydanticBaseSettingsSource,
        file_secret_settings: PydanticBaseSettingsSource,
    ) -> tuple[PydanticBaseSettingsSource, ...]:
        model_config = settings_cls.model_config
        return (
            init_settings,
            _PathListEnvSettingsSource(
                settings_cls,
                case_sensitive=model_config.get("case_sensitive"),
                env_prefix=model_config.get("env_prefix"),
                env_nested_delimiter=model_config.get("env_nested_delimiter"),
                env_nested_max_split=model_config.get("env_nested_max_split"),
                env_ignore_empty=model_config.get("env_ignore_empty"),
                env_parse_none_str=model_config.get("env_parse_none_str"),
                env_parse_enums=model_config.get("env_parse_enums"),
            ),
            _PathListDotEnvSettingsSource(
                settings_cls,
                env_file=model_config.get("env_file"),
                env_file_encoding=model_config.get("env_file_encoding"),
                case_sensitive=model_config.get("case_sensitive"),
                env_prefix=model_config.get("env_prefix"),
                env_nested_delimiter=model_config.get("env_nested_delimiter"),
                env_nested_max_split=model_config.get("env_nested_max_split"),
                env_ignore_empty=model_config.get("env_ignore_empty"),
                env_parse_none_str=model_config.get("env_parse_none_str"),
                env_parse_enums=model_config.get("env_parse_enums"),
            ),
            file_secret_settings,
        )

    @staticmethod
    def _parse_env_path_list(value: Any) -> Any:
        """Accept native list, JSON array, or comma-separated string."""
        if not isinstance(value, str):
            return value

        stripped = value.strip()
        if not stripped:
            return []
        if stripped.startswith("["):
            return json.loads(stripped)
        return [item.strip() for item in stripped.split(",") if item.strip()]

    @field_validator("deepagent_skills_paths", "deepagent_memory_paths", mode="before")
    @classmethod
    def _coerce_path_lists(cls, value: Any) -> Any:
        return cls._parse_env_path_list(value)


@lru_cache
def get_settings() -> Settings:
    """Get cached settings instance."""
    return Settings()
