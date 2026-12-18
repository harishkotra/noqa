"""Thin client for SubQ Savant, which is OpenAI-compatible.

Configuration is environment-only so no credential ever reaches the report:

    SUBQ_API_KEY   required to call the model
    SUBQ_BASE_URL  default https://api.subq.ai/v1
    SUBQ_MODEL     default subq-savant-1.4
"""

from __future__ import annotations

import json
import os
import re
import time

from .config import load_env

# .env support regardless of which module the caller imported first.
load_env()

DEFAULT_BASE_URL = "https://api.subq.ai/v1"
DEFAULT_MODEL = "subq-savant-1.4"


class SavantUnavailable(RuntimeError):
    pass


def parse_json(text: str) -> dict:
    """Accept raw JSON, fenced JSON, or JSON embedded in prose."""
    text = text.strip()
    if text.startswith("```"):
        text = re.sub(r"^```(?:json)?\s*", "", text)
        text = re.sub(r"\s*```$", "", text)
    try:
        return json.loads(text)
    except json.JSONDecodeError:
        start, end = text.find("{"), text.rfind("}")
        if start >= 0 and end > start:
            return json.loads(text[start:end + 1])
        raise


def model() -> str:
    return os.environ.get("SUBQ_MODEL", DEFAULT_MODEL)


def available() -> bool:
    return bool(os.environ.get("SUBQ_API_KEY"))


def _client():
    if not available():
        raise SavantUnavailable(
            "SUBQ_API_KEY is not set. Export it (and optionally SUBQ_BASE_URL) "
            "to run the Savant analysis; the local evidence pipeline works without it."
        )
    from openai import OpenAI

    return OpenAI(
        api_key=os.environ["SUBQ_API_KEY"],
        base_url=os.environ.get("SUBQ_BASE_URL", DEFAULT_BASE_URL),
        # A multi-million token prompt needs a deadline far beyond the SDK default.
        timeout=float(os.environ.get("SUBQ_TIMEOUT", "1800")),
        max_retries=0,
    )


def complete_json(system: str, user: str, schema: dict, name: str = "noqa_findings",
                  max_tokens: int | None = None) -> dict:
    payload, _ = complete_json_usage(system, user, schema, name=name, max_tokens=max_tokens)
    return payload


def complete_json_usage(system: str, user: str, schema: dict, name: str = "noqa_findings",
                        max_tokens: int | None = None) -> tuple[dict, dict]:
    client = _client()
    kwargs = {
        "model": model(),
        "messages": [
            {"role": "system", "content": system},
            {"role": "user", "content": user},
        ],
        # subq-savant-1.4 only accepts the default sampling temperature.
        "temperature": float(os.environ.get("SUBQ_TEMPERATURE", "1")),
    }
    if max_tokens:
        kwargs["max_tokens"] = max_tokens
    if schema:
        kwargs["response_format"] = {
            "type": "json_schema",
            "json_schema": {"name": name, "schema": schema, "strict": False},
        }
    last_error: Exception | None = None
    for attempt in range(4):
        try:
            try:
                response = client.chat.completions.create(**kwargs)
            except Exception as exc:
                # Only fall back when structured output itself was rejected.
                if "response_format" not in kwargs or "response_format" not in str(exc).lower():
                    raise
                kwargs.pop("response_format")
                response = client.chat.completions.create(**kwargs)
            text = response.choices[0].message.content or "{}"
            usage = getattr(response, "usage", None)
            usage_dict = {
                "prompt_tokens": getattr(usage, "prompt_tokens", 0) if usage else 0,
                "completion_tokens": getattr(usage, "completion_tokens", 0) if usage else 0,
                "total_tokens": getattr(usage, "total_tokens", 0) if usage else 0,
            }
            return parse_json(text), usage_dict
        except Exception as exc:  # rate limits, transient 5xx, malformed JSON
            last_error = exc
            status = getattr(exc, "status_code", None)
            if status in (400, 401, 403, 404) or attempt == 3:
                break
            time.sleep(2 ** attempt)
    raise SavantUnavailable(f"Savant call failed after retries: {last_error}")
