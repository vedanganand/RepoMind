"""Explicit, quota-limited Gemini verification; never run automatically at startup."""
import json, sys
from pathlib import Path
from datetime import datetime, timezone
ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT))
from backend.app.config import settings
# Official free-tier text-generation models checked 2026-12-25:
# https://aistudio.google.com/docs/pricing
FREE_MODELS=('gemini-3.8-flash','gemini-3.5-flash-lite')

def main():
    if not settings.GEMINI_API_KEY.strip():
        print('BLOCKED: Save GEMINI_API_KEY in the project root .env. No API request sent.')
        return 2
    from google import genai
    from dotenv import set_key
    try:
        with genai.Client(api_key=settings.GEMINI_API_KEY,http_options={'timeout':60000,'retry_options':{'attempts':1}}) as client:
            available={m.name.removeprefix('models/') for m in client.models.list() if 'generateContent' in (m.supported_actions or [])}
            if settings.GEMINI_FREE_TIER_ONLY:
                candidates=[m for m in FREE_MODELS if m in available]
            else:
                preferred=[m for m in FREE_MODELS if m in available]
                others=sorted(m for m in available if m not in preferred and m.startswith('gemini'))
                candidates=preferred+others
            if not candidates:
                print('BLOCKED: No compatible Gemini generateContent model is available. No generation sent.')
                return 3
            model=candidates[0]
            response=client.models.generate_content(model=model,contents='Reply exactly: RepoMind connectivity OK',config={'max_output_tokens':64,'temperature':0})
            if not response.text or 'RepoMind' not in response.text:
                print('FAIL: Unexpected response; no automatic retry.')
                return 4
        set_key(str(ROOT/'.env'),'GEMINI_MODEL',model)
        set_key(str(ROOT/'.env'),'GEMINI_FALLBACK_MODEL',candidates[1] if len(candidates)>1 else '')
        result={'status':'PASS','model':model,'fallback':candidates[1] if len(candidates)>1 else None,'verified_at':datetime.now(timezone.utc).isoformat(),'generation_requests':1}
        (ROOT/'storage').mkdir(exist_ok=True)
        (ROOT/'storage'/'gemini-status.json').write_text(json.dumps(result,indent=2))
        print(json.dumps(result,indent=2))
        return 0
    except Exception as exc:
        print('BLOCKED: Gemini request failed; error type:',type(exc).__name__,'status:',getattr(exc,'code','unknown'))
        return 5
if __name__=='__main__': sys.exit(main())
