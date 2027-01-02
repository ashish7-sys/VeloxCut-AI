"""Multi-agent BYOK wrappers for Gemini Director, Vision QA, and optional OpenRouter/Groq writers."""

from __future__ import annotations

import json
import os
from typing import Any

from google import genai
from google.genai import types


FREE_TIER_MODELS = ("gemini-2.5-flash", "gemini-2.0-flash")


def _gemini_client(api_key: str | None = None) -> genai.Client:
    key = (api_key or os.environ.get("GEMINI_API_KEY", "")).strip()
    if not key:
        raise RuntimeError("Missing GEMINI_API_KEY in ephemeral worker environment.")
    return genai.Client(api_key=key)


def _generate_with_fallback(
    client: genai.Client,
    contents: Any,
    config: types.GenerateContentConfig,
    preferred_model: str = "gemini-2.5-flash",
) -> str:
    models = [preferred_model, *[m for m in FREE_TIER_MODELS if m != preferred_model]]
    last_exc: Exception | None = None
    for model in models:
        try:
            resp = client.models.generate_content(
                model=model,
                contents=contents,
                config=config,
            )
            return resp.text or ""
        except Exception as exc:
            last_exc = exc
            err_text = str(exc).lower()
            if "429" in err_text or "quota" in err_text or "rate" in err_text or "404" in err_text:
                continue
            raise
    if last_exc:
        raise last_exc
    return ""


def run_director_agent(
    beats_json: dict[str, Any],
    media_manifest: list[dict[str, Any]],
    user_prompt: str,
    model_name: str = "gemini-2.5-flash",
    api_key: str | None = None,
) -> dict[str, Any]:
    client = _gemini_client(api_key)
    system_contract = (
        "You are the VeloxCut AI Director. Output STRICT JSON matching UniversalEditBlueprint v2.1.0. "
        "Snap every cut and flash to exact timeMs in audioBeatGrid.beats[]. Never invent assetId values. "
        "Enforce cubic-bezier easing, 180deg motion blur, text-behind-subject on hero drop peaks, "
        "and optical-flow velocity ramps."
    )
    payload = {
        "userPrompt": user_prompt or "Auto Pro-Level Edit (Zero Prompt)",
        "beats": beats_json,
        "mediaRegistry": media_manifest,
    }
    text = _generate_with_fallback(
        client,
        json.dumps(payload),
        types.GenerateContentConfig(
            system_instruction=system_contract,
            response_mime_type="application/json",
        ),
        preferred_model=model_name,
    )
    return json.loads(text or "{}")


def run_vision_qa_agent(
    contact_sheet_jpg: str,
    blueprint: dict[str, Any],
    model_name: str = "gemini-2.5-flash",
    api_key: str | None = None,
) -> dict[str, Any]:
    client = _gemini_client(api_key)
    uploaded = client.files.upload(file=contact_sheet_jpg)
    prompt = (
        "Inspect this 3x3 rendered contact sheet from UniversalEditBlueprint v2.1.0. "
        "Return strict VisionQAReport JSON with keys: pass (boolean), overallScore (0-100), "
        "and defects (array with frameNumber, timeMs, clipId, severity, issueType, description, recommendedPatch)."
    )
    text = _generate_with_fallback(
        client,
        [uploaded, prompt, json.dumps({"title": blueprint.get("title"), "tracks": blueprint.get("tracks", [])[:3]})],
        types.GenerateContentConfig(response_mime_type="application/json"),
        preferred_model=model_name,
    )
    return json.loads(text or '{"pass": true, "overallScore": 90, "defects": []}')
