import re
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import Response

from models import ProcessRequest, ProcessResponse, SynthesizeRequest, SettingsModel
from config import load_settings, save_settings
from modes import get_modes, get_mode_prompt
from llm.ollama import OllamaClient
from llm.openai_llm import OpenAILLMClient
from tts.openai_tts import OpenAITTSClient
from tts.kokoro import KokoroTTSClient
from tts.edge import EdgeTTSClient

app = FastAPI(title="Audiosco API", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


def _clean_for_speech(text: str) -> str:
    # Remove URLs
    text = re.sub(r"https?://\S+", "", text)
    # Remove markdown headers
    text = re.sub(r"^#{1,6}\s+", "", text, flags=re.MULTILINE)
    # Remove bold/italic markers
    text = re.sub(r"\*{1,3}(.*?)\*{1,3}", r"\1", text)
    text = re.sub(r"_{1,3}(.*?)_{1,3}", r"\1", text)
    # Remove markdown links
    text = re.sub(r"\[([^\]]+)\]\([^\)]+\)", r"\1", text)
    # Remove code blocks
    text = re.sub(r"```[\s\S]*?```", "", text)
    text = re.sub(r"`([^`]+)`", r"\1", text)
    # Remove bullet points and list markers
    text = re.sub(r"^\s*[-*•]\s+", "", text, flags=re.MULTILINE)
    text = re.sub(r"^\s*\d+\.\s+", "", text, flags=re.MULTILINE)
    # Collapse multiple blank lines
    text = re.sub(r"\n{3,}", "\n\n", text)
    # Replace & with and
    text = text.replace("&", "and")
    # Clean up extra whitespace
    text = text.strip()
    return text


@app.get("/api/health")
async def health():
    return {"status": "ok", "version": "1.0.0"}


@app.get("/api/modes")
async def modes():
    return {"modes": get_modes()}


@app.get("/api/settings")
async def get_settings():
    settings = load_settings()
    # Mask API key
    data = settings.model_dump()
    if data.get("openai_api_key"):
        data["openai_api_key"] = "***"
    return data


@app.post("/api/settings")
async def update_settings(settings: SettingsModel):
    existing = load_settings()
    # Preserve masked key if not updated
    if settings.openai_api_key == "***":
        settings.openai_api_key = existing.openai_api_key
    save_settings(settings)
    return {"status": "saved"}


@app.post("/api/process", response_model=ProcessResponse)
async def process(request: ProcessRequest):
    settings = load_settings()
    system_prompt = get_mode_prompt(request.mode)

    user_content = f"Article URL: {request.url}\n\nArticle content:\n{request.content}"

    try:
        provider = request.llm_provider or settings.llm_provider
        if provider == "openai":
            if not settings.openai_api_key:
                raise HTTPException(status_code=400, detail="OpenAI API key not configured")
            client = OpenAILLMClient(
                api_key=settings.openai_api_key,
                model=request.llm_model or settings.openai_model,
            )
        else:
            client = OllamaClient(
                base_url=settings.ollama_url,
                model=request.llm_model or settings.llm_model,
            )

        script = await client.generate(system_prompt, user_content)
        script = _clean_for_speech(script)
        word_count = len(script.split())

        return ProcessResponse(script=script, mode=request.mode, word_count=word_count)

    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@app.post("/api/synthesize")
async def synthesize(request: SynthesizeRequest):
    settings = load_settings()
    provider = request.tts_provider or settings.tts_provider

    try:
        if provider == "openai":
            if not settings.openai_api_key:
                raise HTTPException(status_code=400, detail="OpenAI API key not configured")
            tts = OpenAITTSClient(
                api_key=settings.openai_api_key,
                voice=request.voice or settings.openai_tts_voice,
            )
        elif provider == "kokoro":
            tts = KokoroTTSClient(
                base_url=settings.kokoro_url,
                voice=request.voice or "af_sky",
            )
        elif provider == "edge-tts":
            tts = EdgeTTSClient(voice=request.voice or settings.tts_voice)
        else:
            raise HTTPException(
                status_code=400,
                detail=f"Unsupported TTS provider: {provider}",
            )

        audio_bytes = await tts.synthesize(request.text)
        return Response(content=audio_bytes, media_type="audio/mpeg")

    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))
