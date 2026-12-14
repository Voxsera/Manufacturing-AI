"""Talk to Amazon Bedrock. One function, any model: the model ID is a setting (SIGNAL_MODEL_ID).

Uses Bedrock's Converse API, which takes the same request format for Qwen, Gemma,
Amazon and other models, so switching models needs no code change.
"""
from __future__ import annotations

import time
from dataclasses import dataclass
from functools import lru_cache

import boto3
from botocore.config import Config
from botocore.exceptions import ClientError

from .config import get_settings


@dataclass
class Reply:
    text: str
    model_id: str
    latency_ms: int
    input_tokens: int
    output_tokens: int
    stop_reason: str = ""  # "max_tokens" means the reply was cut off


class BedrockError(Exception):
    pass


@lru_cache
def _client(profile: str | None, region: str):
    session = boto3.Session(profile_name=profile or None, region_name=region)
    return session.client("bedrock-runtime", config=Config(retries={"max_attempts": 3, "mode": "standard"},
                                                           read_timeout=60))


def ask_model(
    prompt: str,
    system: str | None = None,
    model_id: str | None = None,
    max_tokens: int | None = None,
    temperature: float = 0.0,
) -> Reply:
    """Send one message and return the model's text reply with timing and token counts."""
    s = get_settings()
    model_id = model_id or s.signal_model_id
    client = _client(s.aws_profile, s.aws_region)
    request = {
        "modelId": model_id,
        "messages": [{"role": "user", "content": [{"text": prompt}]}],
        "inferenceConfig": {"maxTokens": max_tokens or s.signal_max_answer_tokens, "temperature": temperature},
    }
    if system:
        request["system"] = [{"text": system}]
    start = time.perf_counter()
    resp = None
    # Some models refuse a setting the others accept (a separate system prompt, or temperature).
    # When the error names it, adjust the request and try again (at most once per setting).
    for _ in range(3):
        try:
            resp = client.converse(**request)
            break
        except ClientError as e:
            msg = e.response.get("Error", {}).get("Message", str(e))
            low = msg.lower()
            if "temperature" in low and "temperature" in request["inferenceConfig"]:
                request["inferenceConfig"].pop("temperature")
            elif "system" in low and "system" in request:
                request.pop("system")
                request["messages"][0]["content"][0]["text"] = f"{system}\n\n{prompt}"
            else:
                raise BedrockError(msg) from e
    if resp is None:
        raise BedrockError("The model refused the request after adjusting it.")
    latency = int((time.perf_counter() - start) * 1000)
    parts = resp["output"]["message"]["content"]
    text = "".join(p.get("text", "") for p in parts).strip()
    usage = resp.get("usage", {})
    return Reply(text=text, model_id=model_id, latency_ms=latency,
                 input_tokens=int(usage.get("inputTokens", 0)), output_tokens=int(usage.get("outputTokens", 0)),
                 stop_reason=str(resp.get("stopReason", "")))
