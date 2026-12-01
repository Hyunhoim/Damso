"""Local Whisper -> Claude worker, then queued voice readings (OmniVoice)."""

import argparse
import logging
import signal
import threading

from sqlalchemy.exc import SQLAlchemyError

from app.llm import configured_provider
from app.processing import process_one
from app.speech import configured_provider as configured_speech_provider
from app.voice import configured_provider as configured_voice_provider
from app.voice import process_speech_one

logger = logging.getLogger(__name__)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--once", action="store_true")
    args = parser.parse_args()
    logging.basicConfig(level=logging.INFO)
    stop = threading.Event()
    signal.signal(signal.SIGINT, lambda *_: stop.set())
    signal.signal(signal.SIGTERM, lambda *_: stop.set())
    last_configured = None
    while not stop.is_set():
        provider = configured_provider()
        speech = configured_speech_provider()
        voice = configured_voice_provider()
        current = (bool(speech), bool(provider), bool(voice))
        if current != last_configured:
            logger.info(
                "Whisper %s; Claude %s; voice cloning %s",
                "ready" if speech else "waiting for model download",
                "configured" if provider else "waiting for API key",
                "ready" if voice else "not installed or model missing",
            )
            last_configured = current
        try:
            # Answers come first; a reading can take minutes on this machine.
            processed = process_one(stt=speech, llm=provider) or process_speech_one(
                tts=voice, stt=speech
            )
        except SQLAlchemyError:
            # Avoid emitting SQL parameters, originals, or provider credentials.
            logger.warning("Database unavailable; worker will retry")
            processed = False
        if args.once:
            return
        if not processed:
            stop.wait(3)


if __name__ == "__main__":
    main()
