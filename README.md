# Audiosco

Turn any webpage into a personalized podcast.

## Quick Start

### Backend

```bash
cd backend
python3 -m venv venv
source venv/bin/activate
pip install -r requirements.txt
uvicorn main:app --reload --port 8000
```

The API will be available at `http://localhost:8000`.

### Chrome Extension

1. Open Chrome → `chrome://extensions`
2. Enable **Developer mode**
3. Click **Load unpacked** → select the `extension/` folder
4. Click the Audiosco icon in the toolbar

## LLM Setup

### Ollama (default)

```bash
# Install: https://ollama.com
ollama pull llama3.2
```

Ollama runs at `http://localhost:11434` by default.

### OpenAI (optional)

Add your API key in the extension Settings page. Set provider to `openai`.

## TTS Setup

| Provider | Setup |
|---|---|
| **Edge TTS** (default) | No setup needed — uses Microsoft's free cloud TTS |
| **OpenAI TTS** | Requires OpenAI API key in settings |
| **Kokoro** | Run Kokoro locally at `http://localhost:8880` |

## Listening Modes

| Mode | Description |
|---|---|
| Teacher | Clear explanations with analogies |
| Summary | Concise key-point overview |
| Founder | Business and startup lens |
| Interview Prep | Talking points for interviews |
| Beginner | Simple language for newcomers |
| Expert | Deep technical analysis |
| Read As Written | Narrates the original content |

## API Endpoints

| Endpoint | Method | Description |
|---|---|---|
| `/api/health` | GET | Health check |
| `/api/modes` | GET | List listening modes |
| `/api/settings` | GET | Get current settings |
| `/api/settings` | POST | Update settings |
| `/api/process` | POST | Process page → podcast script |
| `/api/synthesize` | POST | Convert script → audio |

## Project Structure

```
audiosco/
├── backend/
│   ├── main.py          # FastAPI app
│   ├── models.py        # Pydantic models
│   ├── config.py        # Settings persistence (~/.audiosco/config.json)
│   ├── modes.py         # Listening mode prompts
│   ├── llm/
│   │   ├── ollama.py    # Ollama client
│   │   └── openai_llm.py
│   ├── tts/
│   │   ├── edge.py      # Edge TTS
│   │   ├── openai_tts.py
│   │   └── kokoro.py
│   └── requirements.txt
├── extension/
│   ├── manifest.json
│   ├── popup.html / popup.js
│   ├── settings.html / settings.js
│   ├── content.js       # Page content extraction
│   ├── background.js
│   └── lib/
│       └── Readability.js
└── README.md
```
