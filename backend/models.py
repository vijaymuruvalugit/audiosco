from pydantic import BaseModel
from typing import Optional


class ProcessRequest(BaseModel):
    url: str
    content: str
    mode: str = "summary"
    llm_provider: str = "ollama"
    llm_model: Optional[str] = None


class ProcessResponse(BaseModel):
    script: str
    mode: str
    word_count: int


class SynthesizeRequest(BaseModel):
    text: str
    tts_provider: str = "edge-tts"
    voice: Optional[str] = None


class SettingsModel(BaseModel):
    llm_provider: str = "ollama"
    llm_model: str = "gemma4:latest"
    ollama_url: str = "http://localhost:11434"
    openai_api_key: Optional[str] = None
    openai_model: str = "gpt-4o-mini"
    tts_provider: str = "edge-tts"
    tts_voice: Optional[str] = None
    openai_tts_voice: str = "alloy"
    kokoro_url: str = "http://localhost:8880"
