"""Google Gemini provider with automatic rate-limit fallback."""
import logging
import time
from typing import Any

from ..config import settings

logger = logging.getLogger(__name__)
FREE_MODELS = {'gemini-3.8-flash', 'gemini-3.5-flash-lite'}


class LLMConfigurationError(RuntimeError):
    """Raised when the Gemini API key has not been configured."""


def _is_rate_limit_error(error: Exception) -> bool:
    """Recognize Gemini/API HTTP 429 and RESOURCE_EXHAUSTED errors."""
    # The SDK error shape can vary by version, so inspect common status fields.
    for obj in (error, getattr(error, "response", None)):
        if obj is None:
            continue
        for attr in ("code", "status", "status_code"):
            value = getattr(obj, attr, None)
            if value == 429 or str(value).upper() in {"429", "RESOURCE_EXHAUSTED"}:
                return True

    message = str(error).upper()
    return "RESOURCE_EXHAUSTED" in message or "429" in message or "RATE LIMIT" in message


def _generate_with_model(
    client: Any, model: str, system_prompt: str, user_prompt: str
) -> str:
    from google.genai import types

    response = client.models.generate_content(
        model=model,
        contents=user_prompt,
        config=types.GenerateContentConfig(
            system_instruction=system_prompt,
            temperature=settings.LLM_TEMPERATURE,
            max_output_tokens=settings.LLM_MAX_OUTPUT_TOKENS,
        ),
    )
    answer = response.text
    usage = response.usage_metadata
    if usage:
        logger.info('Gemini tokens: input=%s output=%s', usage.prompt_token_count, usage.candidates_token_count)
    if not answer:
        raise RuntimeError(f"Gemini model '{model}' returned an empty response.")
    return answer.strip()


def generate_answer(system_prompt: str, user_prompt: str) -> str:
    """Generate an answer; switch to the fallback model only on rate limiting."""
    if not settings.GEMINI_API_KEY:
        raise LLMConfigurationError(
            "GEMINI_API_KEY is missing. Add your Gemini API key to the project-root .env file."
        )
    if not settings.GEMINI_MODEL.strip():
        raise LLMConfigurationError('GEMINI_MODEL is missing. Set a model available to your Gemini account.')
    if settings.GEMINI_FREE_TIER_ONLY and any(model and model not in FREE_MODELS for model in
            (settings.GEMINI_MODEL, settings.GEMINI_FALLBACK_MODEL)):
        raise LLMConfigurationError('Model is not in the verified free-tier allowlist. Run scripts/configure_gemini.py.')

    # Import the optional provider SDK only when a real Gemini request is made.
    # This keeps ingestion, retrieval, and unit tests usable without API access.
    try:
        from google import genai
    except ImportError as exc:
        raise RuntimeError(
            "Gemini SDK is missing. Install backend requirements with: "
            "pip install -r backend/requirements.txt"
        ) from exc

    primary_model = settings.GEMINI_MODEL
    fallback_model = settings.GEMINI_FALLBACK_MODEL

    with genai.Client(api_key=settings.GEMINI_API_KEY, http_options={
        'timeout': settings.LLM_TIMEOUT * 1000, 'retry_options': {'attempts': 1}
    }) as client:
        try:
            return _generate_with_model(
                client, primary_model, system_prompt, user_prompt
            )
        except Exception as error:
            if _is_rate_limit_error(error):
                headers = getattr(getattr(error, 'response', None), 'headers', {}) or {}
                try:
                    delay = max(0.0, float(headers.get('Retry-After', '1')))
                except (TypeError, ValueError):
                    delay = 60.0  # Do not retry when a date/delay cannot safely be honored.
                if delay > 3 or not fallback_model or 'perday' in str(error).lower():
                    raise RuntimeError('Gemini quota exhausted. Retry later; local repository features remain available.') from error
                time.sleep(delay)
            if not _is_rate_limit_error(error) or not fallback_model or fallback_model == primary_model:
                raise RuntimeError('Gemini generation failed. Check the configured model, provider availability and quota.') from error

            logger.warning(
                "Gemini primary model '%s' was rate-limited; retrying with fallback '%s'.",
                primary_model,
                fallback_model,
            )
            try:
                return _generate_with_model(client, fallback_model, system_prompt, user_prompt)
            except Exception as fallback_error:
                raise RuntimeError('Gemini fallback generation failed. Check provider availability and quota.') from fallback_error
