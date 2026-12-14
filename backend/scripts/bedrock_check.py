"""Connection test: send one tiny question to each candidate model on Amazon Bedrock.

Run from the backend folder:
    uv run python scripts/bedrock_check.py

Cost: about 30 input + 10 output tokens per model, i.e. well under one US cent in total.
"""
from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from signal_api.bedrock import BedrockError, ask_model  # noqa: E402

CANDIDATES = [
    "qwen.qwen3-32b-v1:0",
    "qwen.qwen3-coder-30b-a3b-v1:0",
    "qwen.qwen3-next-80b-a3b",
    "google.gemma-3-12b-it",
    "google.gemma-3-27b-it",
    "us.amazon.ergo-1.0",
]

PROMPT = "Reply with exactly one word: ready"


def main() -> int:
    ok = 0
    print(f"{'model':34} {'result':8} {'time':>7} {'tokens in/out':>14}  reply")
    for model in CANDIDATES:
        try:
            r = ask_model(PROMPT, model_id=model, max_tokens=20)
            ok += 1
            print(f"{model:34} {'OK':8} {r.latency_ms:>5}ms {r.input_tokens:>6}/{r.output_tokens:<6}  {r.text[:40]!r}")
        except BedrockError as e:
            print(f"{model:34} {'FAILED':8} {'':>7} {'':>14}  {str(e)[:160]}")
    print(f"\n{ok} of {len(CANDIDATES)} models answered.")
    return 0 if ok == len(CANDIDATES) else 1


if __name__ == "__main__":
    raise SystemExit(main())
