Build Audiosco MVP.

IMPORTANT:

Do NOT build the full Audiosco specification.

Only implement the MVP described below.

GOAL

Turn any webpage into a personalized podcast.

CORE FEATURES

1. Chrome Extension

   * Listen button
   * Mode selector
   * Settings page

2. Backend

   * FastAPI
   * /api/process
   * /api/synthesize
   * /api/modes
   * /api/settings
   * /api/health

3. LLM Providers

   * Ollama (default)
   * OpenAI (optional)

4. TTS Providers

   * OpenAI TTS
   * Kokoro
   * Edge-TTS

5. Listening Modes

   * Teacher
   * Summary
   * Founder
   * Interview Prep
   * Beginner
   * Expert
   * Read As Written

6. Speech Optimization

   * Rewrite content for spoken audio
   * Implement _clean_for_speech()

DO NOT IMPLEMENT

* Profile system
* Behavioral tracking
* SSML
* Azure TTS
* Google TTS
* Anthropic
* Gemini
* LM Studio
* Analytics
* Calibration
* User adaptation

TECHNICAL REQUIREMENTS

* Python 3.11
* FastAPI
* Async HTTP
* Chrome Manifest V3
* Readability.js
* Local config file

DELIVERABLE

A fully runnable application with:

* backend/
* extension/
* README.md

After generating all files:

1. Run syntax validation
2. Fix any errors
3. Produce startup instructions
4. Produce a list of all generated files

