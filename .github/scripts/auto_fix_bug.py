#!/usr/bin/env python3
"""
AmirPrep 24/7 AI Auto-Fixer (Python 3 stdlib only).
Reads a GitHub Issue (bug / enhancement) + up to 2 screenshots,
auto-discovers live Gemini models, applies exact search/replace edits
to AmirPrep's TypeScript/React/content files, and verifies with:
  npm run validate:content && npm run test && npm run build
"""

from __future__ import annotations

import base64
import json
import os
import re
import subprocess
import sys
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
GEMINI_API_KEY = os.environ.get("GEMINI_API_KEY", "").strip()
GITHUB_TOKEN = os.environ.get("GITHUB_TOKEN", "").strip()
ISSUE_NUMBER = os.environ.get("ISSUE_NUMBER", "").strip()
ISSUE_TITLE = os.environ.get("ISSUE_TITLE", "").strip()
ISSUE_BODY = os.environ.get("ISSUE_BODY", "").strip()
REPO = os.environ.get("GITHUB_REPOSITORY", "margalitmiryam-hub/amirprep").strip()

MAX_CONTEXT_FILES = 14
MAX_FILE_CHARS = 18000


def http_json(url: str, data: dict | None = None, headers: dict | None = None, timeout: int = 45) -> dict:
    req_headers = {"User-Agent": "AmirPrep-AutoFix"}
    if headers:
        req_headers.update(headers)
    payload = None
    if data is not None:
        payload = json.dumps(data).encode("utf-8")
        req_headers["Content-Type"] = "application/json"
    req = urllib.request.Request(url, data=payload, headers=req_headers, method="POST" if data is not None else "GET")
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return json.loads(resp.read().decode("utf-8"))


def discover_models() -> list[str]:
    url = f"https://generativelanguage.googleapis.com/v1beta/models?key={GEMINI_API_KEY}"
    try:
        res = http_json(url, timeout=20)
        models = []
        for m in res.get("models", []):
            name = m.get("name", "")
            methods = m.get("supportedGenerationMethods", [])
            if "generateContent" in methods and "gemini" in name:
                short = name.replace("models/", "")
                if any(skip in short for skip in ("embedding", "aqa", "vision-only", "tts", "audio")):
                    continue
                models.append(short)

        def rank(name: str) -> tuple[int, str]:
            score = 0
            if "2.5-pro" in name:
                score = 100
            elif "2.5-flash" in name and "lite" not in name:
                score = 90
            elif "2.0-flash" in name:
                score = 80
            elif "flash" in name:
                score = 70
            elif "pro" in name:
                score = 60
            return (-score, name)

        models.sort(key=rank)
        if models:
            return models[:3]
    except Exception as exc:
        print(f"Model discovery warning: {exc}", file=sys.stderr)
    return ["gemini-2.5-flash", "gemini-2.5-pro", "gemini-2.0-flash"]


def load_screenshots(body: str) -> list[dict]:
    parts: list[dict] = []
    # 1. Local repo paths like bug-reports/1234.jpg or feature-requests/1234.jpg
    local_matches = re.findall(r"(?:bug-reports|feature-requests)/[A-Za-z0-9._-]+\.(?:jpg|jpeg|png|webp)", body)
    for rel in local_matches[:2]:
        fp = ROOT / rel
        if fp.is_file() and fp.stat().st_size < 4 * 1024 * 1024:
            mime = "image/png" if rel.endswith(".png") else "image/jpeg"
            parts.append({
                "inline_data": {
                    "mime_type": mime,
                    "data": base64.b64encode(fp.read_bytes()).decode("ascii"),
                }
            })

    # 2. Remote markdown image URLs if still < 2
    if len(parts) < 2:
        urls = re.findall(r"!\[[^\]]*\]\((https?://[^)\s]+)\)", body)
        for u in urls:
            if len(parts) >= 2:
                break
            try:
                headers = {"User-Agent": "AmirPrep-AutoFix"}
                if GITHUB_TOKEN and "github" in u:
                    headers["Authorization"] = f"Bearer {GITHUB_TOKEN}"
                req = urllib.request.Request(u, headers=headers)
                with urllib.request.urlopen(req, timeout=20) as resp:
                    raw = resp.read(4 * 1024 * 1024)
                    ctype = resp.headers.get("Content-Type", "image/jpeg").split(";")[0]
                    if ctype.startswith("image/"):
                        parts.append({
                            "inline_data": {
                                "mime_type": ctype,
                                "data": base64.b64encode(raw).decode("ascii"),
                            }
                        })
            except Exception as exc:
                print(f"Skipping screenshot {u}: {exc}", file=sys.stderr)
    return parts


def collect_repo_context() -> str:
    priority_files = [
        "src/App.tsx",
        "src/types.ts",
        "src/index.css",
        "src/i18n/translations.ts",
        "src/store/useAppStore.ts",
        "src/engines/srs.ts",
        "src/engines/roadmap.ts",
        "src/features/home/HomeView.tsx",
        "src/features/home/RoadmapSection.tsx",
        "src/features/vocab/VocabHub.tsx",
        "src/features/vocab/FlashcardSession.tsx",
        "src/features/vocab/WordQuizSession.tsx",
        "src/features/vocab/WordBrowser.tsx",
        "src/features/settings/ProfileView.tsx",
    ]
    blocks = []
    for rel in priority_files[:MAX_CONTEXT_FILES]:
        fp = ROOT / rel
        if not fp.is_file():
            continue
        text = fp.read_text(encoding="utf-8")
        if len(text) > MAX_FILE_CHARS:
            text = text[:MAX_FILE_CHARS] + "\n/* ...truncated... */"
        blocks.append(f"=== FILE: {rel} ===\n{text}")
    return "\n\n".join(blocks)


def call_gemini(models: list[str], prompt: str, images: list[dict]) -> dict:
    parts = [{"text": prompt}, *images]
    body = {
        "contents": [{"role": "user", "parts": parts}],
        "generationConfig": {
            "temperature": 0.2,
            "responseMimeType": "application/json",
        },
    }
    last_err: Exception | None = None
    for model in models:
        url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent?key={GEMINI_API_KEY}"
        try:
            print(f"Calling Gemini model: {model}")
            res = http_json(url, data=body, timeout=45)
            text = res["candidates"][0]["content"]["parts"][0]["text"]
            return json.loads(text)
        except (urllib.error.HTTPError, urllib.error.URLError, KeyError, json.JSONDecodeError, TimeoutError) as exc:
            print(f"Model {model} failed: {exc}", file=sys.stderr)
            last_err = exc
    raise RuntimeError(f"All Gemini models failed: {last_err}")


def apply_edits(edits: list[dict]) -> list[str]:
    changed: list[str] = []
    for edit in edits:
        rel = edit.get("path", "").lstrip("/")
        find = edit.get("find", "")
        replace = edit.get("replace", "")
        if not rel or not find:
            continue
        if not (rel.startswith("src/") or rel.startswith("content/") or rel == "index.html"):
            raise ValueError(f"Refusing to edit disallowed path: {rel}")
        fp = ROOT / rel
        if not fp.is_file():
            raise FileNotFoundError(f"File not found: {rel}")
        content = fp.read_text(encoding="utf-8")
        count = content.count(find)
        if count != 1:
            raise ValueError(f"Edit in {rel} matched {count} times (must match exactly once)")
        fp.write_text(content.replace(find, replace, 1), encoding="utf-8")
        if rel not in changed:
            changed.append(rel)
    return changed


def verify_build() -> None:
    for cmd in (["npm", "run", "validate:content"], ["npm", "run", "test"], ["npm", "run", "build"]):
        print("Running:", " ".join(cmd))
        res = subprocess.run(cmd, cwd=ROOT, text=True, capture_output=True)
        if res.returncode != 0:
            print(res.stdout, file=sys.stderr)
            print(res.stderr, file=sys.stderr)
            raise RuntimeError(f"Command failed: {' '.join(cmd)}")


def main() -> int:
    if not GEMINI_API_KEY:
        print("GEMINI_API_KEY is not set; skipping auto-fix.", file=sys.stderr)
        return 1

    models = discover_models()
    images = load_screenshots(ISSUE_BODY)
    context = collect_repo_context()

    prompt = f"""You are an expert TypeScript + React + PWA engineer fixing GitHub Issue #{ISSUE_NUMBER} in {REPO}.

Issue Title: {ISSUE_TITLE}
Issue Body:
{ISSUE_BODY}

Return ONLY valid JSON matching this schema:
{{
  "summary": "1-sentence commit & PR summary",
  "explanation": "Short clear explanation of the root cause and fix",
  "edits": [
    {{
      "path": "src/...",
      "find": "exact unique substring from the file",
      "replace": "replacement substring"
    }}
  ]
}}

Rules:
- Keep edits minimal, surgical, and strictly valid TypeScript/React/CSS.
- Preserve both Hebrew (he) and English (en) keys in src/i18n/translations.ts if you add any UI text.
- Every `find` string MUST appear verbatim and exactly once in its target file.
- If the issue is not actionable or needs clarification, return an empty `edits` array and explain why in `explanation`.

Repository files:
{context}
"""

    result = call_gemini(models, prompt, images)
    edits = result.get("edits") or []
    summary = result.get("summary") or f"Fix issue #{ISSUE_NUMBER}"
    explanation = result.get("explanation") or ""

    if not edits:
        print("No edits proposed:", explanation)
        return 2

    changed = apply_edits(edits)
    if not changed:
        print("No files changed.")
        return 2

    verify_build()

    meta_path = ROOT / ".autofix_meta.json"
    meta_path.write_text(
        json.dumps({"summary": summary, "explanation": explanation, "files": changed}, indent=2),
        encoding="utf-8",
    )
    print(f"Auto-fix verified! Changed {len(changed)} file(s): {', '.join(changed)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
