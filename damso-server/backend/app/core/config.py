import warnings
from pathlib import Path
from typing import Literal, Self

from pydantic import (
    EmailStr,
    HttpUrl,
    PostgresDsn,
    computed_field,
    field_validator,
    model_validator,
)
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        # Resolve independently of the shell's current directory.
        env_file=Path(__file__).resolve().parents[2] / ".env.local",
        env_ignore_empty=True,
        extra="ignore",
    )
    API_V1_STR: str = "/api/v1"
    SECRET_KEY: str
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 15
    STORAGE_ROOT: Path = Path(__file__).resolve().parents[2] / "data" / "audio"
    MAX_AUDIO_BYTES: int = 25 * 1024 * 1024
    MAX_AUDIO_SECONDS: int = 600
    INVITE_TTL_MINUTES: int = 30
    ENABLE_LLM_SETUP_UI: bool = False
    OAUTH_PUBLIC_BASE_URL: str = "http://127.0.0.1:8000"
    OAUTH_REDIRECT_URIS: list[str] = [
        "http://localhost:8081/auth/callback",
        "http://127.0.0.1:8081/auth/callback",
        "damso://auth/callback",
    ]
    KAKAO_CLIENT_ID: str = ""
    KAKAO_CLIENT_SECRET: str = ""
    GOOGLE_CLIENT_ID: str = ""
    GOOGLE_CLIENT_SECRET: str = ""
    NAVER_CLIENT_ID: str = ""
    NAVER_CLIENT_SECRET: str = ""
    ANTHROPIC_CONFIG_FILE: Path = (
        Path(__file__).resolve().parents[2] / "data" / "integrations" / "anthropic.json"
    )
    # Local speech-to-text. "large-v3-turbo" is accurate; "small" is lighter and faster.
    WHISPER_MODEL: str = "large-v3-turbo"
    WHISPER_MODEL_DIR: Path = Path(__file__).resolve().parents[2] / "data" / "whisper"
    WHISPER_TIMEOUT_SECONDS: int = 600
    # Local voice cloning (optional extra: uv sync --extra tts).
    TTS_MODEL: str = "k2-fsa/OmniVoice"
    TTS_MODEL_DIR: Path = Path(__file__).resolve().parents[2] / "data" / "tts"
    VOICE_SAMPLE_MIN_SECONDS: int = 5
    VOICE_SAMPLE_MAX_SECONDS: int = 30
    SPEECH_MAX_CHARS: int = 3000
    BACKEND_CORS_ORIGINS: list[str] = ["http://127.0.0.1:8081"]
    FRONTEND_HOST: str = "http://localhost:8081"
    FASTAPI_ENV: Literal["development"] | None = None

    PROJECT_NAME: str
    SENTRY_DSN: HttpUrl | None = None
    DATABASE_URL: PostgresDsn

    @field_validator("DATABASE_URL", mode="before")
    @classmethod
    def _use_psycopg_driver(cls, value: str | PostgresDsn) -> str:
        database_url = str(value)
        for scheme in ("postgres://", "postgresql://"):
            if database_url.startswith(scheme):
                return database_url.replace(scheme, "postgresql+psycopg://", 1)
        return database_url

    SMTP_TLS: bool = True
    SMTP_SSL: bool = False
    SMTP_PORT: int = 587
    SMTP_HOST: str | None = None
    SMTP_USER: str | None = None
    SMTP_PASSWORD: str | None = None
    EMAILS_FROM_EMAIL: EmailStr | None = None
    EMAILS_FROM_NAME: str | None = None

    @model_validator(mode="after")
    def _set_default_emails_from(self) -> Self:
        if not self.EMAILS_FROM_NAME:
            self.EMAILS_FROM_NAME = self.PROJECT_NAME
        return self

    EMAIL_RESET_TOKEN_EXPIRE_HOURS: int = 48

    @computed_field  # type: ignore[prop-decorator]
    @property
    def emails_enabled(self) -> bool:
        return bool(self.SMTP_HOST and self.EMAILS_FROM_EMAIL)

    EMAIL_TEST_USER: EmailStr = "test@example.com"
    FIRST_SUPERUSER: EmailStr
    FIRST_SUPERUSER_PASSWORD: str

    def _check_default_secret(self, var_name: str, value: str | None) -> None:
        if value == "changethis":
            message = (
                f'The value of {var_name} is "changethis", '
                "for security, please change it, at least for deployments."
            )
            if self.FASTAPI_ENV == "development":
                warnings.warn(message, stacklevel=1)
            else:
                raise ValueError(message)

    @model_validator(mode="after")
    def _enforce_non_default_secrets(self) -> Self:
        self._check_default_secret("SECRET_KEY", self.SECRET_KEY)
        for host in self.DATABASE_URL.hosts():
            self._check_default_secret("DATABASE_URL password", host["password"])
        self._check_default_secret(
            "FIRST_SUPERUSER_PASSWORD", self.FIRST_SUPERUSER_PASSWORD
        )

        return self


settings = Settings()  # type: ignore # ty: ignore[unused-ignore-comment]
