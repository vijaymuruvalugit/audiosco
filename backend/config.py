import json
import os
from pathlib import Path
from models import SettingsModel

CONFIG_PATH = Path.home() / ".audiosco" / "config.json"


def load_settings() -> SettingsModel:
    if CONFIG_PATH.exists():
        try:
            data = json.loads(CONFIG_PATH.read_text())
            return SettingsModel(**data)
        except Exception:
            pass
    return SettingsModel()


def save_settings(settings: SettingsModel) -> None:
    CONFIG_PATH.parent.mkdir(parents=True, exist_ok=True)
    CONFIG_PATH.write_text(settings.model_dump_json(indent=2))
