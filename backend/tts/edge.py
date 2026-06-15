import os
import sys
import tempfile

try:
    import edge_tts
    EDGE_TTS_AVAILABLE = True
except ImportError as exc:
    EDGE_TTS_IMPORT_ERROR = exc
    EDGE_TTS_AVAILABLE = False
else:
    EDGE_TTS_IMPORT_ERROR = None

DEFAULT_VOICE = "en-US-AriaNeural"


class EdgeTTSClient:
    def __init__(self, voice: str = DEFAULT_VOICE):
        self.voice = voice or DEFAULT_VOICE

    async def synthesize(self, text: str) -> bytes:
        if not EDGE_TTS_AVAILABLE:
            raise RuntimeError(
                "edge-tts is not installed in the Python environment running the backend. "
                f"Python: {sys.executable}. "
                "Install it with: python -m pip install -r backend/requirements.txt"
            ) from EDGE_TTS_IMPORT_ERROR

        with tempfile.NamedTemporaryFile(suffix=".mp3", delete=False) as tmp:
            tmp_path = tmp.name

        try:
            communicate = edge_tts.Communicate(text, self.voice)
            await communicate.save(tmp_path)
            with open(tmp_path, "rb") as f:
                return f.read()
        finally:
            if os.path.exists(tmp_path):
                os.unlink(tmp_path)
