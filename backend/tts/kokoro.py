import httpx


class KokoroTTSClient:
    def __init__(self, base_url: str = "http://localhost:8880", voice: str = "af_sky"):
        self.base_url = base_url.rstrip("/")
        self.voice = voice

    async def synthesize(self, text: str) -> bytes:
        url = f"{self.base_url}/v1/audio/speech"
        payload = {
            "model": "kokoro",
            "input": text,
            "voice": self.voice,
            "response_format": "mp3",
        }
        async with httpx.AsyncClient(timeout=120.0) as client:
            response = await client.post(url, json=payload)
            response.raise_for_status()
            return response.content
