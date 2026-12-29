"""Provider control flow only; these tests never send Gemini requests."""
from contextlib import nullcontext
import pytest
from google import genai
from backend.app.ai_engine import llm


@pytest.mark.parametrize('rate_limited', [True, False])
def test_fallback_only_for_rate_limits(monkeypatch, rate_limited):
    monkeypatch.setattr(llm.settings, 'GEMINI_FREE_TIER_ONLY', False)
    monkeypatch.setattr(llm.time, 'sleep', lambda delay: None)
    monkeypatch.setattr(llm.settings, 'GEMINI_API_KEY', 'test-only')
    monkeypatch.setattr(llm.settings, 'GEMINI_MODEL', 'primary-test')
    monkeypatch.setattr(llm.settings, 'GEMINI_FALLBACK_MODEL', 'fallback-test')
    monkeypatch.setattr(genai, 'Client', lambda **kwargs: nullcontext(object()))
    calls = []
    def generate(client, model, *args):
        calls.append(model)
        if model == 'primary-test':
            raise RuntimeError('429 RESOURCE_EXHAUSTED' if rate_limited else 'provider unavailable')
        return 'test answer [S1]'
    monkeypatch.setattr(llm, '_generate_with_model', generate)
    if rate_limited:
        assert llm.generate_answer('system', 'user') == 'test answer [S1]'
        assert calls == ['primary-test', 'fallback-test']
    else:
        with pytest.raises(RuntimeError, match='Gemini generation failed'):
            llm.generate_answer('system', 'user')
        assert calls == ['primary-test']


def test_unconfigured_model_rejected_without_network(monkeypatch):
    monkeypatch.setattr(llm.settings, 'GEMINI_API_KEY', 'test-only')
    monkeypatch.setattr(llm.settings, 'GEMINI_MODEL', '')
    with pytest.raises(llm.LLMConfigurationError, match='GEMINI_MODEL'):
        llm.generate_answer('system', 'user')


def test_paid_or_unknown_models_rejected_in_local_mode(monkeypatch):
    monkeypatch.setattr(llm.settings, 'GEMINI_API_KEY', 'test-only')
    monkeypatch.setattr(llm.settings, 'GEMINI_MODEL', 'not-allowlisted')
    monkeypatch.setattr(llm.settings, 'GEMINI_FREE_TIER_ONLY', True)
    with pytest.raises(llm.LLMConfigurationError, match='allowlist'):
        llm.generate_answer('system', 'user')


def test_long_retry_after_does_not_send_fallback(monkeypatch):
    from types import SimpleNamespace
    monkeypatch.setattr(llm.settings, 'GEMINI_API_KEY', 'test-only')
    monkeypatch.setattr(llm.settings, 'GEMINI_MODEL', 'gemini-3.8-flash')
    monkeypatch.setattr(llm.settings, 'GEMINI_FALLBACK_MODEL', 'gemini-3.5-flash-lite')
    monkeypatch.setattr(genai, 'Client', lambda **kwargs: nullcontext(object()))
    calls = []
    def limited(*args):
        calls.append(1)
        error = RuntimeError('429 RESOURCE_EXHAUSTED')
        error.response = SimpleNamespace(headers={'Retry-After':'60'})
        raise error
    monkeypatch.setattr(llm, '_generate_with_model', limited)
    with pytest.raises(RuntimeError, match='quota exhausted'):
        llm.generate_answer('system', 'user')
    assert len(calls) == 1
