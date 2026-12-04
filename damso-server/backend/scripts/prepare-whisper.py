"""Download the local Whisper model once so the worker never waits on the network."""

from app.core.config import settings
from app.speech import available, download

if not available():
    print(  # noqa: T201
        f"Downloading Whisper model '{settings.WHISPER_MODEL}' to {settings.WHISPER_MODEL_DIR}...",
        flush=True,
    )
    download()
print(f"Whisper model '{settings.WHISPER_MODEL}' ready.")  # noqa: T201
