"""Central configuration for RepoMind."""
from pathlib import Path
from pydantic_settings import BaseSettings, SettingsConfigDict
from pydantic import Field
from dotenv import load_dotenv

PROJECT_ROOT = Path(__file__).resolve().parents[2]
load_dotenv(PROJECT_ROOT / '.env', override=False)


class Settings(BaseSettings):
    # Local sentence-transformers model; downloaded and cached on first use.
    EMBEDDING_MODEL: str = "sentence-transformers/all-MiniLM-L6-v2"
    EMBEDDING_CPU_THREADS: int = Field(default=2, ge=1, le=32)
    EMBEDDING_CACHE_PATH: str = str(PROJECT_ROOT / 'storage' / 'model_cache' / 'hub')

    # Google Gemini Developer API settings.
    GEMINI_API_KEY: str = ""
    GEMINI_MODEL: str = ""
    GEMINI_FALLBACK_MODEL: str = ""
    GEMINI_FREE_TIER_ONLY: bool = False
    GITHUB_TOKEN: str = ''
    LLM_TIMEOUT: int = Field(default=60, ge=1, le=120)
    LLM_MAX_OUTPUT_TOKENS: int = Field(default=1024, ge=64, le=4096)
    LLM_TEMPERATURE: float = Field(default=0.2, ge=0, le=1)

    # Persist one FAISS index and metadata file per repository.
    VECTOR_INDEX_PATH: str = str(PROJECT_ROOT / "storage" / "vector_index")

    model_config = SettingsConfigDict(
        env_file=str(PROJECT_ROOT / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
        env_ignore_empty=True,
    )


settings = Settings()
