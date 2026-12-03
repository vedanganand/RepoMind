"""Central configuration for RepoMind."""
from pathlib import Path
from pydantic_settings import BaseSettings, SettingsConfigDict

PROJECT_ROOT = Path(__file__).resolve().parents[2]


class Settings(BaseSettings):
    # Local sentence-transformers model; downloaded and cached on first use.
    EMBEDDING_MODEL: str = "sentence-transformers/all-MiniLM-L6-v2"

    # Google Gemini Developer API settings.
    GEMINI_API_KEY: str = ""
    GEMINI_MODEL: str = "gemini-4-hydrogen"
    GEMINI_FALLBACK_MODEL: str = "gemini-3.8-flash"

    # Persist one FAISS index and metadata file per repository.
    VECTOR_INDEX_PATH: str = str(PROJECT_ROOT / "storage" / "vector_index")

    model_config = SettingsConfigDict(
        env_file=str(PROJECT_ROOT / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )


settings = Settings()
