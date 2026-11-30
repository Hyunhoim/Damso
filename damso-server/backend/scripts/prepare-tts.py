"""Download the optional voice cloning model once. Skips quietly without the tts extra."""

from app.core.config import settings
from app.voice import available, download

try:
    import omnivoice  # noqa: F401
except ImportError:
    print("Voice cloning not installed (uv sync --extra tts); skipping.")  # noqa: T201
    raise SystemExit(0) from None
if not available():
    print(  # noqa: T201
        f"Downloading voice model '{settings.TTS_MODEL}' to {settings.TTS_MODEL_DIR}...",
        flush=True,
    )
    download()
print(f"Voice model '{settings.TTS_MODEL}' ready.")  # noqa: T201
