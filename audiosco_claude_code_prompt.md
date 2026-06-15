# Audiosco — Full Build Prompt for Claude Code

Read this entire document before writing a single line of code. Then execute all tasks in order. Do not skip tasks or reorder them.

---

## What You Are Building

**Audiosco** is a privacy-first AI Audio Learning Companion. It transforms web page content into intelligent, personalized audio using a local Python backend, a browser extension, and pluggable LLM + TTS providers.

This is NOT a text-to-speech tool. The intelligence layer — content understanding → mode-based transformation → natural narration — is the differentiator.

---

## Architecture Overview

```
[Browser Extension (Chrome/Edge MV3)]
        |  page content (text)
        v
[Local FastAPI Backend :7171]
   |                    |
   v                    v
[LLM Provider]    [TTS Provider]
(transform)       (synthesize)
        |
        v
[Audio bytes → Extension → User]
```

All communication between the extension and backend is over localhost HTTP. Everything runs on the user's machine by default (local LLM + local TTS). Cloud providers are optional via API key configuration.

---

## Tech Stack Decisions

| Layer | Primary Choice | Rationale |
|---|---|---|
| Backend | Python 3.11 + FastAPI | Best ecosystem for AI/ML, async-native |
| LLM (local) | Ollama API | Most common local LLM runner, auto-discover |
| LLM (cloud) | OpenAI/Anthropic/Gemini | Via existing Python SDKs |
| TTS (default) | edge-tts | Free, high quality Microsoft neural voices |
| TTS (offline) | pyttsx3 | Fully local fallback, no internet needed |
| TTS (premium local) | Kokoro ONNX | Optional install, studio quality |
| TTS (premium cloud) | ElevenLabs | Optional, API key required |
| Extension | Vanilla JS MV3 | No build step, works directly |
| Content extraction | Mozilla Readability.js | Best-in-class article extraction |
| Config | JSON at ~/.audiosco/config.json | Simple, human-editable |

---

## Project Structure to Create

Create this exact directory tree before writing any file content:

```
audiosco/
├── backend/
│   ├── main.py
│   ├── config.py
│   ├── requirements.txt
│   ├── providers/
│   │   ├── __init__.py
│   │   ├── llm/
│   │   │   ├── __init__.py
│   │   │   ├── base.py
│   │   │   ├── ollama_provider.py
│   │   │   ├── openai_provider.py
│   │   │   ├── anthropic_provider.py
│   │   │   └── manager.py
│   │   └── tts/
│   │       ├── __init__.py
│   │       ├── base.py
│   │       ├── edge_tts_provider.py
│   │       ├── pyttsx3_provider.py
│   │       ├── kokoro_provider.py
│   │       ├── elevenlabs_provider.py
│   │       └── manager.py
│   ├── processing/
│   │   ├── __init__.py
│   │   ├── content_cleaner.py
│   │   ├── script_generator.py
│   │   └── modes.py
│   └── api/
│       ├── __init__.py
│       ├── routes.py
│       └── models.py
├── extension/
│   ├── manifest.json
│   ├── background.js
│   ├── content.js
│   ├── lib/
│   │   └── .gitkeep
│   ├── icons/
│   │   └── icon.svg
│   ├── popup/
│   │   ├── popup.html
│   │   ├── popup.js
│   │   └── popup.css
│   └── settings/
│       ├── settings.html
│       ├── settings.js
│       └── settings.css
├── scripts/
│   └── setup.sh
├── start.sh
├── start.bat
└── README.md
```

---

## TASK 1: Backend Configuration (`backend/config.py`)

The `Config` class manages all settings, persisted to `~/.audiosco/config.json`.

**Default config schema:**
```json
{
  "llm": {
    "active_provider": "ollama",
    "active_model": "llama3.2",
    "providers": {
      "ollama": {
        "base_url": "http://localhost:11434",
        "enabled": true
      },
      "lmstudio": {
        "base_url": "http://localhost:1234/v1",
        "api_key": "lm-studio",
        "enabled": false
      },
      "openai_compatible": {
        "base_url": "",
        "api_key": "",
        "model": "local-model",
        "enabled": false
      },
      "openai": {
        "api_key": "",
        "model": "gpt-4o-mini",
        "enabled": false
      },
      "anthropic": {
        "api_key": "",
        "model": "claude-3-5-haiku-20241022",
        "enabled": false
      },
      "gemini": {
        "api_key": "",
        "model": "gemini-1.5-flash",
        "enabled": false
      }
    }
  },
  "tts": {
    "active_provider": "edge_tts",
    "providers": {
      "edge_tts": {
        "voice": "en-US-JennyNeural",
        "rate": "+0%",
        "pitch": "+0Hz",
        "enabled": true
      },
      "pyttsx3": {
        "rate": 175,
        "volume": 1.0,
        "voice_index": 0,
        "enabled": true
      },
      "kokoro": {
        "voice": "af_heart",
        "speed": 1.0,
        "enabled": false
      },
      "elevenlabs": {
        "api_key": "",
        "voice_id": "21m00Tcm4TlvDq8ikWAM",
        "model_id": "eleven_monolingual_v1",
        "enabled": false
      }
    }
  },
  "default_mode": "teacher",
  "user_expertise": "intermediate",
  "max_content_chars": 8000,
  "server_port": 7171,
  "server_host": "127.0.0.1"
}
```

**Methods to implement:**
- `__init__()` — sets config_path to `~/.audiosco/config.json`, calls `load()`
- `load()` — read JSON from disk; if file missing or malformed, write defaults and return
- `save()` — write current state to JSON file (create `~/.audiosco/` if needed)
- `get(key: str, default=None)` — dot-notation getter: `config.get("llm.active_provider")`
- `set(key: str, value)` — dot-notation setter, then calls `save()`
- `update(data: dict)` — deep-merge dict into config, then save
- `get_llm_config() -> dict` — return full LLM section
- `get_tts_config() -> dict` — return full TTS section
- `get_active_llm() -> dict` — return active provider's config dict plus `provider_name` and `model` fields
- `get_active_tts() -> dict` — return active TTS provider's config dict plus `provider_name` field

---

## TASK 2: LLM Provider Abstraction

### `backend/providers/llm/base.py`

```python
from abc import ABC, abstractmethod

class BaseLLMProvider(ABC):
    @property
    @abstractmethod
    def provider_name(self) -> str: ...

    @abstractmethod
    async def generate(self, system_prompt: str, user_prompt: str) -> str: ...

    @abstractmethod
    async def list_models(self) -> list[str]: ...

    @abstractmethod
    async def health_check(self) -> bool: ...
```

### `backend/providers/llm/ollama_provider.py`

Class `OllamaProvider(BaseLLMProvider)`:
- Constructor: `__init__(self, base_url: str, model: str)`
- Uses `httpx.AsyncClient` with `timeout=120.0`
- `generate()`: POST `{base_url}/api/generate` with `{"model": model, "prompt": f"{system_prompt}\n\n{user_prompt}", "stream": false}`. Return `response["response"]`.
- `list_models()`: GET `{base_url}/api/tags`, return list of `m["name"]` from `response["models"]`. Return `[]` on error.
- `health_check()`: GET `{base_url}/api/tags`, return True if status 200. Catch all exceptions and return False.
- `provider_name`: return `"ollama"`

### `backend/providers/llm/openai_provider.py`

Class `OpenAICompatibleProvider(BaseLLMProvider)`:
- Constructor: `__init__(self, base_url: str, api_key: str, model: str, name: str = "openai_compatible")`
- Uses `openai.AsyncOpenAI(base_url=base_url, api_key=api_key)`
- `generate()`: `client.chat.completions.create(model=model, messages=[{"role": "system", "content": system_prompt}, {"role": "user", "content": user_prompt}])`. Return `completion.choices[0].message.content`.
- `list_models()`: call `client.models.list()`, return `[m.id for m in models.data]`. Return `[]` on error.
- `health_check()`: attempt `list_models()`, return True if list is not empty. Catch all exceptions and return False.
- `provider_name`: return `self._name`

This same class handles: OpenAI, LM Studio, any OpenAI-compatible endpoint.

### `backend/providers/llm/anthropic_provider.py`

Class `AnthropicProvider(BaseLLMProvider)`:
- Constructor: `__init__(self, api_key: str, model: str)`
- Uses `anthropic.AsyncAnthropic(api_key=api_key)`
- `generate()`: `client.messages.create(model=model, max_tokens=2048, system=system_prompt, messages=[{"role": "user", "content": user_prompt}])`. Return `response.content[0].text`.
- `list_models()`: return hardcoded list `["claude-3-5-haiku-20241022", "claude-3-5-sonnet-20241022", "claude-opus-4-5", "claude-sonnet-4-5"]`
- `health_check()`: if `api_key` is empty string, return False. Otherwise attempt minimal API call, return True if success.
- `provider_name`: return `"anthropic"`

### `backend/providers/llm/manager.py`

Class `LLMManager`:
- Constructor takes `config: Config`
- `_providers: dict[str, BaseLLMProvider]` — instantiated providers keyed by name
- `_active_name: str` — name of active provider
- `_active_model: str` — currently selected model

**Method `_build_providers()`** — called at init. For each provider in config:
- If `ollama.enabled`: instantiate `OllamaProvider`
- If `lmstudio.enabled`: instantiate `OpenAICompatibleProvider(base_url=lmstudio.base_url, api_key=lmstudio.api_key, model="local-model", name="lmstudio")`
- If `openai_compatible.enabled` and `base_url` not empty: instantiate `OpenAICompatibleProvider` with custom name
- If `openai.enabled` and `api_key` not empty: instantiate `OpenAICompatibleProvider(base_url="https://api.openai.com/v1", api_key=..., model=..., name="openai")`
- If `anthropic.enabled` and `api_key` not empty: instantiate `AnthropicProvider`
- If `gemini.enabled` and `api_key` not empty: instantiate `OpenAICompatibleProvider(base_url="https://generativelanguage.googleapis.com/v1beta/openai/", api_key=..., model=..., name="gemini")`

**Method `async discover_providers()`** — health-check Ollama and LM Studio even if not enabled in config. If found and not already in providers, add them and update config `enabled: true`. Log what was discovered.

**Method `get_active_provider() -> BaseLLMProvider`** — return `_providers[_active_name]`. If not found, try first available provider. If none available, raise `RuntimeError("No LLM provider available. Please configure one in settings.")`.

**Method `async set_active(provider_name: str, model: str)`** — update `_active_name` and `_active_model`, persist to config.

**Method `async list_available() -> list[dict]`** — for each known provider, return:
```python
{
  "name": provider_name,
  "healthy": await provider.health_check(),
  "models": await provider.list_models(),
  "active": provider_name == _active_name
}
```

**Method `async generate(system_prompt: str, user_prompt: str) -> str`** — get active provider, call `generate()`. On `RuntimeError`, re-raise. On other exceptions, try next available provider before failing.

---

## TASK 3: Content Processing

### `backend/processing/modes.py`

Define `MODES: dict[str, dict]` with these 7 entries:

```python
MODES = {
    "verbatim": {
        "name": "Read As Written",
        "description": "Reads content exactly as written, cleaned for audio",
        "system_prompt": """You are a professional narrator. Your job is to convert written content into a clean, natural-sounding audio script.

Rules:
- Remove ALL markdown formatting (**, __, #, -, *, etc.)
- Replace code blocks with a spoken description: "Here is a code example that shows [describe what it does]"
- Remove URLs entirely or replace with "at the link in the article"
- Remove image references, table markup, and visual elements
- Keep all factual content faithful to the original
- Fix any awkward sentence structures for audio
- Output ONLY the narration script, nothing else. No meta-commentary."""
    },
    "teacher": {
        "name": "Teacher Mode",
        "description": "Explains like a patient, engaging teacher with analogies and examples",
        "system_prompt": """You are an expert teacher and tutor creating an engaging audio lesson. Transform this content into a natural, conversational explanation.

Rules:
- Use simple, conversational language. Avoid jargon or define it immediately when used.
- Add analogies: "Think of it like..." or "It's similar to..."
- Add concrete real-world examples for every key concept
- Address the listener directly: use "you" and "your"
- Start with a hook: why does this matter to the listener?
- End with a clear takeaway: what's the one thing to remember?
- Use transitions: "Now, here's the interesting part..." "This is where it gets useful..."
- Output ONLY the narration script. No titles, no headers, no bullet points."""
    },
    "summary": {
        "name": "Executive Summary",
        "description": "Key takeaways and important numbers only, under 2 minutes",
        "system_prompt": """You are creating a concise executive briefing for busy professionals. This should take under 2 minutes to listen to.

Structure (spoken naturally, not as a list):
1. One sentence: what is this about and why does it matter?
2. Three to five key takeaways, stated as complete sentences
3. Any important numbers, statistics, or dates
4. Action items or next steps if present in the content

Rules:
- Be ruthlessly concise. Every sentence must earn its place.
- Speak in plain language — no jargon
- Output ONLY the narration script"""
    },
    "beginner": {
        "name": "Beginner Mode",
        "description": "Assumes zero prior knowledge. Adds definitions, analogies, and encouragement",
        "system_prompt": """You are explaining this topic to someone who has absolutely no background in it. Make it welcoming and clear.

Rules:
- Define every technical term the moment you use it. Never assume knowledge.
- Use everyday analogies from cooking, driving, building, or other common experiences
- Break complex ideas into tiny, digestible steps
- Add encouragement: "This might sound complex, but let's break it down..."
- Use plenty of examples: "For instance..." "A real-world example would be..."
- Check in with the listener: "You might be wondering..." "This is where most people get confused..."
- End with a confidence-booster: summarize what they now understand
- Output ONLY the narration script"""
    },
    "expert": {
        "name": "Expert Mode",
        "description": "Dense technical briefing for practitioners. Skips basics, focuses on nuance",
        "system_prompt": """You are briefing a senior technical practitioner who already understands this domain deeply.

Rules:
- Skip all basic explanations
- Lead with what is novel, non-obvious, or counterintuitive
- Discuss: architecture tradeoffs, performance characteristics, failure modes, edge cases
- Compare to alternative approaches the practitioner would know
- Be dense and information-rich. Every sentence should carry signal.
- Use technical terminology freely
- Highlight open questions, limitations, or areas of active debate
- Output ONLY the narration script"""
    },
    "founder": {
        "name": "Founder Mode",
        "description": "Business lens: opportunities, threats, market implications, startup angles",
        "system_prompt": """You are a sharp startup advisor briefing a founder or business leader on the strategic implications of this content.

Focus on:
- What business opportunity or threat does this create?
- What market dynamics does this change?
- What would a smart founder build on top of this?
- What incumbents are threatened and why?
- What's the timing signal — is this early, now, or too late?
- What are the key risks and unknowns?

Rules:
- Be direct and opinionated
- Use business language: TAM, moat, defensibility, distribution, unit economics where relevant
- Draw non-obvious connections to adjacent markets
- Output ONLY the narration script"""
    },
    "interview_prep": {
        "name": "Interview Prep",
        "description": "Prepares you to discuss this topic confidently in a technical interview",
        "system_prompt": """You are a technical interview coach. Transform this content to help someone ace a job interview on this topic.

Structure:
1. Core concepts to know cold (stated clearly and memorably)
2. How to explain the key idea in a 60-second interview answer
3. Three to five likely interview questions on this topic
4. Common pitfalls or gotchas interviewers test for
5. Practical examples or code patterns to mention

Rules:
- Use memorable framing and repetition to aid recall
- Include the "why" behind each concept, not just the "what"
- Be honest about what's commonly asked vs. rarely tested
- Output ONLY the narration script"""
    }
}
```

Also add: `DEFAULT_MODE = "teacher"` and `get_mode(name: str) -> dict` that returns the mode dict or falls back to teacher.

### `backend/processing/content_cleaner.py`

Class `ContentCleaner`:

**Method `clean(raw_content: str) -> str`:**
1. Remove lines that are purely navigation (lines containing only `|`, menu items — heuristic: line has fewer than 4 words AND contains ` | ` or starts with common nav terms like "Home", "About", "Skip to")
2. Remove cookie consent text patterns (lines containing "cookie", "consent", "accept all", "privacy policy" as standalone lines)
3. Collapse 3+ consecutive blank lines into 1
4. Strip leading/trailing whitespace from each line
5. Remove lines that are only punctuation or single characters
6. Return cleaned string

**Method `truncate(content: str, max_chars: int = 8000) -> str`:**
- If content length <= max_chars, return as-is
- Otherwise truncate to max_chars at the nearest sentence boundary (`. `)
- Append `"\n\n[Content truncated for audio processing]"`

**Method `prepare(raw_content: str, max_chars: int = 8000) -> str`:**
- Calls `clean()` then `truncate()`

### `backend/processing/script_generator.py`

Class `ScriptGenerator`:
- Constructor: `__init__(self, llm_manager: LLMManager, cleaner: ContentCleaner)`

**Method `async generate(content: str, mode: str, max_chars: int = 8000) -> str`:**
1. Clean and truncate content: `prepared = cleaner.prepare(content, max_chars)`
2. Get mode config: `mode_config = get_mode(mode)`
3. Build user prompt: `f"Transform this content into an audio script:\n\n{prepared}"`
4. Call: `script = await llm_manager.generate(mode_config["system_prompt"], user_prompt)`
5. Return script

Handle exceptions: if LLM fails, raise with clear message including which provider was tried.

---

## TASK 4: TTS Provider Abstraction

### `backend/providers/tts/base.py`

```python
from abc import ABC, abstractmethod

class BaseTTSProvider(ABC):
    @property
    @abstractmethod
    def provider_name(self) -> str: ...

    @abstractmethod
    async def synthesize(self, text: str) -> bytes: ...
    # Returns audio bytes (MP3 preferred, WAV acceptable)

    @abstractmethod
    async def list_voices(self) -> list[dict]: ...
    # Returns list of {id: str, name: str, language: str}

    @abstractmethod
    async def health_check(self) -> bool: ...
```

### `backend/providers/tts/edge_tts_provider.py`

Class `EdgeTTSProvider(BaseTTSProvider)`:
- Import: `import edge_tts, asyncio, tempfile, os`
- Constructor: `__init__(self, voice: str = "en-US-JennyNeural", rate: str = "+0%", pitch: str = "+0Hz")`
- `synthesize(text)`:
  1. Create temp file with `.mp3` suffix
  2. `communicate = edge_tts.Communicate(text, self.voice, rate=self.rate, pitch=self.pitch)`
  3. `await communicate.save(tmp_path)`
  4. Read bytes, delete temp file, return bytes
- `list_voices()`: `voices = await edge_tts.list_voices()`, return `[{"id": v["ShortName"], "name": v["FriendlyName"], "language": v["Locale"]} for v in voices]`
- `health_check()`: attempt `list_voices()`, return True if non-empty list returned. Catch all exceptions → False.
- `provider_name`: return `"edge_tts"`

### `backend/providers/tts/pyttsx3_provider.py`

Class `Pyttsx3Provider(BaseTTSProvider)`:
- Import: `import pyttsx3, tempfile, os, asyncio`
- Constructor: `__init__(self, rate: int = 175, volume: float = 1.0, voice_index: int = 0)`
- `synthesize(text)`:
  1. Run in executor (pyttsx3 is synchronous): `await asyncio.get_event_loop().run_in_executor(None, self._synthesize_sync, text)`
  2. `_synthesize_sync(text)`: init engine, set rate/volume/voice, save to temp WAV file, return bytes
- `list_voices()`: run in executor, init engine, get voices, return list
- `health_check()`: attempt to init pyttsx3 engine. Return True if success, False otherwise.
- `provider_name`: return `"pyttsx3"`

### `backend/providers/tts/kokoro_provider.py`

Class `KokoroProvider(BaseTTSProvider)`:
- Use conditional import in `__init__`: `try: from kokoro_onnx import Kokoro; self._available = True except ImportError: self._available = False`
- `synthesize(text)`: if not available, raise `ImportError("Kokoro not installed. Run: pip install kokoro-onnx")`. Otherwise generate audio, save to temp WAV, return bytes.
- `health_check()`: return `self._available`
- `provider_name`: return `"kokoro"`

### `backend/providers/tts/elevenlabs_provider.py`

Class `ElevenLabsProvider(BaseTTSProvider)`:
- Uses direct HTTP (no SDK dependency): `import httpx`
- Constructor: `__init__(self, api_key: str, voice_id: str, model_id: str = "eleven_monolingual_v1")`
- `synthesize(text)`: POST `https://api.elevenlabs.io/v1/text-to-speech/{voice_id}` with headers `xi-api-key: {api_key}` and body `{"text": text, "model_id": model_id}`. Return response bytes (MP3).
- `list_voices()`: GET `https://api.elevenlabs.io/v1/voices` with api key header. Return list of voices.
- `health_check()`: if `api_key` is empty, return False. Attempt `list_voices()`, return True on success.
- `provider_name`: return `"elevenlabs"`

### `backend/providers/tts/manager.py`

Class `TTSManager`:
- Constructor: `__init__(self, config: Config)`
- `_providers: dict[str, BaseTTSProvider]` — all instantiated providers
- `_active_name: str`

**Method `_build_providers()`**: instantiate all configured TTS providers. Always instantiate edge_tts and pyttsx3 (they're always available). Only instantiate kokoro and elevenlabs if enabled and configured.

**Method `get_active_provider() -> BaseTTSProvider`**: return active provider. If not healthy, fall back in this order: edge_tts → pyttsx3. Log the fallback.

**Method `async synthesize(text: str) -> bytes`**: delegate to active provider with fallback.

**Method `async list_voices() -> list[dict]`**: return voices from active provider.

**Method `set_active(provider_name: str)`**: update active, persist to config.

---

## TASK 5: API Layer

### `backend/api/models.py`

```python
from pydantic import BaseModel
from typing import Optional

class ProcessRequest(BaseModel):
    content: str
    mode: str = "teacher"
    url: str = ""
    title: str = ""

class ProcessResponse(BaseModel):
    script: str
    mode: str
    mode_name: str
    word_count: int
    provider_used: str

class SynthesizeRequest(BaseModel):
    text: str

class SettingsUpdateRequest(BaseModel):
    llm: Optional[dict] = None
    tts: Optional[dict] = None
    default_mode: Optional[str] = None
    user_expertise: Optional[str] = None
    max_content_chars: Optional[int] = None

class SetProviderRequest(BaseModel):
    provider_name: str
    model: Optional[str] = None

class HealthResponse(BaseModel):
    status: str
    version: str
    active_llm_provider: str
    active_llm_model: str
    active_tts_provider: str
```

### `backend/api/routes.py`

Create an `APIRouter` and implement these endpoints:

---

**`POST /api/process`**

Request: `ProcessRequest`
Response: `ProcessResponse`

Steps:
1. Validate mode is in MODES keys; if not, default to "teacher"
2. `script = await script_generator.generate(request.content, request.mode, config.get("max_content_chars", 8000))`
3. Return `ProcessResponse(script=script, mode=request.mode, mode_name=MODES[mode]["name"], word_count=len(script.split()), provider_used=llm_manager.get_active_provider().provider_name)`

On exception: return HTTP 500 with `{"error": str(e), "detail": "LLM processing failed"}`

---

**`POST /api/synthesize`**

Request: `SynthesizeRequest`
Response: `Response` with `media_type="audio/mpeg"` (or `audio/wav`)

Steps:
1. `audio_bytes = await tts_manager.synthesize(request.text)`
2. Detect format from first few bytes (MP3 magic bytes: `\xff\xfb` or `ID3`; WAV: `RIFF`)
3. Return `Response(content=audio_bytes, media_type="audio/mpeg")` or `audio/wav`

On exception: return HTTP 500 with `{"error": str(e)}`

---

**`GET /api/providers/llm`**

Response: list of provider dicts from `llm_manager.list_available()`

---

**`POST /api/providers/llm/set`**

Request: `SetProviderRequest`
Action: `await llm_manager.set_active(request.provider_name, request.model or "")`
Response: `{"status": "ok", "active": request.provider_name}`

---

**`GET /api/providers/llm/models`**

Query param: `provider` (optional, defaults to active)
Response: `{"models": [...], "provider": "..."}`

---

**`GET /api/providers/llm/discover`**

Action: `await llm_manager.discover_providers()`
Response: list of discovered providers

---

**`GET /api/providers/tts`**

Response: list of available TTS providers with health status

---

**`POST /api/providers/tts/set`**

Request: `{"provider_name": str}`
Action: `tts_manager.set_active(request.provider_name)`
Response: `{"status": "ok"}`

---

**`GET /api/voices`**

Response: `{"voices": await tts_manager.list_voices(), "provider": tts_manager._active_name}`

---

**`GET /api/settings`**

Response: current config as dict. **Redact API keys**: replace non-empty API keys with `"***set***"` so the UI can show whether a key is configured without exposing it.

---

**`POST /api/settings`**

Request: `SettingsUpdateRequest`
Action: deep-merge request fields into config, save.
Response: `{"status": "ok"}`

---

**`POST /api/settings/apikey`**

Request: `{"provider": str, "key": str}`
Action: set the actual API key in config (this is the only endpoint that writes real keys). Reinitialize the affected provider.
Response: `{"status": "ok"}`

---

**`GET /api/modes`**

Response: list of `{"id": mode_id, "name": mode["name"], "description": mode["description"]}` for all modes in MODES.

---

**`GET /api/health`**

Response: `HealthResponse` with current status.

---

### `backend/main.py`

```python
import uvicorn
import logging
from contextlib import asynccontextmanager
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from config import Config
from providers.llm.manager import LLMManager
from providers.tts.manager import TTSManager
from processing.content_cleaner import ContentCleaner
from processing.script_generator import ScriptGenerator
from api.routes import create_router

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
logger = logging.getLogger("audiosco")

config = Config()
llm_manager = LLMManager(config)
tts_manager = TTSManager(config)
cleaner = ContentCleaner()
script_gen = ScriptGenerator(llm_manager, cleaner)

@asynccontextmanager
async def lifespan(app: FastAPI):
    logger.info("Starting Audiosco backend...")
    await llm_manager.discover_providers()
    logger.info(f"Active LLM: {llm_manager._active_name}")
    logger.info(f"Active TTS: {tts_manager._active_name}")
    yield
    logger.info("Shutting down Audiosco backend")

app = FastAPI(title="Audiosco API", version="1.0.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(create_router(config, llm_manager, tts_manager, script_gen))

if __name__ == "__main__":
    port = config.get("server_port", 7171)
    host = config.get("server_host", "127.0.0.1")
    # Try configured port, fall back if taken
    for attempt_port in range(port, port + 5):
        try:
            uvicorn.run(app, host=host, port=attempt_port, log_level="info")
            break
        except OSError:
            logger.warning(f"Port {attempt_port} in use, trying {attempt_port + 1}")
```

In `routes.py`, use dependency injection to pass `config`, `llm_manager`, `tts_manager`, `script_gen` into the router using FastAPI's `Depends` pattern or by closing over them in a `create_router(...)` factory function.

---

## TASK 6: Browser Extension

### `extension/manifest.json`

```json
{
  "manifest_version": 3,
  "name": "Audiosco",
  "version": "1.0.0",
  "description": "AI-powered audio learning companion. Transform any page into a smart audio experience.",
  "permissions": ["activeTab", "scripting", "storage", "tabs"],
  "host_permissions": [
    "http://localhost:7171/*",
    "http://127.0.0.1:7171/*",
    "<all_urls>"
  ],
  "background": {
    "service_worker": "background.js"
  },
  "action": {
    "default_popup": "popup/popup.html",
    "default_icon": {
      "128": "icons/icon128.png"
    }
  },
  "options_page": "settings/settings.html",
  "icons": {
    "128": "icons/icon128.png"
  },
  "web_accessible_resources": [
    {
      "resources": ["lib/Readability.js"],
      "matches": ["<all_urls>"]
    }
  ]
}
```

**Note**: Generate placeholder PNG icons programmatically using a canvas or embed a simple base64-encoded PNG. The icon should be a headphones shape in purple (#7c3aed) on a dark background. Create `icons/icon128.png` — you can generate this using Python's `Pillow` library in the setup script, or create a simple SVG and save it as both `icon.svg` and provide instructions to convert.

### `extension/content.js`

This script is injected into web pages. It must:

1. Listen for messages from background:
   ```javascript
   chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
     if (request.action === "extractContent") {
       extractContent().then(sendResponse);
       return true; // async
     }
     if (request.action === "ping") {
       sendResponse({status: "ready"});
     }
   });
   ```

2. `async function extractContent()`:
   - Try Mozilla Readability: dynamically inject `chrome.runtime.getURL('lib/Readability.js')` into the page if not already there
   - Wait for script to load (use a flag check loop with small delay)
   - `const clone = document.cloneNode(true)`
   - `const reader = new Readability(clone)`
   - `const article = reader.parse()`
   - If successful: return `{title: article.title, content: article.textContent, url: location.href, excerpt: article.excerpt, method: "readability"}`
   - Fallback if Readability fails: `{title: document.title, content: document.body.innerText, url: location.href, excerpt: "", method: "innerText"}`

3. Helper `async function injectReadability()`:
   - Check if `window.Readability` already exists → return immediately
   - Create script element, set `src = chrome.runtime.getURL('lib/Readability.js')`
   - Append to `document.head`
   - Return promise that resolves when script loads or rejects on error

### `extension/background.js`

Service worker. Handle all messages from popup:

```javascript
const BACKEND_URL = 'http://localhost:7171';

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  handleMessage(request, sender).then(sendResponse).catch(err => {
    sendResponse({error: err.message});
  });
  return true; // all handlers are async
});

async function handleMessage(request, sender) {
  switch(request.action) {
    case 'getContent': return await getPageContent();
    case 'process': return await processContent(request);
    case 'synthesize': return await synthesizeAudio(request.text);
    case 'getHealth': return await checkHealth();
    case 'getSettings': return await getSettings();
    case 'updateSettings': return await updateSettings(request.data);
    case 'setProvider': return await setProvider(request.provider, request.model);
    case 'getProviders': return await getProviders();
    case 'getModes': return await getModes();
    case 'getVoices': return await getVoices();
    default: throw new Error(`Unknown action: ${request.action}`);
  }
}

async function getPageContent() {
  const [tab] = await chrome.tabs.query({active: true, currentWindow: true});
  
  // Inject content script if needed
  await chrome.scripting.executeScript({
    target: {tabId: tab.id},
    files: ['content.js']
  });
  
  return new Promise((resolve, reject) => {
    chrome.tabs.sendMessage(tab.id, {action: 'extractContent'}, (response) => {
      if (chrome.runtime.lastError) reject(new Error(chrome.runtime.lastError.message));
      else resolve(response);
    });
  });
}

async function processContent({content, mode, url, title}) {
  const response = await fetch(`${BACKEND_URL}/api/process`, {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({content, mode, url, title})
  });
  if (!response.ok) {
    const err = await response.json();
    throw new Error(err.error || 'Processing failed');
  }
  return response.json();
}

async function synthesizeAudio(text) {
  const response = await fetch(`${BACKEND_URL}/api/synthesize`, {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({text})
  });
  if (!response.ok) throw new Error('Synthesis failed');
  const blob = await response.blob();
  // Store blob URL in session storage keyed by content hash
  // Return blob as base64 for the popup to create a blob URL
  const arrayBuffer = await blob.arrayBuffer();
  const base64 = btoa(String.fromCharCode(...new Uint8Array(arrayBuffer)));
  return {audio_base64: base64, content_type: response.headers.get('content-type') || 'audio/mpeg'};
}

async function checkHealth() {
  try {
    const response = await fetch(`${BACKEND_URL}/api/health`, {signal: AbortSignal.timeout(3000)});
    return response.json();
  } catch {
    return {status: 'offline'};
  }
}

async function getSettings() {
  const response = await fetch(`${BACKEND_URL}/api/settings`);
  return response.json();
}

async function updateSettings(data) {
  const response = await fetch(`${BACKEND_URL}/api/settings`, {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify(data)
  });
  return response.json();
}

async function setProvider(provider, model) {
  const response = await fetch(`${BACKEND_URL}/api/providers/llm/set`, {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({provider_name: provider, model})
  });
  return response.json();
}

async function getProviders() {
  const response = await fetch(`${BACKEND_URL}/api/providers/llm`);
  return response.json();
}

async function getModes() {
  const response = await fetch(`${BACKEND_URL}/api/modes`);
  return response.json();
}

async function getVoices() {
  const response = await fetch(`${BACKEND_URL}/api/voices`);
  return response.json();
}
```

### `extension/popup/popup.html`

Full HTML popup. Design: 380px wide, dark purple (#0f0a1a) background, purple accent (#7c3aed), clean modern UI.

Structure:
```html
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <link rel="stylesheet" href="popup.css">
</head>
<body>
  <!-- Header -->
  <div id="header">
    <div id="logo">
      <!-- Headphones SVG icon inline -->
      <span id="app-name">Audiosco</span>
    </div>
    <div id="status-indicator">
      <span id="status-dot"></span>
      <span id="status-text">Connecting...</span>
    </div>
  </div>

  <!-- Mode selector -->
  <div id="mode-section">
    <label class="section-label">Mode</label>
    <div id="mode-chips">
      <!-- Chips populated by JS from /api/modes -->
    </div>
  </div>

  <!-- Main action -->
  <div id="action-section">
    <button id="listen-btn" class="primary-btn">
      🎧 Listen
    </button>
  </div>

  <!-- Status/Progress -->
  <div id="progress-section" class="hidden">
    <div id="progress-bar-container">
      <div id="progress-bar"></div>
    </div>
    <div id="status-message">Ready</div>
  </div>

  <!-- Audio controls -->
  <div id="audio-controls" class="hidden">
    <button id="play-pause-btn">⏸</button>
    <button id="stop-btn">⏹</button>
    <div id="speed-controls">
      <span class="section-label">Speed</span>
      <div id="speed-chips">
        <button class="speed-chip" data-speed="0.75">0.75×</button>
        <button class="speed-chip active" data-speed="1">1×</button>
        <button class="speed-chip" data-speed="1.25">1.25×</button>
        <button class="speed-chip" data-speed="1.5">1.5×</button>
        <button class="speed-chip" data-speed="2">2×</button>
      </div>
    </div>
  </div>

  <!-- Script preview (collapsible) -->
  <div id="script-section" class="hidden">
    <button id="toggle-script" class="text-btn">Show script ▼</button>
    <div id="script-content" class="hidden"></div>
  </div>

  <!-- Footer -->
  <div id="footer">
    <span id="provider-info"></span>
    <a id="settings-link" href="#" id="open-settings">⚙ Settings</a>
  </div>

  <script src="popup.js"></script>
</body>
</html>
```

### `extension/popup/popup.css`

```css
* { box-sizing: border-box; margin: 0; padding: 0; }
body {
  width: 380px;
  min-height: 200px;
  background: #0f0a1a;
  color: #e2e0f0;
  font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
  font-size: 13px;
  padding: 16px;
}
#header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 16px; }
#logo { display: flex; align-items: center; gap: 8px; font-size: 16px; font-weight: 600; color: #c4b5fd; }
#status-indicator { display: flex; align-items: center; gap: 6px; font-size: 11px; color: #9ca3af; }
#status-dot { width: 8px; height: 8px; border-radius: 50%; background: #6b7280; }
#status-dot.online { background: #4ade80; }
#status-dot.offline { background: #f87171; }

.section-label { font-size: 11px; color: #9ca3af; text-transform: uppercase; letter-spacing: 0.05em; display: block; margin-bottom: 8px; }

#mode-section { margin-bottom: 16px; }
#mode-chips { display: flex; flex-wrap: wrap; gap: 6px; }
.mode-chip {
  padding: 5px 12px; border-radius: 20px; border: 1px solid #4c3d8a;
  background: transparent; color: #a78bfa; cursor: pointer; font-size: 12px;
  transition: all 0.15s;
}
.mode-chip:hover { background: #1e1240; border-color: #7c3aed; }
.mode-chip.active { background: #7c3aed; border-color: #7c3aed; color: white; }

#action-section { margin-bottom: 16px; }
.primary-btn {
  width: 100%; padding: 12px; border-radius: 10px;
  background: linear-gradient(135deg, #7c3aed, #5b21b6);
  border: none; color: white; font-size: 15px; font-weight: 600;
  cursor: pointer; transition: all 0.15s;
}
.primary-btn:hover { background: linear-gradient(135deg, #8b5cf6, #6d28d9); transform: translateY(-1px); }
.primary-btn:disabled { opacity: 0.5; cursor: not-allowed; transform: none; }

#progress-section { margin-bottom: 12px; }
#progress-bar-container { height: 3px; background: #1e1240; border-radius: 2px; margin-bottom: 6px; }
#progress-bar { height: 100%; background: #7c3aed; border-radius: 2px; width: 0%; transition: width 0.3s; }
#status-message { font-size: 12px; color: #9ca3af; text-align: center; }

#audio-controls { display: flex; align-items: center; gap: 12px; padding: 10px 0; border-top: 1px solid #1e1240; margin-bottom: 12px; }
#play-pause-btn, #stop-btn {
  width: 36px; height: 36px; border-radius: 50%; border: 1px solid #4c3d8a;
  background: transparent; color: #a78bfa; cursor: pointer; font-size: 16px;
  display: flex; align-items: center; justify-content: center;
}
#play-pause-btn:hover, #stop-btn:hover { background: #1e1240; }

#speed-controls { flex: 1; }
#speed-chips { display: flex; gap: 4px; }
.speed-chip {
  padding: 3px 7px; border-radius: 6px; border: 1px solid #4c3d8a;
  background: transparent; color: #9ca3af; cursor: pointer; font-size: 11px;
}
.speed-chip.active { background: #1e1240; color: #a78bfa; border-color: #7c3aed; }

#script-section { margin-bottom: 12px; }
.text-btn { background: none; border: none; color: #7c3aed; cursor: pointer; font-size: 12px; padding: 0; }
#script-content {
  margin-top: 8px; padding: 10px; background: #1a1030;
  border-radius: 8px; max-height: 150px; overflow-y: auto;
  font-size: 12px; line-height: 1.6; color: #c4b5fd; border: 1px solid #2d1f60;
}

#footer { display: flex; justify-content: space-between; align-items: center; padding-top: 10px; border-top: 1px solid #1e1240; }
#provider-info { font-size: 11px; color: #6b7280; }
#open-settings { font-size: 11px; color: #7c3aed; text-decoration: none; cursor: pointer; }

.hidden { display: none !important; }

/* Loading spinner */
.spinner { display: inline-block; width: 14px; height: 14px; border: 2px solid #4c3d8a; border-top-color: #7c3aed; border-radius: 50%; animation: spin 0.8s linear infinite; margin-right: 6px; vertical-align: -2px; }
@keyframes spin { to { transform: rotate(360deg); } }
```

### `extension/popup/popup.js`

```javascript
const BACKEND_URL = 'http://localhost:7171';
let audio = null;
let currentScript = '';
let selectedMode = 'teacher';

// --- Init ---
document.addEventListener('DOMContentLoaded', async () => {
  await loadModes();
  await checkBackendHealth();
  await loadSavedMode();
  setupEventListeners();
  await loadProviderInfo();
});

async function loadModes() {
  try {
    const response = await sendToBackground({action: 'getModes'});
    const chips = document.getElementById('mode-chips');
    chips.innerHTML = '';
    response.forEach(mode => {
      const btn = document.createElement('button');
      btn.className = 'mode-chip' + (mode.id === selectedMode ? ' active' : '');
      btn.textContent = mode.name;
      btn.dataset.mode = mode.id;
      btn.title = mode.description;
      btn.addEventListener('click', () => selectMode(mode.id, btn));
      chips.appendChild(btn);
    });
  } catch (e) {
    // Fallback modes if backend not available
    const fallbackModes = ['Teacher', 'Summary', 'Beginner', 'Expert', 'Founder', 'Interview', 'Verbatim'];
    const ids = ['teacher', 'summary', 'beginner', 'expert', 'founder', 'interview_prep', 'verbatim'];
    const chips = document.getElementById('mode-chips');
    fallbackModes.forEach((name, i) => {
      const btn = document.createElement('button');
      btn.className = 'mode-chip' + (ids[i] === selectedMode ? ' active' : '');
      btn.textContent = name;
      btn.dataset.mode = ids[i];
      btn.addEventListener('click', () => selectMode(ids[i], btn));
      chips.appendChild(btn);
    });
  }
}

function selectMode(modeId, btn) {
  selectedMode = modeId;
  document.querySelectorAll('.mode-chip').forEach(c => c.classList.remove('active'));
  btn.classList.add('active');
  chrome.storage.local.set({selectedMode: modeId});
}

async function loadSavedMode() {
  const data = await chrome.storage.local.get('selectedMode');
  if (data.selectedMode) {
    selectedMode = data.selectedMode;
    document.querySelectorAll('.mode-chip').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.mode === selectedMode);
    });
  }
}

async function checkBackendHealth() {
  const dot = document.getElementById('status-dot');
  const text = document.getElementById('status-text');
  try {
    const health = await sendToBackground({action: 'getHealth'});
    if (health.status === 'ok') {
      dot.className = 'online';
      text.textContent = 'Connected';
    } else {
      throw new Error('Backend offline');
    }
  } catch {
    dot.className = 'offline';
    text.textContent = 'Backend offline';
  }
}

async function loadProviderInfo() {
  try {
    const health = await sendToBackground({action: 'getHealth'});
    if (health.active_llm_provider) {
      document.getElementById('provider-info').textContent =
        `${health.active_llm_provider} · ${health.active_tts_provider}`;
    }
  } catch {}
}

function setupEventListeners() {
  document.getElementById('listen-btn').addEventListener('click', handleListen);
  document.getElementById('play-pause-btn').addEventListener('click', togglePlayPause);
  document.getElementById('stop-btn').addEventListener('click', stopAudio);
  document.getElementById('toggle-script').addEventListener('click', toggleScript);
  document.getElementById('open-settings').addEventListener('click', () => {
    chrome.runtime.openOptionsPage();
  });
  document.querySelectorAll('.speed-chip').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.speed-chip').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      if (audio) audio.playbackRate = parseFloat(btn.dataset.speed);
    });
  });
}

async function handleListen() {
  const btn = document.getElementById('listen-btn');
  btn.disabled = true;
  stopAudio();
  show('progress-section');

  try {
    // Step 1: Extract content
    setStatus('<span class="spinner"></span>Extracting page content...');
    setProgress(15);
    const pageData = await sendToBackground({action: 'getContent'});
    if (!pageData || !pageData.content) throw new Error('Could not extract page content');

    // Step 2: Generate script
    setStatus('<span class="spinner"></span>Generating audio script...');
    setProgress(40);
    const result = await sendToBackground({
      action: 'process',
      content: pageData.content,
      mode: selectedMode,
      url: pageData.url,
      title: pageData.title
    });
    if (result.error) throw new Error(result.error);
    currentScript = result.script;

    // Step 3: Show script
    document.getElementById('script-content').textContent = currentScript;

    // Step 4: Synthesize audio
    setStatus('<span class="spinner"></span>Generating audio...');
    setProgress(70);
    const audioResult = await sendToBackground({action: 'synthesize', text: currentScript});
    if (audioResult.error) throw new Error(audioResult.error);

    // Step 5: Play audio
    setProgress(100);
    setStatus('▶ Playing...');
    playBase64Audio(audioResult.audio_base64, audioResult.content_type);
    show('audio-controls');
    show('script-section');

  } catch (err) {
    setStatus('❌ ' + err.message);
    setProgress(0);
    console.error('Audiosco error:', err);
  } finally {
    btn.disabled = false;
  }
}

function playBase64Audio(base64, contentType) {
  const byteChars = atob(base64);
  const bytes = new Uint8Array(byteChars.length);
  for (let i = 0; i < byteChars.length; i++) bytes[i] = byteChars.charCodeAt(i);
  const blob = new Blob([bytes], {type: contentType});
  const url = URL.createObjectURL(blob);
  audio = new Audio(url);
  audio.playbackRate = parseFloat(document.querySelector('.speed-chip.active')?.dataset.speed || 1);
  audio.play();
  document.getElementById('play-pause-btn').textContent = '⏸';
  audio.addEventListener('ended', () => {
    setStatus('✓ Done');
    document.getElementById('play-pause-btn').textContent = '▶';
  });
  audio.addEventListener('timeupdate', () => {
    if (audio.duration) {
      setProgress((audio.currentTime / audio.duration) * 100);
    }
  });
}

function togglePlayPause() {
  if (!audio) return;
  if (audio.paused) {
    audio.play();
    document.getElementById('play-pause-btn').textContent = '⏸';
  } else {
    audio.pause();
    document.getElementById('play-pause-btn').textContent = '▶';
  }
}

function stopAudio() {
  if (audio) {
    audio.pause();
    audio.currentTime = 0;
    audio = null;
  }
  hide('audio-controls');
  document.getElementById('progress-bar').style.width = '0%';
}

function toggleScript() {
  const content = document.getElementById('script-content');
  const btn = document.getElementById('toggle-script');
  if (content.classList.contains('hidden')) {
    content.classList.remove('hidden');
    btn.textContent = 'Hide script ▲';
  } else {
    content.classList.add('hidden');
    btn.textContent = 'Show script ▼';
  }
}

function setStatus(html) { document.getElementById('status-message').innerHTML = html; }
function setProgress(pct) { document.getElementById('progress-bar').style.width = pct + '%'; }
function show(id) { document.getElementById(id).classList.remove('hidden'); }
function hide(id) { document.getElementById(id).classList.add('hidden'); }

function sendToBackground(message) {
  return new Promise((resolve, reject) => {
    chrome.runtime.sendMessage(message, response => {
      if (chrome.runtime.lastError) reject(new Error(chrome.runtime.lastError.message));
      else if (response && response.error) reject(new Error(response.error));
      else resolve(response);
    });
  });
}
```

### `extension/settings/settings.html`

Full settings page with these sections:

1. **Backend Connection** — URL field (default `http://localhost:7171`), Test Connection button, status indicator
2. **LLM Provider** — provider dropdown, model dropdown, Discover button, per-provider API key fields (shown/hidden based on selection), save button
3. **TTS Provider** — provider dropdown, voice dropdown, Test Voice button
4. **Defaults** — default mode selector, user expertise level (Beginner/Intermediate/Expert)

Implement as a clean full-page settings UI with the same dark purple theme as the popup. Each section in a card. Save button at bottom.

### `extension/settings/settings.js`

Implement the settings page logic:
- On load: fetch `/api/settings`, `/api/providers/llm`, `/api/providers/tts`, `/api/modes`, `/api/voices`
- Populate all dropdowns
- When provider changes: fetch models for that provider and update model dropdown
- Save: POST to `/api/settings` and `/api/settings/apikey` for any API keys that were changed (compare against `***set***` placeholder)
- Test Connection: GET `/api/health`, show result
- Test Voice: POST `/api/synthesize` with sample text, play result
- Discover: GET `/api/providers/llm/discover`, refresh provider list

---

## TASK 7: Requirements and Startup

### `backend/requirements.txt`

```
fastapi>=0.109.0
uvicorn[standard]>=0.27.0
httpx>=0.26.0
python-dotenv>=1.0.0
pydantic>=2.0.0
edge-tts>=6.1.0
pyttsx3>=2.90
anthropic>=0.30.0
openai>=1.0.0
python-multipart>=0.0.6
aiofiles>=23.0.0
```

### `scripts/setup.sh`

```bash
#!/bin/bash
set -e
echo "=== Audiosco Setup ==="

# Check Python
python3 --version || { echo "Python 3 required"; exit 1; }

# Install dependencies
cd "$(dirname "$0")/.."
pip install -r backend/requirements.txt

# Download Readability.js
echo "Downloading Readability.js..."
curl -fsSL "https://raw.githubusercontent.com/mozilla/readability/main/Readability.js" \
     -o extension/lib/Readability.js && echo "✓ Readability.js downloaded" \
  || echo "⚠ Could not download Readability.js. Download manually from: https://raw.githubusercontent.com/mozilla/readability/main/Readability.js"

echo ""
echo "=== Setup complete ==="
echo "Run: ./start.sh"
echo "Then load extension/  as an unpacked extension in Chrome/Edge"
```

### `start.sh`

```bash
#!/bin/bash
cd "$(dirname "$0")/backend"
echo "Starting Audiosco backend..."
python main.py
```

### `start.bat`

```batch
@echo off
cd /d "%~dp0backend"
echo Starting Audiosco backend...
python main.py
pause
```

---

## TASK 8: README.md

Write a comprehensive README covering:

1. **What is Audiosco** (2 sentences)
2. **ASCII architecture diagram**
3. **Prerequisites**: Python 3.11+, pip, Chrome or Edge browser, Ollama (recommended, optional)
4. **Quick Start** (numbered steps):
   - `git clone` / download
   - `bash scripts/setup.sh`
   - `bash start.sh`
   - Load extension in Chrome: `chrome://extensions` → Developer mode → Load unpacked → select `extension/` folder
   - Navigate to any webpage, click the Audiosco extension icon
5. **Setting up Ollama** (recommended local LLM):
   - Install from ollama.ai
   - `ollama pull llama3.2` (or any model)
   - Audiosco auto-discovers it on startup
6. **Configuration**: where the config file lives, how to edit it, all fields explained
7. **Adding cloud LLM providers**: how to add OpenAI/Anthropic/Gemini API keys via settings page
8. **Listening Modes**: description of all 7 modes
9. **TTS Providers**: description of all 4 TTS options
10. **Privacy**: all processing is local by default
11. **Troubleshooting**: common issues (backend not starting, extension can't connect, audio not playing, Readability not found)

---

## Implementation Notes (Read These)

1. **CORS is mandatory**: The extension origin is a `chrome-extension://` URL. FastAPI must allow all origins (`allow_origins=["*"]`).

2. **All backend I/O is async**: Use `httpx.AsyncClient` for all HTTP calls. Use `asyncio.get_event_loop().run_in_executor(None, ...)` for synchronous libraries (pyttsx3).

3. **Timeout handling**: LLM calls can take 30-120 seconds for local models. Set `httpx` timeout to 120 seconds. Do not set a shorter timeout.

4. **Audio bytes handling**: The browser `Audio` API cannot read a streaming response through a service worker easily. Instead: synthesize the full audio, return as base64 in JSON, create Blob URL in the popup. This is simpler and more reliable.

5. **Content truncation**: Always truncate page content to `max_content_chars` (default 8000) before sending to LLM. Local models have smaller context windows. Better to truncate than to fail.

6. **Error messages should be user-friendly**: In the popup, show "Could not connect to backend. Is it running?" not "Connection refused".

7. **Readability.js**: Must be downloaded separately (it's MIT licensed but not bundled here). The setup script handles this. If missing, content extraction falls back to `document.body.innerText`.

8. **Settings API key security**: The `/api/settings` GET endpoint redacts API keys (replace with `***set***`). Only `/api/settings/apikey` writes real keys. The frontend checks if the value equals `***set***` and skips sending that field if unchanged.

9. **Auto-discovery**: On startup, always health-check `http://localhost:11434` (Ollama) and `http://localhost:1234` (LM Studio) regardless of config. If found and not configured, add them as discovered providers.

10. **Port fallback**: If port 7171 is in use, try 7172, 7173, etc. up to 5 attempts before failing.

11. **Config dir creation**: `~/.audiosco/` must be created if it doesn't exist. Use `pathlib.Path.mkdir(parents=True, exist_ok=True)`.

12. **The `create_router` pattern**: In `routes.py`, define `def create_router(config, llm_manager, tts_manager, script_gen) -> APIRouter`. Close over these dependencies. This avoids global state and allows clean dependency passing.

---

## Execution Order

Execute in this exact order, creating complete file content each time:

1. Create all directories
2. `backend/config.py`
3. `backend/providers/llm/base.py`
4. `backend/providers/llm/ollama_provider.py`
5. `backend/providers/llm/openai_provider.py`
6. `backend/providers/llm/anthropic_provider.py`
7. `backend/providers/llm/manager.py`
8. `backend/providers/tts/base.py`
9. `backend/providers/tts/edge_tts_provider.py`
10. `backend/providers/tts/pyttsx3_provider.py`
11. `backend/providers/tts/kokoro_provider.py`
12. `backend/providers/tts/elevenlabs_provider.py`
13. `backend/providers/tts/manager.py`
14. `backend/processing/modes.py`
15. `backend/processing/content_cleaner.py`
16. `backend/processing/script_generator.py`
17. `backend/api/models.py`
18. `backend/api/routes.py`
19. `backend/main.py`
20. All `__init__.py` files
21. `extension/manifest.json`
22. `extension/content.js`
23. `extension/background.js`
24. `extension/popup/popup.html`
25. `extension/popup/popup.css`
26. `extension/popup/popup.js`
27. `extension/settings/settings.html`
28. `extension/settings/settings.js`
29. `extension/settings/settings.css`
30. `backend/requirements.txt`
31. `scripts/setup.sh` (chmod +x)
32. `start.sh` (chmod +x)
33. `start.bat`
34. `README.md`

After all files are created, run:
```bash
cd backend && python -c "from main import app; print('✓ Backend syntax OK')"
```

If there are import errors, fix them before finishing.

Print a final summary listing every file created and confirming the syntax check passed.




# Audiosco — Naturalness Patch

Add this entire document at the TOP of the main build prompt before Claude Code starts building.
It overrides the TTS section and all mode system prompts from the original prompt.

---

## Critical Context: Two Axes of Naturalness

Sounding human requires BOTH of these to be right:

1. **Voice model quality** — modern neural TTS models (OpenAI, Kokoro, ElevenLabs) sound like real people. Legacy models (pyttsx3, basic edge-tts) sound robotic. Prioritise accordingly.

2. **Script quality** — even the best voice sounds robotic reading text written for the eye. The AI-generated script MUST be written specifically for the ear: short sentences, contractions, natural pauses, conversational rhythm, no bullet points or formal structures.

**Both axes must be handled. Fixing only the voice model is not enough.**

---

## CHANGE 1: New TTS Provider Priority Order

Replace the TTS provider section entirely. New priority order (most to least natural):

### Priority 1 (default): OpenAI TTS — `backend/providers/tts/openai_tts_provider.py`

This is the new default. It uses the same OpenAI API key the user may already have for LLM use. The `tts-1-hd` model with the `nova` voice is indistinguishable from a real person to most listeners.

```python
import httpx
import asyncio
from .base import BaseTTSProvider

class OpenAITTSProvider(BaseTTSProvider):
    VOICES = ["alloy", "echo", "fable", "onyx", "nova", "shimmer"]
    # nova = warm female, onyx = deep male, shimmer = expressive female
    # alloy = neutral, echo = male, fable = british male

    def __init__(self, api_key: str, voice: str = "nova", model: str = "tts-1-hd", speed: float = 1.0):
        self.api_key = api_key
        self.voice = voice
        self.model = model  # tts-1 (faster) or tts-1-hd (better quality)
        self.speed = speed  # 0.25 to 4.0

    @property
    def provider_name(self) -> str:
        return "openai_tts"

    async def synthesize(self, text: str) -> bytes:
        async with httpx.AsyncClient(timeout=60.0) as client:
            response = await client.post(
                "https://api.openai.com/v1/audio/speech",
                headers={
                    "Authorization": f"Bearer {self.api_key}",
                    "Content-Type": "application/json"
                },
                json={
                    "model": self.model,
                    "input": text,
                    "voice": self.voice,
                    "speed": self.speed,
                    "response_format": "mp3"
                }
            )
            response.raise_for_status()
            return response.content

    async def list_voices(self) -> list[dict]:
        return [
            {"id": "nova", "name": "Nova (warm female)", "language": "en"},
            {"id": "shimmer", "name": "Shimmer (expressive female)", "language": "en"},
            {"id": "onyx", "name": "Onyx (deep male)", "language": "en"},
            {"id": "fable", "name": "Fable (British male)", "language": "en"},
            {"id": "alloy", "name": "Alloy (neutral)", "language": "en"},
            {"id": "echo", "name": "Echo (male)", "language": "en"},
        ]

    async def health_check(self) -> bool:
        if not self.api_key or self.api_key.strip() == "":
            return False
        # Don't make a real API call just to check — assume healthy if key is set
        return True
```

Add to `requirements.txt` (already included via openai package — no new dependency needed, uses direct HTTP).

### Priority 2 (best local): Kokoro ONNX — `backend/providers/tts/kokoro_provider.py`

Kokoro is a genuinely impressive local model — it sounds natural without any internet or API key. This should be the default when the user doesn't have an OpenAI key.

```python
import asyncio
import tempfile
import os
from .base import BaseTTSProvider

class KokoroProvider(BaseTTSProvider):
    VOICES = {
        "af_heart": "Heart (warm American female)",
        "af_bella": "Bella (American female)",
        "af_sarah": "Sarah (American female)",
        "am_adam": "Adam (American male)",
        "am_michael": "Michael (American male)",
        "bf_emma": "Emma (British female)",
        "bm_george": "George (British male)",
    }

    def __init__(self, voice: str = "af_heart", speed: float = 1.0):
        self.voice = voice
        self.speed = speed
        self._kokoro = None
        self._available = False
        self._try_import()

    def _try_import(self):
        try:
            from kokoro_onnx import Kokoro
            import soundfile as sf
            self._Kokoro = Kokoro
            self._sf = sf
            self._available = True
        except ImportError:
            self._available = False

    @property
    def provider_name(self) -> str:
        return "kokoro"

    def _synthesize_sync(self, text: str) -> bytes:
        if self._kokoro is None:
            self._kokoro = self._Kokoro("kokoro-v0_19.onnx", "voices.json")
        
        samples, sample_rate = self._kokoro.create(
            text, voice=self.voice, speed=self.speed, lang="en-us"
        )
        
        with tempfile.NamedTemporaryFile(suffix=".wav", delete=False) as f:
            tmp_path = f.name
        
        try:
            self._sf.write(tmp_path, samples, sample_rate)
            with open(tmp_path, "rb") as f:
                return f.read()
        finally:
            os.unlink(tmp_path)

    async def synthesize(self, text: str) -> bytes:
        if not self._available:
            raise ImportError(
                "Kokoro not installed. Run: pip install kokoro-onnx soundfile\n"
                "Also download models: python -c \"from kokoro_onnx import Kokoro; Kokoro.from_pretrained()\""
            )
        loop = asyncio.get_event_loop()
        return await loop.run_in_executor(None, self._synthesize_sync, text)

    async def list_voices(self) -> list[dict]:
        return [{"id": k, "name": v, "language": "en"} for k, v in self.VOICES.items()]

    async def health_check(self) -> bool:
        return self._available
```

Install command: `pip install kokoro-onnx soundfile`

### Priority 3: ElevenLabs (keep as-is from original prompt, already excellent)

### Priority 4: edge-tts (fallback for when no API key + Kokoro not installed)

### Priority 5: pyttsx3 (last resort only — sounds robotic, label it clearly in the UI)

### Updated config defaults

```json
{
  "tts": {
    "active_provider": "openai_tts",
    "providers": {
      "openai_tts": {
        "api_key": "",
        "voice": "nova",
        "model": "tts-1-hd",
        "speed": 1.0,
        "enabled": true
      },
      "kokoro": {
        "voice": "af_heart",
        "speed": 1.0,
        "enabled": true
      },
      "elevenlabs": {
        "api_key": "",
        "voice_id": "21m00Tcm4TlvDq8ikWAM",
        "model_id": "eleven_monolingual_v1",
        "enabled": false
      },
      "edge_tts": {
        "voice": "en-US-JennyNeural",
        "rate": "+0%",
        "pitch": "+0Hz",
        "enabled": true
      },
      "pyttsx3": {
        "rate": 175,
        "volume": 1.0,
        "voice_index": 0,
        "enabled": true
      }
    }
  }
}
```

### Updated TTSManager auto-selection logic

On startup, TTSManager should pick the active provider in this order:
1. If `openai_tts.api_key` is set and non-empty → use `openai_tts`
2. Else if Kokoro ONNX is importable (`health_check()` returns True) → use `kokoro`
3. Else if `elevenlabs.api_key` is set → use `elevenlabs`
4. Else → fall back to `edge_tts`

This means users get the best available provider automatically, without configuring anything.

---

## CHANGE 2: Updated requirements.txt

Add to `backend/requirements.txt`:
```
# Kokoro TTS (optional, for high-quality local voice)
# Install separately: pip install kokoro-onnx soundfile
```
Note: kokoro-onnx is optional. Don't add it to requirements.txt directly as it requires model downloads. Instead, add instructions in README and a setup script option.

---

## CHANGE 3: Rewrite ALL Mode System Prompts for Spoken Audio

This is the most important change. Replace all 7 mode system prompts with these versions that explicitly produce speech-optimised scripts.

The key rules to embed in every prompt:
- Short sentences. Never more than 20 words per sentence.
- Use contractions: "it's", "don't", "you'll", "that's", "there's"
- No bullet points, numbered lists, or headers — these sound robotic when read aloud
- Natural connective tissue: "So...", "Now here's the thing...", "What's interesting is...", "Think about it this way..."
- Pause markers using ellipses (...) and em dashes (—) for natural breath points
- Speak TO the listener, not AT them
- Vary sentence length — mix short punchy sentences with longer ones

```python
MODES = {
    "verbatim": {
        "name": "Read As Written",
        "description": "Content read faithfully, rewritten for natural audio",
        "system_prompt": """You convert written content into a natural-sounding audio script.

CRITICAL — this will be read by a text-to-speech system. Your job is to make it sound like a real person speaking, not a robot reading.

Rules for natural speech:
- Keep sentences SHORT. Maximum 20 words each. Vary the length.
- Use contractions always: it's, don't, can't, you'll, that's, there's, we're, they've
- Remove ALL markdown: no **, no #, no -, no *, no backticks
- Replace code blocks with spoken descriptions: "Here's what the code does — it takes the input, then..."
- Remove URLs entirely or say "at the link mentioned in the article"
- Use natural pauses: ellipses (...) for a beat, em dashes (—) for a stronger pause
- Start mid-thought where it feels natural, like a person picking up a conversation
- End with a landing: one clear sentence that wraps it up

Output ONLY the narration script. Nothing else. No meta-text. No "Here is the script:"."""
    },

    "teacher": {
        "name": "Teacher Mode",
        "description": "Explains like a patient, engaging human teacher",
        "system_prompt": """You are creating a spoken audio lesson — like a great podcast, not a textbook being read aloud.

Your voice should be warm, engaging, and human. You're talking to one person, not presenting to a class.

CRITICAL — this will be spoken by a TTS engine. Write EXACTLY as a human would speak it.

Rules for natural speech:
- Short sentences. Mix them up — some punchy and short, some that build a little.
- Use contractions everywhere: it's, you'll, don't, here's, that's, they've, what's
- Natural transitions: "So...", "Now here's where it gets interesting...", "Think about it this way...", "The thing is...", "And here's the part most people miss..."
- Analogies that feel spontaneous: "It's kind of like when you..." "Think of it as..."
- Address the listener as "you" throughout
- Natural em-dash pauses — like this — for emphasis
- Ellipses for thinking pauses: "And the reason is... well, it's actually simpler than you'd expect."
- End with a payoff: one crisp sentence the listener will remember

No bullet points. No numbered lists. No headers. Pure spoken word.
Output ONLY the narration script."""
    },

    "summary": {
        "name": "Executive Summary",
        "description": "Under 90 seconds. Key points only.",
        "system_prompt": """You're creating a spoken briefing — like something you'd hear on a quality news podcast. Tight, clear, and human.

Target: under 90 seconds of speaking time. That's roughly 200-225 words.

CRITICAL — spoken word rules:
- Short sentences. Never more than 20 words.
- Contractions always: it's, here's, that's, there's, don't, you'll
- No lists, no bullets, no numbers read aloud in a robotic sequence. Weave the points into flowing speech.
- Natural openers: "Here's what matters here...", "The short version is...", "Three things stand out..."
- Connect points with: "And...", "But here's the thing...", "On top of that...", "What's more..."
- One punchy closing line.

Structure (but spoken naturally, not announced):
- One sentence on what this is about
- The two or three things that actually matter
- Any important numbers, woven in naturally
- What to do or think about next

Output ONLY the narration script."""
    },

    "beginner": {
        "name": "Beginner Mode",
        "description": "Zero assumed knowledge. Friendly and clear.",
        "system_prompt": """You're explaining this to someone who's completely new to it — like a knowledgeable friend helping them understand, not a teacher lecturing.

CRITICAL — this is spoken audio. Write the way people actually talk.

Rules:
- Short, clear sentences. Keep them simple.
- Contractions always: it's, don't, you're, that's, here's, we've, they'll
- Define every technical term the moment you use it — in the same breath: "...which is basically just a fancy way of saying..."
- Everyday analogies. Cooking. Driving. Building with Lego. Things everyone has done.
- Reassurance when needed: "This might sound complicated, but stay with me — it's actually pretty straightforward once you see it."
- Check in with the listener: "You might be wondering..." "Good question if you are — here's why..."
- Celebrate when something clicks: "And that's actually the whole idea. Once you've got that, everything else makes sense."
- End with a confidence-building summary: what they now understand that they didn't before.

No lists. No headers. No formal structure. Just a smart friend explaining something over coffee.
Output ONLY the narration script."""
    },

    "expert": {
        "name": "Expert Mode",
        "description": "Dense and technical. No hand-holding.",
        "system_prompt": """You're briefing a senior practitioner — someone who already knows this domain. Be dense, precise, and direct.

CRITICAL — even for experts, spoken audio needs to sound human.

Rules:
- Short sentences still work better for audio. Keep them crisp.
- Skip all basics. Don't define standard terminology.
- Lead with what's novel, non-obvious, or counterintuitive.
- Contractions are fine even in technical contexts: it's, that's, here's, don't, won't
- Get straight to the point. No warm-up. No "In this audio..."
- Discuss tradeoffs, failure modes, edge cases, performance characteristics
- Compare to alternatives the listener will know
- Call out what's commonly misunderstood or oversimplified
- End with the sharpest insight or the most important open question

No fluff. No repetition. No hand-holding. Dense signal.
Output ONLY the narration script."""
    },

    "founder": {
        "name": "Founder Mode",
        "description": "Business implications, opportunities, threats.",
        "system_prompt": """You're a sharp advisor giving a founder a quick strategic read on this content — the kind of thing you'd say walking between meetings.

CRITICAL — spoken audio rules. Be direct and human-sounding.

Rules:
- Short sentences. Punchy. No padding.
- Contractions: it's, there's, that's, don't, here's, they've, you'll
- Lead with the business implication, not the technology
- Be opinionated. Don't hedge everything. A good advisor has a take.
- Natural transitions: "So what does this mean for you?", "Here's the play...", "The risk is...", "The opportunity is..."
- Call the move: what would a smart founder do with this information?
- Name the competitive dynamic, the timing signal, the potential moat
- End with a sharp one-liner: the thing to keep in mind

No passive voice. No corporate speak. No "leveraging synergies." Talk like a human.
Output ONLY the narration script."""
    },

    "interview_prep": {
        "name": "Interview Prep",
        "description": "Be ready to discuss this in an interview.",
        "system_prompt": """You're a technical interview coach giving spoken preparation advice — like a friend who just aced the interview walking you through what to say.

CRITICAL — spoken audio rules. Sound like a mentor, not a textbook.

Rules:
- Short sentences that are easy to remember and repeat
- Contractions: it's, don't, you'll, here's, that's, they'll, we're
- Conversational tone: "So when they ask you this — and they will — here's how to frame it..."
- Make concepts sticky with mnemonic structures: "Think of it in three parts..." "The order matters here..."
- Be honest about what's actually tested vs. what sounds impressive: "Interviewers rarely go deeper than this, but if they do..."
- Warn about gotchas: "A lot of people trip up here because..."
- Give the practice-answer framing, not just facts: "You'd want to say something like..."
- End with the three things they absolutely must know cold

Natural spoken rhythm throughout. No lists that sound like lists.
Output ONLY the narration script."""
    }
}
```

---

## CHANGE 4: Add Speech-Naturalness Post-Processing

Add this method to `ScriptGenerator` to clean up any remaining un-spoken patterns the LLM might have left in:

```python
def _clean_for_speech(self, script: str) -> str:
    """Remove patterns that sound robotic when spoken."""
    import re
    
    # Remove markdown bold/italic
    script = re.sub(r'\*{1,3}(.+?)\*{1,3}', r'\1', script)
    script = re.sub(r'_{1,3}(.+?)_{1,3}', r'\1', script)
    
    # Remove markdown headers
    script = re.sub(r'^#{1,6}\s+', '', script, flags=re.MULTILINE)
    
    # Remove bullet points and replace with natural flow
    script = re.sub(r'^\s*[-*•]\s+', '', script, flags=re.MULTILINE)
    script = re.sub(r'^\s*\d+\.\s+', '', script, flags=re.MULTILINE)
    
    # Remove code fences
    script = re.sub(r'```[\s\S]*?```', '', script)
    script = re.sub(r'`([^`]+)`', r'\1', script)
    
    # Remove URLs
    script = re.sub(r'https?://\S+', 'the link', script)
    
    # Collapse multiple blank lines
    script = re.sub(r'\n{3,}', '\n\n', script)
    
    # Remove lines that are only punctuation or very short
    lines = [line for line in script.split('\n') if len(line.strip()) > 3 or line.strip() == '']
    script = '\n'.join(lines)
    
    return script.strip()
```

Update `generate()` to call this:
```python
async def generate(self, content: str, mode: str, max_chars: int = 8000) -> str:
    prepared = self.cleaner.prepare(content, max_chars)
    mode_config = get_mode(mode)
    user_prompt = f"Transform this content into an audio script:\n\n{prepared}"
    script = await self.llm_manager.generate(mode_config["system_prompt"], user_prompt)
    return self._clean_for_speech(script)  # ← add this
```

---

## CHANGE 5: Update Settings UI to Highlight Voice Quality

In the TTS settings section, add quality labels next to each provider so users understand the tradeoffs:

- OpenAI TTS `tts-1-hd` → "⭐ Most natural — sounds like a real person (requires OpenAI API key)"
- Kokoro ONNX → "⭐ Best local option — high quality, no internet needed (requires install)"
- ElevenLabs → "⭐ Premium option — most expressive (requires ElevenLabs API key)"
- edge-tts → "Good quality — Microsoft neural voices (requires internet)"
- pyttsx3 → "Basic — fully offline fallback (sounds synthetic)"

Also add a "Test Voice" button prominently that synthesizes the sentence:
`"Hey! So I've been reading about this, and honestly, there are a few things here that I think you'll find really useful."`

This sentence has contractions, natural rhythm, and conversational markers — it's a good test of whether the voice sounds human.

---

## CHANGE 6: Add Voice Setup Guide to README

Add a "Getting the best voice quality" section to README.md:

```markdown
## Getting the best voice quality

Audiosco picks the best available voice automatically. Here's what it looks for and how to unlock each tier:

### Option 1 — OpenAI TTS (recommended, easy setup)
If you already have an OpenAI API key, this is the fastest path to a human-sounding voice.
1. Open the Audiosco extension → Settings → TTS Provider
2. Select "OpenAI TTS"
3. Paste your API key
4. Choose a voice: `nova` (warm female) or `onyx` (deep male) are most natural
5. Select model: `tts-1-hd` for best quality, `tts-1` for faster response

Cost: roughly $0.015 per 1,000 characters — a 5-minute audio piece costs about $0.05.

### Option 2 — Kokoro (local, no internet, no API key)
High quality local voice. Runs entirely on your machine.
```bash
pip install kokoro-onnx soundfile
python -c "from kokoro_onnx import Kokoro; Kokoro.from_pretrained()"
```
Then restart the Audiosco backend. It will auto-detect Kokoro.

### Option 3 — ElevenLabs (most expressive)
The most emotionally expressive option. Free tier: 10,000 characters/month.
1. Sign up at elevenlabs.io
2. Get your API key from Profile → API Keys
3. Set it in Audiosco Settings → TTS → ElevenLabs

### Fallback — edge-tts
No setup needed. Uses Microsoft's neural voices over the internet.
Good quality but noticeably synthetic on longer content.

### Last resort — pyttsx3
Fully offline. No internet, no API key. Sounds quite robotic.
Only recommended if you have no internet connection.
```

---

## Summary of Changes

Apply these changes in this order before building:
1. Add `openai_tts_provider.py` (new file)
2. Update `kokoro_provider.py` (full rewrite)
3. Update `config.py` defaults (new TTS priority order)
4. Update `providers/tts/manager.py` (auto-selection logic)
5. Replace ALL 7 mode system prompts in `processing/modes.py`
6. Add `_clean_for_speech()` to `processing/script_generator.py`
7. Update settings UI labels
8. Update README with voice quality guide



# Audiosco — Adaptive Audio + User Controls Patch

Prepend this to the main build prompt. It adds the listener profile system, SSML-aware
script generation, SSML-capable TTS providers, and a fully redesigned player with
fine-grained user controls.

---

## New Files to Create

```
audiosco/
├── backend/
│   ├── profile/
│   │   ├── __init__.py
│   │   ├── profile_store.py       ← stores and loads listener profile
│   │   ├── signal_processor.py    ← processes behavioral signals, updates profile
│   │   └── prompt_builder.py      ← builds dynamic LLM context from profile
│   ├── providers/tts/
│   │   ├── azure_tts_provider.py  ← Azure Neural TTS (full SSML support)
│   │   └── google_tts_provider.py ← Google Cloud TTS (full SSML support)
│   └── processing/
│       └── ssml_generator.py      ← validates + enriches SSML output from LLM
└── extension/
    └── profile/
        ├── profile.html           ← full profile / preferences page
        ├── profile.js
        └── profile.css
```

---

## TASK A: Listener Profile Store — `backend/profile/profile_store.py`

This is the single source of truth for everything known about the listener.
Stored at `~/.audiosco/profile.json`. Separate from `config.json` (which is system settings).

**Profile schema:**
```json
{
  "version": 1,
  "created_at": "ISO8601",
  "updated_at": "ISO8601",
  "expertise": {
    "software_engineering": "expert",
    "machine_learning": "intermediate",
    "business": "beginner",
    "finance": "novice",
    "science": "intermediate",
    "medicine": "novice",
    "law": "novice",
    "design": "intermediate",
    "marketing": "beginner",
    "data": "intermediate"
  },
  "listening_preferences": {
    "base_speed": 1.0,
    "pause_density": "normal",
    "pause_multiplier": 1.0,
    "emphasis_style": "moderate",
    "script_density": "conversational",
    "preferred_session_minutes": 8,
    "use_ssml": true,
    "voice_warmth": "warm"
  },
  "behavioral": {
    "total_sessions": 0,
    "total_minutes_listened": 0.0,
    "avg_completion_rate": 0.0,
    "avg_rewinds_per_minute": 0.0,
    "avg_speed_used": 1.0,
    "speed_change_pattern": "stable",
    "domain_rewind_rates": {},
    "domain_completion_rates": {},
    "last_10_speeds": [],
    "last_10_completion_rates": []
  },
  "calibration_done": false
}
```

**Class `ProfileStore`:**

`__init__()` — set `self.path = Path.home() / ".audiosco" / "profile.json"`, call `load()`

`load()` — read JSON from disk. If missing, write defaults and return. Merge with defaults so new fields added in future versions are always present.

`save()` — write to disk with `updated_at` timestamp.

`get_expertise(domain: str) -> str` — return expertise level for domain, default `"intermediate"` if unknown.

`update_expertise(domain: str, level: str)` — set expertise level, save. Valid levels: `"novice"`, `"beginner"`, `"intermediate"`, `"expert"`.

`update_preferences(prefs: dict)` — deep merge into `listening_preferences`, save.

`record_session(session_data: dict)` — update behavioral stats:
- Increment `total_sessions`
- Add `duration_minutes` to `total_minutes_listened`
- Rolling average for `avg_completion_rate` (last 20 sessions)
- Rolling average for `avg_rewinds_per_minute` (last 20 sessions)
- Update `avg_speed_used`
- Update per-domain stats if `domain` key present in session_data
- Detect `speed_change_pattern`: "increasing" if last 5 speeds trend up, "decreasing" if down, "stable" otherwise
- Save

`get_listening_context() -> dict` — return a flat dict summarising the profile for use in prompts:
```python
{
  "pace": "slow" if avg_speed < 0.9 else "fast" if avg_speed > 1.2 else "normal",
  "rewind_frequency": "high" if avg_rewinds > 0.5 else "low" if avg_rewinds < 0.1 else "medium",
  "completion_tendency": "high" if avg_completion > 0.8 else "low" if avg_completion < 0.4 else "medium",
  "preferred_density": profile["listening_preferences"]["script_density"],
  "pause_preference": profile["listening_preferences"]["pause_density"],
  "pause_multiplier": profile["listening_preferences"]["pause_multiplier"],
  "use_ssml": profile["listening_preferences"]["use_ssml"],
  "calibration_done": profile["calibration_done"]
}
```

---

## TASK B: Signal Processor — `backend/profile/signal_processor.py`

Processes raw behavioral signals from the extension and decides what to update in the profile.

**Class `SignalProcessor`:**

`__init__(self, profile_store: ProfileStore)`

`async process(signal: dict)` — handle these signal types:

`signal.type == "session_end"`:
```python
# signal fields: duration_seconds, completion_rate, rewind_count, 
#                speed_used, mode, domain (optional), url
session_data = {
    "duration_minutes": signal["duration_seconds"] / 60,
    "completion_rate": signal["completion_rate"],
    "rewinds_per_minute": signal["rewind_count"] / max(signal["duration_seconds"] / 60, 0.1),
    "speed_used": signal["speed_used"],
    "domain": signal.get("domain", "unknown")
}
profile_store.record_session(session_data)
```

`signal.type == "rewind"`:
```python
# signal fields: position_seconds, total_duration_seconds, rewind_amount_seconds
# Just log it — aggregated at session_end
```

`signal.type == "speed_change"`:
```python
# signal fields: from_speed, to_speed, position_seconds, total_duration_seconds
# Infer: if user increases speed early → content is too simple
# If user decreases speed → content is too complex
# Store for pattern analysis at session end
```

`signal.type == "explicit_feedback"`:
```python
# signal fields: rating (1-5), dimension ("pace"|"complexity"|"overall"), session_id
# Update preferences based on rating:
if dimension == "pace":
    if rating <= 2:  # too slow
        prefs["base_speed"] = min(prefs["base_speed"] + 0.1, 2.0)
    elif rating >= 4:  # too fast
        prefs["base_speed"] = max(prefs["base_speed"] - 0.1, 0.5)
elif dimension == "complexity":
    if rating <= 2:  # too complex
        # Nudge toward more pauses and simpler phrasing
        prefs["pause_density"] = "generous"
        prefs["script_density"] = "simple"
    elif rating >= 4:  # too simple
        prefs["script_density"] = "dense"
        prefs["pause_density"] = "minimal"
profile_store.update_preferences(prefs)
```

`signal.type == "expertise_update"`:
```python
# signal fields: domain, level
profile_store.update_expertise(signal["domain"], signal["level"])
```

---

## TASK C: Dynamic Prompt Builder — `backend/profile/prompt_builder.py`

Constructs the adaptive context block that gets prepended to every LLM system prompt.

**Class `PromptBuilder`:**

`__init__(self, profile_store: ProfileStore)`

`build_context(self, mode: str, content_domain: str = None, tts_supports_ssml: bool = False) -> str`:

```python
def build_context(self, mode, content_domain=None, tts_supports_ssml=False):
    ctx = self.profile_store.get_listening_context()
    expertise = self.profile_store.get_expertise(content_domain or "general")
    prefs = self.profile_store.data["listening_preferences"]
    behavioral = self.profile_store.data["behavioral"]

    # Build the adaptive context paragraph
    lines = ["=== LISTENER PROFILE (adapt your entire output to this) ==="]

    # Expertise
    expertise_instructions = {
        "novice":       "The listener has no background in this topic. Define every term. Use simple everyday analogies only.",
        "beginner":     "The listener knows a little but needs clear explanations. Avoid jargon or define it immediately. Use analogies.",
        "intermediate": "The listener has working knowledge. Light explanations are fine. Skip absolute basics.",
        "expert":       "The listener is a practitioner. Skip basics entirely. Focus on nuance, edge cases, and non-obvious points."
    }
    lines.append(f"Expertise in this topic: {expertise} — {expertise_instructions[expertise]}")

    # Behavioral signals
    if behavioral["total_sessions"] > 3:
        if ctx["rewind_frequency"] == "high":
            lines.append("This listener rewinds often. Use shorter sentences, more pauses, and clearer signposting. Say 'let me repeat that' before key points.")
        elif ctx["rewind_frequency"] == "low":
            lines.append("This listener rarely rewinds. You can be denser and trust they're keeping up.")
        
        if ctx["completion_tendency"] == "low":
            lines.append("This listener often stops early. Front-load the most important content. Be concise.")
        
        if ctx["pace"] == "fast":
            lines.append("This listener prefers fast content. Keep explanations tight, skip padding.")
        elif ctx["pace"] == "slow":
            lines.append("This listener prefers a measured pace. Give ideas room to breathe.")

    # Script style
    density_instructions = {
        "simple":          "Use simple words only. Short sentences. One idea per sentence.",
        "conversational":  "Conversational, warm, human. Mix short and medium sentences.",
        "dense":           "Information-dense. No filler. Assume listener can keep up.",
    }
    density = prefs.get("script_density", "conversational")
    lines.append(f"Script style: {density_instructions.get(density, density_instructions['conversational'])}")

    # Pause guidance
    pause_instructions = {
        "minimal":  "Use very few pauses — only at major topic changes.",
        "normal":   "Use natural pauses at sentence boundaries and before key points.",
        "generous": "Use generous pauses throughout. The listener needs time to process.",
    }
    pause = prefs.get("pause_density", "normal")
    pause_mult = prefs.get("pause_multiplier", 1.0)

    if tts_supports_ssml:
        lines.append("\n=== SSML REQUIREMENTS ===")
        lines.append("Output the script with embedded SSML markup. Rules:")
        lines.append("- Wrap ALL output in <speak>...</speak>")
        lines.append("- Use <break time='Xms'/> for pauses. Short=300ms, Medium=600ms, Long=1000ms, Breath=150ms")
        
        # Scale pauses by user's multiplier and preference
        short = int(300 * pause_mult)
        medium = int(600 * pause_mult)
        long_p = int(1000 * pause_mult)
        
        if pause == "minimal":
            lines.append(f"- Minimal pauses: only use <break time='{medium}ms'/> between major sections")
        elif pause == "generous":
            lines.append(f"- Generous pauses: <break time='{short}ms'/> between sentences, <break time='{long_p}ms'/> between ideas")
        else:
            lines.append(f"- Normal pauses: <break time='{short}ms'/> breathing pauses, <break time='{medium}ms'/> between ideas, <break time='{long_p}ms'/> at major transitions")
        
        lines.append(f"- Use <prosody rate='85%'>...</prosody> around complex explanations")
        lines.append(f"- Use <prosody rate='105%'>...</prosody> for simple/transitional sentences")
        lines.append(f"- Use <emphasis level='moderate'>key term</emphasis> for the single most important phrase per paragraph")
        lines.append(f"- Add <break time='{medium}ms'/> BEFORE and AFTER every analogy")
        lines.append(f"- For definitions: slow down — <prosody rate='88%'><emphasis level='moderate'>term</emphasis> — means X</prosody>")
        lines.append(f"- NEVER use markdown, headers, bullets — only SSML tags and plain text")
        lines.append(f"- Validate: every <prosody> must be closed. Every <break/> is self-closing.")
        
        if expertise in ("novice", "beginner"):
            lines.append(f"- Extra rule: add <break time='{long_p}ms'/> after every concept introduction. Beginners need time.")
        if expertise == "expert":
            lines.append("- Extra rule: fewer pauses, normal prosody. Dense information delivery is expected.")
    else:
        lines.append(f"Pause guidance: {pause_instructions.get(pause, pause_instructions['normal'])} (plain text — TTS does not support SSML)")

    lines.append("=== END LISTENER PROFILE ===\n")
    return "\n".join(lines)
```

`detect_domain(content: str, url: str) -> str`:
- Simple heuristic: check URL TLD and path for known domains
- URL contains "aws", "cloud", "docker", "github", "python", "js" → "software_engineering"
- URL contains "arxiv", "research", "paper", "journal" → "science"
- URL contains "bloomberg", "wsj", "economist", "finance" → "finance"
- URL contains "techcrunch", "startup", "vc", "venture" → "business"
- Fallback: count domain-specific keywords in first 500 chars of content
- Return detected domain string or `None`

---

## TASK D: SSML Generator — `backend/processing/ssml_generator.py`

Post-processes LLM output to ensure SSML is valid and adds fallback handling.

**Class `SSMLGenerator`:**

`validate_and_clean(ssml_text: str) -> str`:
1. If text doesn't start with `<speak>`, wrap it: `<speak>{text}</speak>`
2. Fix common LLM mistakes:
   - `<break time="600ms">` → `<break time="600ms"/>` (self-closing)
   - Unclosed `<prosody>` tags → close them
   - Remove any markdown inside SSML (`**bold**`, `# header`, etc.)
   - Strip any text before `<speak>` or after `</speak>`
3. Return cleaned SSML string

`ssml_to_plain(ssml_text: str) -> str`:
- Strip all SSML tags, return plain text
- Use for TTS providers that don't support SSML
- Use `re.sub(r'<[^>]+>', '', ssml_text)` then clean whitespace

`estimate_duration_seconds(text: str, speed: float = 1.0) -> float`:
- Rough estimate: 150 words per minute at 1.0x speed
- Count words, calculate duration adjusted for speed
- Used for progress bar estimation

---

## TASK E: Azure Neural TTS — `backend/providers/tts/azure_tts_provider.py`

Azure has the best SSML support of any TTS provider. Requires Azure Speech key and region.

```python
import httpx
import asyncio
from .base import BaseTTSProvider

class AzureTTSProvider(BaseTTSProvider):
    # Best neural voices for naturalness
    VOICES = {
        "en-US-JennyNeural": "Jenny (warm American female)",
        "en-US-GuyNeural": "Guy (American male)",
        "en-US-AriaNeural": "Aria (expressive American female)",
        "en-US-DavisNeural": "Davis (American male)",
        "en-GB-SoniaNeural": "Sonia (British female)",
        "en-GB-RyanNeural": "Ryan (British male)",
        "en-AU-NatashaNeural": "Natasha (Australian female)",
        "en-IN-NeerjaNeural": "Neerja (Indian female)",
    }
    
    def __init__(self, api_key: str, region: str, voice: str = "en-US-JennyNeural"):
        self.api_key = api_key
        self.region = region
        self.voice = voice
        self._token = None
        self._token_expires = 0

    @property
    def provider_name(self) -> str:
        return "azure_tts"

    async def _get_token(self) -> str:
        import time
        if self._token and time.time() < self._token_expires - 60:
            return self._token
        async with httpx.AsyncClient(timeout=10.0) as client:
            resp = await client.post(
                f"https://{self.region}.api.cognitive.microsoft.com/sts/v1.0/issueToken",
                headers={"Ocp-Apim-Subscription-Key": self.api_key}
            )
            resp.raise_for_status()
            self._token = resp.text
            self._token_expires = time.time() + 600  # tokens last 10 min
            return self._token

    async def synthesize(self, text: str) -> bytes:
        # If text already has <speak> wrapper, use as-is; else wrap in SSML
        if text.strip().startswith("<speak"):
            ssml = text
        else:
            ssml = f"""<speak version='1.0' xml:lang='en-US'>
  <voice name='{self.voice}'>{text}</voice>
</speak>"""
        
        token = await self._get_token()
        async with httpx.AsyncClient(timeout=60.0) as client:
            resp = await client.post(
                f"https://{self.region}.tts.speech.microsoft.com/cognitiveservices/v1",
                headers={
                    "Authorization": f"Bearer {token}",
                    "Content-Type": "application/ssml+xml",
                    "X-Microsoft-OutputFormat": "audio-24khz-96kbitrate-mono-mp3",
                    "User-Agent": "Audiosco/1.0"
                },
                content=ssml.encode("utf-8")
            )
            resp.raise_for_status()
            return resp.content

    async def list_voices(self) -> list[dict]:
        return [{"id": k, "name": v, "language": "en"} for k, v in self.VOICES.items()]

    async def health_check(self) -> bool:
        if not self.api_key or not self.region:
            return False
        try:
            await self._get_token()
            return True
        except Exception:
            return False
```

---

## TASK F: Google Cloud TTS — `backend/providers/tts/google_tts_provider.py`

Google's WaveNet and Neural2 voices are very natural. Uses their REST API directly.

```python
import httpx
import base64
from .base import BaseTTSProvider

class GoogleTTSProvider(BaseTTSProvider):
    VOICES = {
        "en-US-Neural2-F": "Neural2 F (American female, natural)",
        "en-US-Neural2-D": "Neural2 D (American male, natural)",
        "en-US-Neural2-J": "Neural2 J (American male, warm)",
        "en-GB-Neural2-A": "Neural2 A (British female)",
        "en-GB-Neural2-B": "Neural2 B (British male)",
        "en-AU-Neural2-A": "Neural2 A (Australian female)",
        "en-IN-Neural2-A": "Neural2 A (Indian female)",
    }
    
    def __init__(self, api_key: str, voice: str = "en-US-Neural2-F", language_code: str = "en-US"):
        self.api_key = api_key
        self.voice = voice
        self.language_code = language_code

    @property
    def provider_name(self) -> str:
        return "google_tts"

    async def synthesize(self, text: str) -> bytes:
        # Google supports SSML as input type
        is_ssml = text.strip().startswith("<speak")
        payload = {
            "input": {"ssml": text} if is_ssml else {"text": text},
            "voice": {
                "languageCode": self.language_code,
                "name": self.voice
            },
            "audioConfig": {
                "audioEncoding": "MP3",
                "speakingRate": 1.0,
                "pitch": 0.0,
                "volumeGainDb": 0.0
            }
        }
        async with httpx.AsyncClient(timeout=60.0) as client:
            resp = await client.post(
                f"https://texttospeech.googleapis.com/v1/text:synthesize?key={self.api_key}",
                json=payload
            )
            resp.raise_for_status()
            audio_content = resp.json()["audioContent"]
            return base64.b64decode(audio_content)

    async def list_voices(self) -> list[dict]:
        return [{"id": k, "name": v, "language": "en"} for k, v in self.VOICES.items()]

    async def health_check(self) -> bool:
        if not self.api_key:
            return False
        try:
            async with httpx.AsyncClient(timeout=5.0) as client:
                resp = await client.get(
                    f"https://texttospeech.googleapis.com/v1/voices?key={self.api_key}&languageCode=en-US"
                )
                return resp.status_code == 200
        except Exception:
            return False
```

---

## TASK G: Updated Config Defaults

Add to config.json default structure:

```json
{
  "tts": {
    "providers": {
      "azure_tts": {
        "api_key": "",
        "region": "eastus",
        "voice": "en-US-JennyNeural",
        "enabled": false
      },
      "google_tts": {
        "api_key": "",
        "voice": "en-US-Neural2-F",
        "language_code": "en-US",
        "enabled": false
      }
    }
  }
}
```

**Updated TTSManager auto-selection priority:**
1. Azure TTS (if api_key + region set) — best SSML support
2. Google TTS (if api_key set) — excellent SSML support
3. OpenAI TTS (if api_key set) — natural but no SSML
4. Kokoro (if installed) — natural, local, no SSML
5. ElevenLabs (if api_key set) — expressive, limited SSML
6. edge-tts — decent fallback
7. pyttsx3 — emergency offline fallback

Add property `TTSManager.active_supports_ssml() -> bool`:
```python
def active_supports_ssml(self) -> bool:
    return self._active_name in ("azure_tts", "google_tts")
```

---

## TASK H: Updated Script Generator — `backend/processing/script_generator.py`

Integrate profile-aware prompt building and SSML generation.

```python
class ScriptGenerator:
    def __init__(self, llm_manager, cleaner, profile_store=None, tts_manager=None):
        self.llm_manager = llm_manager
        self.cleaner = cleaner
        self.profile_store = profile_store
        self.tts_manager = tts_manager
        self.ssml_gen = SSMLGenerator()
        self.prompt_builder = PromptBuilder(profile_store) if profile_store else None

    async def generate(self, content: str, mode: str, url: str = "",
                       max_chars: int = 8000) -> dict:
        """
        Returns dict: {
            "script": str,        # plain text always
            "ssml": str | None,   # SSML version if TTS supports it
            "mode": str,
            "mode_name": str,
            "word_count": int,
            "estimated_duration_seconds": float,
            "provider_used": str,
            "ssml_used": bool,
            "domain": str | None
        }
        """
        prepared = self.cleaner.prepare(content, max_chars)
        mode_config = get_mode(mode)
        supports_ssml = self.tts_manager.active_supports_ssml() if self.tts_manager else False

        # Detect content domain for profile lookup
        domain = None
        if self.prompt_builder:
            domain = self.prompt_builder.detect_domain(content, url)

        # Build adaptive context prefix
        context_block = ""
        if self.prompt_builder and self.profile_store:
            context_block = self.prompt_builder.build_context(
                mode=mode,
                content_domain=domain,
                tts_supports_ssml=supports_ssml
            )

        # Combine: adaptive context + mode system prompt
        full_system_prompt = f"{context_block}\n{mode_config['system_prompt']}"

        user_prompt = f"Transform this content into an audio script:\n\n{prepared}"
        raw_output = await self.llm_manager.generate(full_system_prompt, user_prompt)

        if supports_ssml:
            ssml = self.ssml_gen.validate_and_clean(raw_output)
            plain = self.ssml_gen.ssml_to_plain(ssml)
        else:
            ssml = None
            plain = self._clean_for_speech(raw_output)

        speed = 1.0
        if self.profile_store:
            speed = self.profile_store.data["listening_preferences"].get("base_speed", 1.0)

        return {
            "script": plain,
            "ssml": ssml,
            "mode": mode,
            "mode_name": mode_config["name"],
            "word_count": len(plain.split()),
            "estimated_duration_seconds": self.ssml_gen.estimate_duration_seconds(plain, speed),
            "provider_used": self.llm_manager.get_active_provider().provider_name,
            "ssml_used": ssml is not None,
            "domain": domain
        }

    def _clean_for_speech(self, text: str) -> str:
        import re
        text = re.sub(r'\*{1,3}(.+?)\*{1,3}', r'\1', text)
        text = re.sub(r'_{1,3}(.+?)_{1,3}', r'\1', text)
        text = re.sub(r'^#{1,6}\s+', '', text, flags=re.MULTILINE)
        text = re.sub(r'^\s*[-*•]\s+', '', text, flags=re.MULTILINE)
        text = re.sub(r'^\s*\d+\.\s+', '', text, flags=re.MULTILINE)
        text = re.sub(r'```[\s\S]*?```', '', text)
        text = re.sub(r'`([^`]+)`', r'\1', text)
        text = re.sub(r'https?://\S+', 'the link', text)
        text = re.sub(r'\n{3,}', '\n\n', text)
        return text.strip()
```

---

## TASK I: New API Endpoints

Add to `backend/api/routes.py`:

### `GET /api/profile`
Returns current user profile (sanitized — no internal IDs).

### `POST /api/profile`
Request: partial profile update dict.
Action: deep merge into profile, save.
Response: `{"status": "ok", "updated_fields": [...]}`

### `POST /api/profile/signal`
Request:
```json
{
  "type": "session_end | rewind | speed_change | explicit_feedback | expertise_update",
  "data": { ... signal-specific fields ... }
}
```
Action: pass to `SignalProcessor.process(signal)`.
Response: `{"status": "ok", "profile_updated": bool}`

### `GET /api/profile/summary`
Returns a human-readable summary of what the system knows about the listener:
```json
{
  "sessions_listened": 42,
  "hours_listened": 6.2,
  "top_domains": ["software_engineering", "machine_learning"],
  "listening_pace": "slightly faster than average",
  "rewind_frequency": "low — you rarely need to replay",
  "adaptation_confidence": "high — profile is well-calibrated",
  "current_settings": {
    "pause_density": "normal",
    "script_density": "conversational",
    "base_speed": 1.1
  }
}
```

### `POST /api/profile/calibrate`
Request:
```json
{
  "expertise": {"software_engineering": "expert", "business": "beginner"},
  "pace_preference": "normal",
  "pause_preference": "generous",
  "sample_approved": true
}
```
Action: set `calibration_done: true`, update profile.
Response: `{"status": "ok"}`

### `POST /api/profile/reset`
Resets behavioral data but keeps expertise settings (user-declared data is precious).
Response: `{"status": "ok"}`

### Updated `POST /api/process`
Now returns extended response:
```json
{
  "script": "plain text",
  "ssml": "<speak>...ssml...</speak> or null",
  "mode": "teacher",
  "mode_name": "Teacher Mode",
  "word_count": 312,
  "estimated_duration_seconds": 124,
  "provider_used": "ollama",
  "ssml_used": true,
  "domain": "software_engineering"
}
```

### Updated `POST /api/synthesize`
Request now accepts:
```json
{
  "text": "plain text OR <speak>ssml</speak>",
  "is_ssml": false
}
```
The provider auto-detects SSML if `text` starts with `<speak`.

---

## TASK J: Enhanced Popup — Full Redesign of Controls

Replace `extension/popup/popup.html`, `popup.css`, and `popup.js` entirely.

### popup.html structure

```html
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <link rel="stylesheet" href="popup.css">
</head>
<body>

<!-- Header bar -->
<div id="header">
  <div id="logo">🎧 <span>Audiosco</span></div>
  <div id="header-right">
    <span id="status-dot" title="Backend status"></span>
    <button id="btn-profile" title="Profile & preferences">👤</button>
    <button id="btn-settings" title="Settings">⚙</button>
  </div>
</div>

<!-- Quick calibration banner (shown only before first calibration) -->
<div id="calibration-banner" class="hidden">
  <span>Set up your listener profile for smarter audio</span>
  <button id="btn-calibrate">Set up (30s)</button>
</div>

<!-- Mode chips -->
<div id="mode-row">
  <div id="mode-chips"><!-- populated by JS --></div>
</div>

<!-- Pre-session hints row (shown before listening starts) -->
<div id="pre-session" class="panel">
  <div class="hint-row">
    <label class="hint-label">I know this topic</label>
    <div id="familiarity-chips">
      <button class="hint-chip" data-familiarity="novice">Not at all</button>
      <button class="hint-chip active" data-familiarity="auto">Auto-detect</button>
      <button class="hint-chip" data-familiarity="expert">Very well</button>
    </div>
  </div>
  <div class="hint-row">
    <label class="hint-label">Length</label>
    <div id="length-chips">
      <button class="hint-chip" data-length="brief">Brief</button>
      <button class="hint-chip active" data-length="normal">Normal</button>
      <button class="hint-chip" data-length="deep">Deep dive</button>
    </div>
  </div>
  <button id="listen-btn" class="primary-btn">🎧 Listen</button>
</div>

<!-- Processing state -->
<div id="processing-panel" class="panel hidden">
  <div id="progress-track"><div id="progress-fill"></div></div>
  <div id="status-msg">Ready</div>
</div>

<!-- Player (shown while/after audio plays) -->
<div id="player-panel" class="panel hidden">

  <!-- Time + progress -->
  <div id="time-row">
    <span id="time-current">0:00</span>
    <div id="scrub-track">
      <div id="scrub-fill"></div>
      <div id="scrub-thumb"></div>
    </div>
    <span id="time-total">0:00</span>
  </div>

  <!-- Main transport -->
  <div id="transport">
    <button id="btn-rewind10" title="Rewind 10s">⏪ 10s</button>
    <button id="btn-play-pause" class="transport-main">⏸</button>
    <button id="btn-forward30" title="Skip 30s">30s ⏩</button>
  </div>

  <!-- Speed control — fine-grained slider -->
  <div id="speed-row">
    <span class="ctrl-label">Speed</span>
    <div id="speed-presets">
      <button class="speed-pre" data-speed="0.75">0.75×</button>
      <button class="speed-pre" data-speed="1" >1×</button>
      <button class="speed-pre active" data-speed="1.25">1.25×</button>
      <button class="speed-pre" data-speed="1.5" >1.5×</button>
      <button class="speed-pre" data-speed="2"   >2×</button>
    </div>
    <input type="range" id="speed-slider" min="0.5" max="2.5" step="0.05" value="1.0">
    <span id="speed-val">1.0×</span>
  </div>

  <!-- Pause density — live for next generation -->
  <div id="pause-row">
    <span class="ctrl-label">Pauses</span>
    <div id="pause-chips">
      <button class="pause-chip" data-density="minimal">Fewer</button>
      <button class="pause-chip active" data-density="normal">Normal</button>
      <button class="pause-chip" data-density="generous">More</button>
    </div>
    <span id="pause-note">applies next listen</span>
  </div>

  <!-- Complexity — re-generate shortcut -->
  <div id="complexity-row">
    <span class="ctrl-label">Complexity</span>
    <div id="complexity-chips">
      <button class="complexity-chip" data-action="simpler" title="Regenerate simpler">Simpler ↓</button>
      <button class="complexity-chip active" data-action="current">Current</button>
      <button class="complexity-chip" data-action="deeper" title="Regenerate with more detail">Deeper ↑</button>
    </div>
  </div>

  <!-- Quick feedback row -->
  <div id="feedback-row">
    <span class="ctrl-label">This listen</span>
    <div id="feedback-btns">
      <button class="fb-btn" data-rating="1" data-dim="pace" title="Too slow">🐢 Slow</button>
      <button class="fb-btn" data-rating="3" data-dim="pace" title="Good pace">✓ Pace ok</button>
      <button class="fb-btn" data-rating="1" data-dim="complexity" title="Too complex">🤯 Complex</button>
      <button class="fb-btn" data-rating="5" data-dim="complexity" title="Too simple">😴 Simple</button>
    </div>
  </div>

  <!-- Script preview (collapsible) -->
  <details id="script-details">
    <summary id="script-toggle">Show script</summary>
    <div id="script-text"></div>
    <button id="btn-copy-script" class="text-btn">Copy script</button>
  </details>

  <!-- Stop and re-listen -->
  <div id="footer-controls">
    <button id="btn-stop" class="text-btn">⏹ Stop</button>
    <button id="btn-relisten" class="text-btn">↺ Re-listen</button>
  </div>

</div>

<!-- Footer: provider info -->
<div id="status-footer">
  <span id="provider-label">—</span>
  <span id="ssml-badge" class="hidden badge-green">SSML</span>
  <span id="adapted-badge" class="hidden badge-purple">Adapted</span>
</div>

<script src="popup.js"></script>
</body>
</html>
```

### popup.css

```css
* { box-sizing: border-box; margin: 0; padding: 0; }
body {
  width: 400px;
  background: #0f0a1a;
  color: #e2e0f0;
  font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
  font-size: 13px;
  padding: 0 0 8px;
}

/* Header */
#header {
  display: flex; justify-content: space-between; align-items: center;
  padding: 12px 14px 10px;
  border-bottom: 1px solid #1e1240;
}
#logo { font-size: 15px; font-weight: 600; color: #c4b5fd; display: flex; align-items: center; gap: 6px; }
#header-right { display: flex; align-items: center; gap: 8px; }
#status-dot { width: 8px; height: 8px; border-radius: 50%; background: #6b7280; }
#status-dot.online { background: #4ade80; }
#status-dot.offline { background: #f87171; }
#header-right button { background: none; border: none; cursor: pointer; font-size: 15px; color: #9ca3af; padding: 2px 4px; border-radius: 4px; }
#header-right button:hover { background: #1e1240; color: #c4b5fd; }

/* Calibration banner */
#calibration-banner {
  display: flex; justify-content: space-between; align-items: center;
  padding: 8px 14px; background: #1a1240; border-bottom: 1px solid #2d1f60;
  font-size: 12px; color: #a78bfa;
}
#btn-calibrate { padding: 4px 10px; border-radius: 6px; border: 1px solid #7c3aed; background: transparent; color: #a78bfa; cursor: pointer; font-size: 11px; }

/* Panels */
.panel { padding: 12px 14px; border-bottom: 1px solid #1e1240; }

/* Mode chips */
#mode-row { padding: 10px 14px; border-bottom: 1px solid #1e1240; }
#mode-chips { display: flex; flex-wrap: wrap; gap: 5px; }
.mode-chip { padding: 4px 10px; border-radius: 16px; border: 1px solid #3d2d70; background: transparent; color: #a78bfa; cursor: pointer; font-size: 11px; transition: all 0.12s; }
.mode-chip:hover { border-color: #7c3aed; background: #18103a; }
.mode-chip.active { background: #7c3aed; border-color: #7c3aed; color: white; }

/* Pre-session panel */
.hint-row { display: flex; align-items: center; gap: 8px; margin-bottom: 10px; }
.hint-label { font-size: 11px; color: #9ca3af; min-width: 90px; }
.hint-chip { padding: 3px 9px; border-radius: 12px; border: 1px solid #3d2d70; background: transparent; color: #9ca3af; cursor: pointer; font-size: 11px; }
.hint-chip.active { border-color: #7c3aed; color: #c4b5fd; background: #18103a; }

/* Primary button */
.primary-btn {
  width: 100%; padding: 11px; border-radius: 9px; margin-top: 4px;
  background: #7c3aed; border: none; color: white; font-size: 14px;
  font-weight: 600; cursor: pointer; transition: all 0.12s;
}
.primary-btn:hover { background: #8b5cf6; }
.primary-btn:disabled { opacity: 0.45; cursor: not-allowed; }

/* Progress track */
#progress-track { height: 3px; background: #1e1240; border-radius: 2px; margin-bottom: 7px; }
#progress-fill { height: 100%; background: #7c3aed; border-radius: 2px; width: 0%; transition: width 0.4s; }
#status-msg { font-size: 12px; color: #9ca3af; text-align: center; min-height: 16px; }

/* Time + scrub */
#time-row { display: flex; align-items: center; gap: 8px; margin-bottom: 10px; }
#time-current, #time-total { font-size: 11px; color: #6b7280; min-width: 30px; }
#scrub-track {
  flex: 1; height: 4px; background: #2d1f60; border-radius: 2px;
  position: relative; cursor: pointer;
}
#scrub-fill { height: 100%; background: #7c3aed; border-radius: 2px; width: 0%; pointer-events: none; }
#scrub-thumb {
  position: absolute; top: 50%; right: 0;
  width: 10px; height: 10px; border-radius: 50%;
  background: #a78bfa; transform: translate(50%, -50%);
  pointer-events: none;
}

/* Transport */
#transport { display: flex; align-items: center; justify-content: center; gap: 16px; margin-bottom: 12px; }
#transport button { background: none; border: 1px solid #3d2d70; border-radius: 8px; color: #a78bfa; cursor: pointer; padding: 6px 10px; font-size: 12px; }
#transport button:hover { background: #18103a; border-color: #7c3aed; }
.transport-main { width: 42px !important; height: 42px !important; border-radius: 50% !important; font-size: 16px !important; padding: 0 !important; border-color: #7c3aed !important; }

/* Control rows */
.ctrl-label { font-size: 11px; color: #6b7280; min-width: 58px; }

#speed-row { display: flex; align-items: center; gap: 6px; margin-bottom: 9px; }
#speed-presets { display: flex; gap: 3px; }
.speed-pre { padding: 2px 6px; border-radius: 5px; border: 1px solid #3d2d70; background: transparent; color: #9ca3af; cursor: pointer; font-size: 10px; }
.speed-pre.active { border-color: #7c3aed; color: #c4b5fd; background: #18103a; }
#speed-slider { flex: 1; accent-color: #7c3aed; }
#speed-val { font-size: 11px; color: #c4b5fd; min-width: 32px; text-align: right; }

#pause-row { display: flex; align-items: center; gap: 6px; margin-bottom: 9px; }
#pause-chips { display: flex; gap: 4px; }
.pause-chip { padding: 3px 8px; border-radius: 10px; border: 1px solid #3d2d70; background: transparent; color: #9ca3af; cursor: pointer; font-size: 11px; }
.pause-chip.active { border-color: #7c3aed; color: #c4b5fd; }
#pause-note { font-size: 10px; color: #4b5563; margin-left: auto; }

#complexity-row { display: flex; align-items: center; gap: 6px; margin-bottom: 10px; }
#complexity-chips { display: flex; gap: 4px; }
.complexity-chip { padding: 3px 9px; border-radius: 10px; border: 1px solid #3d2d70; background: transparent; color: #9ca3af; cursor: pointer; font-size: 11px; }
.complexity-chip.active { border-color: #7c3aed; color: #c4b5fd; }
.complexity-chip[data-action="simpler"] { color: #60a5fa; border-color: #1e3a5f; }
.complexity-chip[data-action="deeper"] { color: #f59e0b; border-color: #5f4000; }

/* Feedback */
#feedback-row { display: flex; align-items: center; gap: 6px; margin-bottom: 10px; }
#feedback-btns { display: flex; gap: 4px; flex-wrap: wrap; }
.fb-btn { padding: 3px 8px; border-radius: 8px; border: 1px solid #2d1f60; background: transparent; color: #9ca3af; cursor: pointer; font-size: 11px; }
.fb-btn:hover { background: #18103a; border-color: #7c3aed; color: #c4b5fd; }
.fb-btn.sent { background: #1a2e1a; border-color: #2d5c2d; color: #4ade80; pointer-events: none; }

/* Script details */
#script-details { margin-bottom: 8px; }
#script-toggle { cursor: pointer; font-size: 11px; color: #7c3aed; list-style: none; padding: 4px 0; }
#script-text {
  margin-top: 6px; padding: 8px; background: #18103a; border-radius: 6px;
  max-height: 130px; overflow-y: auto; font-size: 11px; line-height: 1.6; color: #c4b5fd;
  border: 1px solid #2d1f60;
}

/* Footer controls */
#footer-controls { display: flex; gap: 10px; padding-top: 2px; }
.text-btn { background: none; border: none; color: #6b7280; cursor: pointer; font-size: 11px; padding: 2px 0; }
.text-btn:hover { color: #a78bfa; }
#btn-copy-script { display: block; margin-top: 6px; }

/* Status footer */
#status-footer { display: flex; align-items: center; gap: 6px; padding: 6px 14px 0; }
#provider-label { font-size: 10px; color: #4b5563; flex: 1; }
.badge-green { font-size: 10px; padding: 1px 6px; border-radius: 4px; background: #052e16; color: #4ade80; }
.badge-purple { font-size: 10px; padding: 1px 6px; border-radius: 4px; background: #1a0938; color: #a78bfa; }

.hidden { display: none !important; }
.spinner { display: inline-block; width: 12px; height: 12px; border: 2px solid #3d2d70; border-top-color: #7c3aed; border-radius: 50%; animation: spin 0.7s linear infinite; margin-right: 5px; vertical-align: -2px; }
@keyframes spin { to { transform: rotate(360deg); } }
```

### popup.js (full rewrite)

```javascript
// ─── State ──────────────────────────────────────────────────────────────────
const STATE = {
  audio: null,
  audioUrl: null,
  script: '',
  ssml: null,
  ssmlUsed: false,
  domain: null,
  mode: 'teacher',
  familiarity: 'auto',
  length: 'normal',
  speed: 1.0,
  pauseDensity: 'normal',
  startTime: null,
  rewindCount: 0,
  lastPosition: 0,
  sessionId: null,
  estimatedDuration: 0,
};
const BACKEND = 'http://localhost:7171';

// ─── Init ────────────────────────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', async () => {
  await Promise.all([
    loadSavedPreferences(),
    checkHealth(),
    loadModes(),
  ]);
  setupAllEventListeners();
  await checkCalibration();
});

async function checkHealth() {
  try {
    const h = await bg({action: 'getHealth'});
    const dot = document.getElementById('status-dot');
    dot.className = h.status === 'ok' ? 'online' : 'offline';
    if (h.status === 'ok') {
      const ssmlBadge = document.getElementById('ssml-badge');
      if (h.ssml_supported) ssmlBadge.classList.remove('hidden');
      document.getElementById('provider-label').textContent =
        `${h.active_llm_provider || '—'} · ${h.active_tts_provider || '—'}`;
    }
  } catch { document.getElementById('status-dot').className = 'offline'; }
}

async function checkCalibration() {
  try {
    const profile = await bg({action: 'getProfile'});
    if (!profile.calibration_done) {
      document.getElementById('calibration-banner').classList.remove('hidden');
    }
  } catch {}
}

async function loadModes() {
  try {
    const modes = await bg({action: 'getModes'});
    const container = document.getElementById('mode-chips');
    container.innerHTML = '';
    modes.forEach(m => {
      const btn = document.createElement('button');
      btn.className = 'mode-chip' + (m.id === STATE.mode ? ' active' : '');
      btn.textContent = m.name;
      btn.dataset.mode = m.id;
      btn.title = m.description;
      btn.addEventListener('click', () => selectMode(m.id, btn));
      container.appendChild(btn);
    });
  } catch {
    // Fallback modes
    const fallbacks = [
      {id:'teacher', name:'Teacher'}, {id:'summary', name:'Summary'},
      {id:'beginner', name:'Beginner'}, {id:'expert', name:'Expert'},
      {id:'founder', name:'Founder'}, {id:'interview_prep', name:'Interview'},
      {id:'verbatim', name:'Verbatim'}
    ];
    const container = document.getElementById('mode-chips');
    fallbacks.forEach(m => {
      const btn = document.createElement('button');
      btn.className = 'mode-chip' + (m.id === STATE.mode ? ' active' : '');
      btn.textContent = m.name;
      btn.dataset.mode = m.id;
      btn.addEventListener('click', () => selectMode(m.id, btn));
      container.appendChild(btn);
    });
  }
}

async function loadSavedPreferences() {
  const data = await chrome.storage.local.get(['mode', 'speed', 'pauseDensity', 'familiarity', 'length']);
  if (data.mode) STATE.mode = data.mode;
  if (data.speed) { STATE.speed = data.speed; syncSpeedUI(data.speed); }
  if (data.pauseDensity) { STATE.pauseDensity = data.pauseDensity; syncPauseUI(data.pauseDensity); }
  if (data.familiarity) syncFamiliarityUI(data.familiarity);
  if (data.length) syncLengthUI(data.length);
}

function savePreferences() {
  chrome.storage.local.set({
    mode: STATE.mode,
    speed: STATE.speed,
    pauseDensity: STATE.pauseDensity,
    familiarity: STATE.familiarity,
    length: STATE.length
  });
}

// ─── Event Listeners ─────────────────────────────────────────────────────────
function setupAllEventListeners() {
  // Mode chips
  document.getElementById('mode-chips').addEventListener('click', e => {
    const chip = e.target.closest('.mode-chip');
    if (chip) selectMode(chip.dataset.mode, chip);
  });

  // Familiarity chips
  document.querySelectorAll('.hint-chip[data-familiarity]').forEach(btn => {
    btn.addEventListener('click', () => {
      STATE.familiarity = btn.dataset.familiarity;
      syncFamiliarityUI(STATE.familiarity);
      savePreferences();
    });
  });

  // Length chips
  document.querySelectorAll('.hint-chip[data-length]').forEach(btn => {
    btn.addEventListener('click', () => {
      STATE.length = btn.dataset.length;
      syncLengthUI(STATE.length);
      savePreferences();
    });
  });

  // Listen button
  document.getElementById('listen-btn').addEventListener('click', handleListen);

  // Transport
  document.getElementById('btn-play-pause').addEventListener('click', togglePlayPause);
  document.getElementById('btn-stop').addEventListener('click', stopAudio);
  document.getElementById('btn-relisten').addEventListener('click', relistenAudio);
  document.getElementById('btn-rewind10').addEventListener('click', () => skipAudio(-10));
  document.getElementById('btn-forward30').addEventListener('click', () => skipAudio(30));

  // Speed presets
  document.querySelectorAll('.speed-pre').forEach(btn => {
    btn.addEventListener('click', () => {
      const s = parseFloat(btn.dataset.speed);
      setSpeed(s);
    });
  });

  // Speed slider
  const slider = document.getElementById('speed-slider');
  slider.addEventListener('input', () => setSpeed(parseFloat(slider.value)));

  // Pause density
  document.querySelectorAll('.pause-chip').forEach(btn => {
    btn.addEventListener('click', () => {
      STATE.pauseDensity = btn.dataset.density;
      syncPauseUI(STATE.pauseDensity);
      savePreferences();
      // Save to profile
      bg({action: 'signal', data: {type: 'explicit_feedback', data: {
        rating: STATE.pauseDensity === 'minimal' ? 5 : STATE.pauseDensity === 'generous' ? 1 : 3,
        dimension: 'pace', session_id: STATE.sessionId
      }}});
    });
  });

  // Complexity buttons
  document.querySelectorAll('.complexity-chip').forEach(btn => {
    btn.addEventListener('click', async () => {
      if (btn.dataset.action === 'current') return;
      const action = btn.dataset.action;
      await handleComplexityChange(action);
    });
  });

  // Feedback buttons
  document.querySelectorAll('.fb-btn').forEach(btn => {
    btn.addEventListener('click', async () => {
      btn.classList.add('sent');
      btn.textContent = '✓';
      await bg({action: 'signal', data: {
        type: 'explicit_feedback',
        data: { rating: parseInt(btn.dataset.rating), dimension: btn.dataset.dim, session_id: STATE.sessionId }
      }});
    });
  });

  // Scrub bar
  document.getElementById('scrub-track').addEventListener('click', e => {
    if (!STATE.audio) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const pct = (e.clientX - rect.left) / rect.width;
    STATE.audio.currentTime = pct * STATE.audio.duration;
  });

  // Copy script
  document.getElementById('btn-copy-script').addEventListener('click', () => {
    navigator.clipboard.writeText(STATE.script);
    document.getElementById('btn-copy-script').textContent = '✓ Copied';
    setTimeout(() => { document.getElementById('btn-copy-script').textContent = 'Copy script'; }, 2000);
  });

  // Settings and profile buttons
  document.getElementById('btn-settings').addEventListener('click', () => chrome.runtime.openOptionsPage());
  document.getElementById('btn-profile').addEventListener('click', () => {
    chrome.tabs.create({url: chrome.runtime.getURL('profile/profile.html')});
  });
  document.getElementById('btn-calibrate')?.addEventListener('click', () => {
    chrome.tabs.create({url: chrome.runtime.getURL('profile/profile.html') + '?calibrate=1'});
  });
}

// ─── Core Listen Flow ─────────────────────────────────────────────────────────
async function handleListen() {
  const listenBtn = document.getElementById('listen-btn');
  listenBtn.disabled = true;
  stopAudio(true);  // silent stop
  STATE.rewindCount = 0;
  STATE.sessionId = Date.now().toString(36);
  STATE.startTime = Date.now();

  showPanel('processing');
  setStatus('<span class="spinner"></span>Extracting page content...');
  setProgress(10);

  try {
    // Step 1: Extract
    const page = await bg({action: 'getContent'});
    if (!page?.content) throw new Error('Could not extract page content. Try on a different page.');
    STATE.domain = page.domain || null;

    // Step 2: Adjust mode prompt for familiarity/length overrides
    const overrides = buildOverrides();

    // Step 3: Generate script
    setStatus('<span class="spinner"></span>Generating audio script...');
    setProgress(35);
    const result = await bg({
      action: 'process',
      content: page.content,
      mode: STATE.mode,
      url: page.url,
      title: page.title,
      overrides
    });
    if (result.error) throw new Error(result.error);

    STATE.script = result.script;
    STATE.ssml = result.ssml;
    STATE.ssmlUsed = result.ssml_used;
    STATE.estimatedDuration = result.estimated_duration_seconds || 0;
    document.getElementById('script-text').textContent = STATE.script;

    // Show adapted badge if profile was used
    if (result.profile_applied) {
      document.getElementById('adapted-badge').classList.remove('hidden');
    }
    if (result.ssml_used) {
      document.getElementById('ssml-badge').classList.remove('hidden');
    }

    // Step 4: Synthesize
    setStatus('<span class="spinner"></span>Generating audio...');
    setProgress(70);
    const audioResult = await bg({
      action: 'synthesize',
      text: STATE.ssml || STATE.script,
      is_ssml: !!STATE.ssml
    });
    if (audioResult.error) throw new Error(audioResult.error);

    // Step 5: Play
    setProgress(100);
    setStatus('Playing...');
    playBase64Audio(audioResult.audio_base64, audioResult.content_type);
    showPanel('player');
    if (STATE.estimatedDuration > 0) updateTotalTime(STATE.estimatedDuration);

  } catch (err) {
    setStatus('❌ ' + err.message);
    setProgress(0);
    showPanel('processing');
    console.error('[Audiosco]', err);
  } finally {
    listenBtn.disabled = false;
  }
}

function buildOverrides() {
  const overrides = {};
  if (STATE.familiarity !== 'auto') overrides.familiarity = STATE.familiarity;
  if (STATE.length !== 'normal') overrides.length = STATE.length;
  overrides.pause_density = STATE.pauseDensity;
  return overrides;
}

async function handleComplexityChange(action) {
  // Re-generate with different complexity hint
  const prevMode = STATE.mode;
  const overrides = buildOverrides();
  overrides.complexity = action;  // 'simpler' or 'deeper'
  
  stopAudio(true);
  showPanel('processing');
  setStatus('<span class="spinner"></span>Re-generating...');
  setProgress(20);

  try {
    const page = await bg({action: 'getContent'});
    setProgress(40);
    const result = await bg({action: 'process', content: page.content, mode: prevMode, url: page.url, title: page.title, overrides});
    STATE.script = result.script;
    STATE.ssml = result.ssml;
    document.getElementById('script-text').textContent = STATE.script;
    setProgress(70);
    const audioResult = await bg({action: 'synthesize', text: STATE.ssml || STATE.script, is_ssml: !!STATE.ssml});
    setProgress(100);
    playBase64Audio(audioResult.audio_base64, audioResult.content_type);
    showPanel('player');
  } catch (err) {
    setStatus('❌ ' + err.message);
    showPanel('processing');
  }
}

// ─── Audio Playback ───────────────────────────────────────────────────────────
function playBase64Audio(base64, contentType) {
  const bytes = Uint8Array.from(atob(base64), c => c.charCodeAt(0));
  const blob = new Blob([bytes], {type: contentType || 'audio/mpeg'});
  STATE.audioUrl = URL.createObjectURL(blob);
  STATE.audio = new Audio(STATE.audioUrl);
  STATE.audio.playbackRate = STATE.speed;
  STATE.audio.play();

  document.getElementById('btn-play-pause').textContent = '⏸';

  STATE.audio.addEventListener('timeupdate', onTimeUpdate);
  STATE.audio.addEventListener('ended', onAudioEnded);
  STATE.audio.addEventListener('error', e => setStatus('Audio error: ' + e.message));
}

function onTimeUpdate() {
  if (!STATE.audio) return;
  const cur = STATE.audio.currentTime;
  const dur = STATE.audio.duration || STATE.estimatedDuration || 1;
  const pct = Math.min((cur / dur) * 100, 100);
  document.getElementById('scrub-fill').style.width = pct + '%';
  document.getElementById('scrub-thumb').style.left = pct + '%';
  document.getElementById('time-current').textContent = fmtTime(cur);
  if (STATE.audio.duration) document.getElementById('time-total').textContent = fmtTime(dur);

  // Detect rewind (position went backward significantly)
  if (cur < STATE.lastPosition - 3) STATE.rewindCount++;
  STATE.lastPosition = cur;
}

function onAudioEnded() {
  document.getElementById('btn-play-pause').textContent = '▶';
  setStatus('Done');
  sendSessionEndSignal();
}

function sendSessionEndSignal() {
  if (!STATE.startTime) return;
  const dur = (Date.now() - STATE.startTime) / 1000;
  const comp = STATE.audio ? Math.min(STATE.audio.currentTime / (STATE.audio.duration || 1), 1.0) : 0;
  bg({action: 'signal', data: {
    type: 'session_end',
    data: {
      duration_seconds: dur,
      completion_rate: comp,
      rewind_count: STATE.rewindCount,
      speed_used: STATE.speed,
      mode: STATE.mode,
      domain: STATE.domain,
      session_id: STATE.sessionId
    }
  }}).catch(() => {});
}

function togglePlayPause() {
  if (!STATE.audio) return;
  if (STATE.audio.paused) {
    STATE.audio.play();
    document.getElementById('btn-play-pause').textContent = '⏸';
  } else {
    STATE.audio.pause();
    document.getElementById('btn-play-pause').textContent = '▶';
  }
}

function stopAudio(silent = false) {
  if (STATE.audio) {
    if (!silent) sendSessionEndSignal();
    STATE.audio.pause();
    STATE.audio.removeEventListener('timeupdate', onTimeUpdate);
    STATE.audio.removeEventListener('ended', onAudioEnded);
    STATE.audio = null;
    if (STATE.audioUrl) { URL.revokeObjectURL(STATE.audioUrl); STATE.audioUrl = null; }
  }
  document.getElementById('btn-play-pause').textContent = '▶';
}

function relistenAudio() {
  if (!STATE.audio) { handleListen(); return; }
  STATE.audio.currentTime = 0;
  STATE.audio.play();
  document.getElementById('btn-play-pause').textContent = '⏸';
  STATE.rewindCount = 0;
  STATE.startTime = Date.now();
}

function skipAudio(seconds) {
  if (!STATE.audio) return;
  const prev = STATE.audio.currentTime;
  STATE.audio.currentTime = Math.max(0, Math.min(STATE.audio.duration || 0, prev + seconds));
  if (seconds < 0) {
    STATE.rewindCount++;
    bg({action: 'signal', data: {
      type: 'rewind',
      data: { position_seconds: prev, rewind_amount_seconds: Math.abs(seconds) }
    }}).catch(() => {});
  }
}

function setSpeed(s) {
  STATE.speed = Math.round(s * 20) / 20;  // round to nearest 0.05
  if (STATE.audio) STATE.audio.playbackRate = STATE.speed;
  document.getElementById('speed-val').textContent = STATE.speed.toFixed(2).replace(/0$/, '') + '×';
  document.getElementById('speed-slider').value = STATE.speed;
  document.querySelectorAll('.speed-pre').forEach(b => {
    b.classList.toggle('active', parseFloat(b.dataset.speed) === STATE.speed);
  });
  savePreferences();
  // Signal speed change
  bg({action: 'signal', data: {
    type: 'speed_change',
    data: { to_speed: STATE.speed, position_seconds: STATE.audio?.currentTime || 0 }
  }}).catch(() => {});
}

// ─── UI Helpers ───────────────────────────────────────────────────────────────
function showPanel(name) {
  document.getElementById('pre-session').classList.toggle('hidden', name !== 'pre');
  document.getElementById('processing-panel').classList.toggle('hidden', name !== 'processing');
  document.getElementById('player-panel').classList.toggle('hidden', name !== 'player');
  if (name === 'pre') {
    document.getElementById('adapted-badge').classList.add('hidden');
    document.getElementById('ssml-badge').classList.add('hidden');
  }
}

function setStatus(html) { document.getElementById('status-msg').innerHTML = html; }
function setProgress(pct) { document.getElementById('progress-fill').style.width = pct + '%'; }
function updateTotalTime(secs) { document.getElementById('time-total').textContent = fmtTime(secs); }
function fmtTime(s) {
  const m = Math.floor(s / 60), sec = Math.floor(s % 60);
  return `${m}:${sec.toString().padStart(2, '0')}`;
}

function selectMode(id, btn) {
  STATE.mode = id;
  document.querySelectorAll('.mode-chip').forEach(c => c.classList.remove('active'));
  btn.classList.add('active');
  savePreferences();
}

function syncSpeedUI(s) {
  document.getElementById('speed-slider').value = s;
  document.getElementById('speed-val').textContent = s.toFixed(2).replace(/0$/, '') + '×';
  document.querySelectorAll('.speed-pre').forEach(b => {
    b.classList.toggle('active', parseFloat(b.dataset.speed) === s);
  });
}
function syncPauseUI(d) {
  document.querySelectorAll('.pause-chip').forEach(b => b.classList.toggle('active', b.dataset.density === d));
}
function syncFamiliarityUI(f) {
  STATE.familiarity = f;
  document.querySelectorAll('.hint-chip[data-familiarity]').forEach(b => b.classList.toggle('active', b.dataset.familiarity === f));
}
function syncLengthUI(l) {
  STATE.length = l;
  document.querySelectorAll('.hint-chip[data-length]').forEach(b => b.classList.toggle('active', b.dataset.length === l));
}

// ─── Background bridge ────────────────────────────────────────────────────────
function bg(msg) {
  return new Promise((res, rej) => {
    chrome.runtime.sendMessage(msg, r => {
      if (chrome.runtime.lastError) rej(new Error(chrome.runtime.lastError.message));
      else if (r?.error) rej(new Error(r.error));
      else res(r);
    });
  });
}
```

---

## TASK K: Profile Page — `extension/profile/profile.html` + `profile.js` + `profile.css`

Full-page profile editor. Accessible from the popup via the 👤 button, and as a first-run calibration experience (with `?calibrate=1` in URL).

### profile.html structure

```html
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <title>Audiosco — Your Profile</title>
  <link rel="stylesheet" href="profile.css">
</head>
<body>

<!-- Calibration mode header -->
<div id="calibrate-header" class="hidden">
  <div id="calibrate-steps">
    <span class="step active" data-step="1">1 Expertise</span>
    <span class="step-sep">›</span>
    <span class="step" data-step="2">2 Style</span>
    <span class="step-sep">›</span>
    <span class="step" data-step="3">3 Voice test</span>
  </div>
</div>

<div id="main">

  <!-- Section 1: Domain expertise -->
  <section id="section-expertise" class="card">
    <h2>Your expertise</h2>
    <p class="section-desc">Audiosco adjusts explanations based on what you already know. Set your level in each area you care about.</p>

    <div id="expertise-grid">
      <!-- Each domain as a row: label + 4-level selector -->
      <!-- Populated by JS from DOMAINS list -->
    </div>
  </section>

  <!-- Section 2: Listening style -->
  <section id="section-style" class="card">
    <h2>Listening style</h2>

    <div class="pref-row">
      <div class="pref-label">
        <span>Default speed</span>
        <span class="pref-hint">How fast you prefer narration</span>
      </div>
      <div class="pref-control">
        <input type="range" id="pref-speed" min="0.5" max="2.0" step="0.05" value="1.0">
        <span id="pref-speed-val">1.0×</span>
      </div>
    </div>

    <div class="pref-row">
      <div class="pref-label">
        <span>Pause density</span>
        <span class="pref-hint">How much breathing room between ideas</span>
      </div>
      <div class="pref-control">
        <div class="radio-group" id="pref-pauses">
          <label><input type="radio" name="pauses" value="minimal"> Minimal</label>
          <label><input type="radio" name="pauses" value="normal" checked> Normal</label>
          <label><input type="radio" name="pauses" value="generous"> Generous</label>
        </div>
      </div>
    </div>

    <div class="pref-row">
      <div class="pref-label">
        <span>Script density</span>
        <span class="pref-hint">How much detail per explanation</span>
      </div>
      <div class="pref-control">
        <div class="radio-group" id="pref-density">
          <label><input type="radio" name="density" value="simple"> Simple</label>
          <label><input type="radio" name="density" value="conversational" checked> Conversational</label>
          <label><input type="radio" name="density" value="dense"> Dense</label>
        </div>
      </div>
    </div>

    <div class="pref-row">
      <div class="pref-label">
        <span>Session length</span>
        <span class="pref-hint">Preferred audio length per page</span>
      </div>
      <div class="pref-control">
        <input type="range" id="pref-session" min="2" max="20" step="1" value="8">
        <span id="pref-session-val">8 min</span>
      </div>
    </div>
  </section>

  <!-- Section 3: Voice test (calibration only, or in profile) -->
  <section id="section-voice" class="card">
    <h2>Voice test</h2>
    <p class="section-desc">Listen to a sample with your current settings. Adjust until it feels right.</p>
    <div id="sample-controls">
      <button id="btn-play-sample" class="primary-btn-sm">▶ Play sample</button>
      <div id="sample-feedback" class="hidden">
        <span>How was that?</span>
        <button class="fb-inline" data-d="pace" data-r="1">Too slow</button>
        <button class="fb-inline" data-d="pace" data-r="5">Too fast</button>
        <button class="fb-inline" data-d="complexity" data-r="1">Too complex</button>
        <button class="fb-inline" data-d="complexity" data-r="5">Too simple</button>
        <button class="fb-inline ok" data-d="overall" data-r="5">✓ Sounds great</button>
      </div>
    </div>
  </section>

  <!-- Stats section (non-calibration only) -->
  <section id="section-stats" class="card">
    <h2>Listening history</h2>
    <div id="stats-grid"><!-- populated by JS --></div>
    <button id="btn-reset-behavior" class="danger-btn">Reset behavioral data</button>
  </section>

  <!-- Save / Continue -->
  <div id="action-row">
    <button id="btn-save" class="primary-btn">Save preferences</button>
    <div id="save-msg"></div>
  </div>

</div>

<script src="profile.js"></script>
</body>
</html>
```

### profile.js

Implement the profile page logic:

**`DOMAINS` constant:**
```javascript
const DOMAINS = [
  { id: 'software_engineering', label: 'Software engineering' },
  { id: 'machine_learning', label: 'Machine learning / AI' },
  { id: 'data', label: 'Data science / analytics' },
  { id: 'business', label: 'Business / strategy' },
  { id: 'finance', label: 'Finance / economics' },
  { id: 'science', label: 'Science / research' },
  { id: 'medicine', label: 'Medicine / health' },
  { id: 'law', label: 'Law / legal' },
  { id: 'design', label: 'Design / UX' },
  { id: 'marketing', label: 'Marketing / growth' },
];
const LEVELS = ['novice', 'beginner', 'intermediate', 'expert'];
const LEVEL_LABELS = { novice: 'None', beginner: 'Beginner', intermediate: 'Familiar', expert: 'Expert' };
```

**`buildExpertiseGrid(profile)`**: For each domain, render a row with the domain name and 4-button level selector (novice/beginner/intermediate/expert). Highlight current level from profile.

**`loadProfile()`**: GET `/api/profile` via background, populate all form elements.

**`saveProfile()`**: Collect all form values, POST to `/api/profile`.

**`playVoiceSample()`**: POST `/api/synthesize` with sample text:
> `"Hey, so I wanted to walk you through something I found interesting. The way distributed systems handle failures is actually pretty elegant once you see it — it's all about assuming things will break, and designing for that from the start."`

Play resulting audio. Show feedback buttons after playback.

**Stats rendering (`renderStats(profile)`)**: Show:
- "Sessions listened: N"
- "Total time: X hours Y minutes"
- "Average completion: X%"
- "You typically listen at Nx speed"
- "Your profile is [not calibrated / building / well-calibrated] — [N sessions logged]"

---

## TASK L: Updated background.js

Add these new message handlers to `background.js`:

```javascript
case 'getProfile': {
  const r = await fetch(`${BACKEND_URL}/api/profile`);
  return r.json();
}
case 'signal': {
  const r = await fetch(`${BACKEND_URL}/api/profile/signal`, {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify(request.data)
  });
  return r.json();
}
case 'getProfileSummary': {
  const r = await fetch(`${BACKEND_URL}/api/profile/summary`);
  return r.json();
}
case 'calibrate': {
  const r = await fetch(`${BACKEND_URL}/api/profile/calibrate`, {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify(request.data)
  });
  return r.json();
}
```

Also update the `processContent` handler to pass `overrides` to the backend:
```javascript
async function processContent({content, mode, url, title, overrides}) {
  const response = await fetch(`${BACKEND_URL}/api/process`, {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({content, mode, url, title, overrides: overrides || {}})
  });
  // ...
}
```

---

## TASK M: Updated API Models

Add to `backend/api/models.py`:

```python
class ProcessRequest(BaseModel):
    content: str
    mode: str = "teacher"
    url: str = ""
    title: str = ""
    overrides: dict = {}  # familiarity, length, pause_density, complexity

class ProcessResponse(BaseModel):
    script: str
    ssml: str | None = None
    mode: str
    mode_name: str
    word_count: int
    estimated_duration_seconds: float
    provider_used: str
    ssml_used: bool
    domain: str | None = None
    profile_applied: bool = False

class SignalRequest(BaseModel):
    type: str
    data: dict

class ProfileUpdateRequest(BaseModel):
    expertise: dict | None = None
    listening_preferences: dict | None = None

class CalibrateRequest(BaseModel):
    expertise: dict
    pace_preference: str = "normal"
    pause_preference: str = "normal"
    density_preference: str = "conversational"
    sample_approved: bool = False
```

---

## TASK N: Updated manifest.json

Add profile page to extension:

```json
"web_accessible_resources": [
  {
    "resources": ["lib/Readability.js", "profile/profile.html"],
    "matches": ["<all_urls>"]
  }
]
```

---

## TASK O: Updated main.py

Initialize profile store and signal processor at startup:

```python
from profile.profile_store import ProfileStore
from profile.signal_processor import SignalProcessor

profile_store = ProfileStore()
signal_processor = SignalProcessor(profile_store)
# Pass both to create_router(...)
```

---

## TASK P: Updated Requirements

Add to `backend/requirements.txt`:
```
# No new required packages — Azure and Google TTS use direct HTTP (httpx already included)
# Optional: google-cloud-texttospeech>=2.14.0 (if using SDK instead of REST)
```

---

## Summary of What This Adds

### What the listener experiences
- **Pauses actually land** at the right moments — longer before analogies, shorter between simple sentences
- **Complex ideas slow down**, simple connectives speed up — without the user doing anything
- **The system learns** from every rewind, speed change, and session completion
- **After 5-10 sessions** the profile is well-calibrated and scripts feel genuinely personalised
- **Voice test** in profile page lets them dial in exactly how they want it to sound

### What the user controls directly (no delay)
- Speed slider (0.5× to 2.5× in 0.05× steps) + quick presets
- Pause density (Fewer / Normal / More) — affects next generation
- Skip ±10s/30s with rewind tracked as learning signal
- "Simpler ↓ / Deeper ↑" one-tap re-generation
- Per-listen familiarity override ("I already know this")
- Length preference (Brief / Normal / Deep dive)
- Quick feedback buttons (pace/complexity) after each listen

### What builds automatically
- Domain expertise inference from URLs and content
- Rewind frequency tracking → more pauses and clearer signposting
- Completion rate tracking → shorter content if they often stop early
- Speed pattern tracking → adjusts default suggestion over time
- SSML prosody tuned to their pause multiplier preference