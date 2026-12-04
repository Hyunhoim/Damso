"""Claude adapter and private, hot-reloadable credentials. No STT/TTS client."""

import json
import os
import secrets
from pathlib import Path
from typing import Any

import anthropic
import httpx2
from pydantic import BaseModel, ConfigDict, SecretStr, ValidationError

from app.core.config import settings
from app.domain_schemas import ModelResult
from app.summary_styles import STYLE_INSTRUCTIONS, SummaryStyle, automatic_ending

MODEL = "claude-opus-5-5"
BASE_URL = "https://api.anthropic.com"
# A safety decline is re-run server-side on Anthropic's recommended fallback model.
FALLBACK_BETA = "server-side-fallback-2026-07-01"
PROMPT_VERSION = "damso-v1.11"
PROMPT_PATH = Path(__file__).parent / "prompts" / "damso_v1.txt"
MAX_OUTPUT_TOKENS = 16000


class ProviderError(Exception):
    def __init__(self, code: str) -> None:
        self.code = code
        super().__init__(code)


class ClaudeCredential(BaseModel):
    model_config = ConfigDict(extra="forbid")
    api_key: SecretStr


def credential() -> ClaudeCredential | None:
    try:
        raw = settings.ANTHROPIC_CONFIG_FILE.read_bytes()
        if len(raw) > 4096:
            return None
        value = ClaudeCredential.model_validate_json(raw)
        return value if value.api_key.get_secret_value() else None
    except OSError, ValueError:
        return None


def save_credential(key: SecretStr) -> None:
    target = settings.ANTHROPIC_CONFIG_FILE
    target.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
    staged = target.with_name(f".{target.name}.{secrets.token_hex(8)}.tmp")
    try:
        fd = os.open(staged, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
        with os.fdopen(fd, "w", encoding="utf-8") as handle:
            json.dump({"api_key": key.get_secret_value()}, handle)
        staged.replace(target)
    finally:
        staged.unlink(missing_ok=True)


def provider_status() -> dict[str, str]:
    from app.speech import available as speech_available

    return {
        "stt": "configured" if speech_available() else "not_configured",
        "llm": "configured" if credential() else "not_configured",
    }


def output_schema(ending: str = "") -> dict[str, Any]:
    # Structured outputs need closed objects. Empty string represents no question.
    return {
        "type": "object",
        "properties": {
            "status": {
                "type": "string",
                "enum": ["ready", "no_story", "declined"],
                "description": "기록 가능, 관련 경험 없음, 경험 없이 답변 중단",
            },
            "title": {
                "type": "string",
                "description": "이야기를 대표하는 대제목 하나. 8~20자 권장, 최대 40자. 기록 불가 시 빈 문자열",
            },
            "summary": {
                "type": "string",
                "description": "작성자 관점의 1인칭 요약. 이름·호칭 머리말은 생략. 원문의 부정 사실과 기억나지 않는다는 불확실성을 짧게라도 반드시 남긴다. "
                + ending,
            },
            "follow_up_question": {
                "type": "string",
                "description": "원문에 명시된 경험 한 가지에 대한 단일 존댓말 질문. 이미 답한 반응을 다시 묻거나 약속·다음 만남 등 원문에 없는 계획을 전제하지 않는다. 답변 중단 요청이 있거나 적절한 질문이 없으면 빈 문자열",
            },
        },
        "required": ["status", "title", "summary", "follow_up_question"],
        "additionalProperties": False,
    }


class ClaudeProvider:
    def __init__(
        self, key: SecretStr, *, transport: httpx2.BaseTransport | None = None
    ) -> None:
        self.key = key
        self.transport = transport

    def organize(
        self,
        *,
        question: str,
        original_text: str,
        author_name: str = "",
        summary_style: SummaryStyle = "auto",
    ) -> ModelResult:
        if (
            summary_style not in STYLE_INSTRUCTIONS
            or not original_text.strip()
            or len(original_text) > 20000
            or len(question) > 500
            or len(author_name) > 255
        ):
            raise ProviderError("INVALID_INPUT")
        ending = automatic_ending(original_text) if summary_style == "auto" else ""
        length_guide = (
            f"\n[이번 입력의 요약 분량]\n실제 입력은 {len(original_text)}자다. "
            f"요약은 약 {min(500, len(original_text) // 2)}~{min(800, len(original_text) * 3 // 4)}자, "
            "3~5문장 내외의 한 문단으로 압축한다. 원문 전체를 그대로 복사하지 않는다. "
            "반복·군더더기를 먼저 줄이고 부정·불확실성과 핵심 사실은 남긴다."
            if len(original_text) > 180
            else ""
        )
        try:
            # The job queue owns retries; the fixed base URL ignores ANTHROPIC_BASE_URL.
            with anthropic.Anthropic(
                api_key=self.key.get_secret_value(),
                base_url=BASE_URL,
                max_retries=0,
                timeout=anthropic.Timeout(90, connect=10),
                http_client=anthropic.DefaultHttpxClient(
                    transport=self.transport,
                    trust_env=False,
                    follow_redirects=False,
                ),
            ) as client:
                response = client.beta.messages.create(
                    model=MODEL,
                    max_tokens=MAX_OUTPUT_TOKENS,
                    betas=[FALLBACK_BETA],
                    fallbacks="default",
                    output_config={
                        "effort": "medium",
                        "format": {
                            "type": "json_schema",
                            # The length guide stays in the system text so the schema set is small
                            # and its compiled form is reused across requests.
                            "schema": output_schema(
                                ending or STYLE_INSTRUCTIONS[summary_style]
                            ),
                        },
                    },
                    system=[
                        {
                            "type": "text",
                            "text": PROMPT_PATH.read_text(encoding="utf-8"),
                            "cache_control": {"type": "ephemeral"},
                        },
                        {
                            "type": "text",
                            "text": "[이번 요약의 문체]\n"
                            + STYLE_INSTRUCTIONS[summary_style]
                            + ("\n[문장 종결어미 기준]\n" + ending if ending else "")
                            + length_guide,
                        },
                    ],
                    messages=[
                        {
                            "role": "user",
                            "content": json.dumps(
                                {
                                    "question": question,
                                    "original_text": original_text,
                                    "author_name": author_name.strip(),
                                },
                                ensure_ascii=False,
                            ),
                        }
                    ],
                )
            if response.stop_reason == "refusal":
                raise ProviderError("REQUEST_REJECTED")
            if response.stop_reason != "end_turn":
                raise ProviderError("INCOMPLETE_OUTPUT")
            output = json.loads(
                next(block.text for block in response.content if block.type == "text")
            )
            if not isinstance(output, dict) or set(output) != {
                "status",
                "title",
                "summary",
                "follow_up_question",
            }:
                raise ProviderError("INVALID_PROVIDER_OUTPUT")
            if output["follow_up_question"] == "":
                output["follow_up_question"] = None
            value = ModelResult.model_validate(output)
            if value.follow_up_question and (
                value.follow_up_question.count("?")
                + value.follow_up_question.count("？")
                > 1
                or "\n" in value.follow_up_question
            ):
                raise ProviderError("INVALID_PROVIDER_OUTPUT")
            return value
        except anthropic.AuthenticationError:
            raise ProviderError("AUTH_FAILED") from None
        except anthropic.PermissionDeniedError:
            raise ProviderError("ACCESS_DENIED") from None
        except anthropic.RateLimitError:
            raise ProviderError("RATE_LIMITED") from None
        except anthropic.APITimeoutError:
            raise ProviderError("PROVIDER_TIMEOUT") from None
        except anthropic.APIConnectionError:
            raise ProviderError("PROVIDER_UNAVAILABLE") from None
        except anthropic.APIStatusError as exc:
            raise ProviderError(
                "PROVIDER_UNAVAILABLE" if exc.status_code >= 500 else "REQUEST_REJECTED"
            ) from None
        except (
            anthropic.APIError,
            StopIteration,
            ValueError,
            KeyError,
            TypeError,
            AttributeError,
            ValidationError,
        ):
            raise ProviderError("INVALID_PROVIDER_OUTPUT") from None


def configured_provider() -> ClaudeProvider | None:
    config = credential()
    return ClaudeProvider(config.api_key) if config else None
