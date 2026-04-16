from __future__ import annotations

import json
from typing import Any

import httpx

from app.core.config import Settings
from app.schemas.analysis import ContractReadiness, DecisionBrief
from app.schemas.contract import ContractDetailResponse


async def enhance_finance_brief_with_openai(
    *,
    contract: ContractDetailResponse,
    readiness: ContractReadiness,
    deterministic_brief: DecisionBrief,
    settings: Settings,
) -> DecisionBrief:
    if not settings.openai_api_key:
        return deterministic_brief

    payload = {
        "model": settings.openai_model,
        "temperature": 0.2,
        "response_format": {"type": "json_object"},
        "messages": [
            {
                "role": "system",
                "content": (
                    "You are a finance and revenue operations analyst. Rewrite the contract brief for "
                    "executive clarity while staying faithful to the deterministic readiness data. "
                    "Prioritize operational readiness, risk, and next actions over generic summary language."
                ),
            },
            {
                "role": "user",
                "content": json.dumps(
                    {
                        "contract": {
                            "id": contract.uuid,
                            "title": contract.title,
                            "customer_name": contract.customer_name,
                            "contract_status": contract.contract_status,
                            "contract_amount": contract.contract_amount,
                            "payment_terms": contract.payment_terms,
                            "contract_start_date": contract.contract_start_date,
                            "invoice_start_date": contract.invoice_start_date,
                            "preferred_invoice_day": contract.preferred_invoice_day,
                            "is_evergreen": contract.is_evergreen,
                        },
                        "readiness": readiness.model_dump(),
                        "deterministic_brief": deterministic_brief.model_dump(),
                        "instructions": {
                            "format": {
                                "executive_summary": "string",
                                "key_points": ["string"],
                                "issues": ["string"],
                                "risks": ["string"],
                                "recommended_actions": ["string"],
                                "why_this_matters": ["string"],
                            },
                            "constraints": [
                                "Do not invent facts.",
                                "Keep each list to at most 5 items.",
                                "Keep recommendations action-oriented.",
                                "Keep wording concise and CFO/RevOps friendly.",
                            ],
                        },
                    }
                ),
            },
        ],
    }

    completion = await _call_openai_chat(payload=payload, settings=settings)
    if completion is None:
        return deterministic_brief

    parsed = _parse_json_object(completion)
    if parsed is None:
        return deterministic_brief

    return DecisionBrief(
        executive_summary=_safe_text(parsed.get("executive_summary"), deterministic_brief.executive_summary),
        key_points=_safe_list(parsed.get("key_points"), deterministic_brief.key_points),
        issues=_safe_list(parsed.get("issues"), deterministic_brief.issues),
        risks=_safe_list(parsed.get("risks"), deterministic_brief.risks),
        recommended_actions=_safe_list(parsed.get("recommended_actions"), deterministic_brief.recommended_actions),
        why_this_matters=_safe_list(parsed.get("why_this_matters"), deterministic_brief.why_this_matters),
    )


async def enhance_portfolio_digest_with_openai(
    *,
    deterministic_summary: list[str],
    grouped_issues: list[dict[str, Any]],
    portfolio_counts: dict[str, int],
    settings: Settings,
) -> list[str]:
    if not settings.openai_api_key:
        return deterministic_summary

    payload = {
        "model": settings.openai_model,
        "temperature": 0.2,
        "response_format": {"type": "json_object"},
        "messages": [
            {
                "role": "system",
                "content": (
                    "You are a portfolio-level finance operations analyst. Produce concise leadership-ready "
                    "digest bullets based only on provided metrics. Focus on decisions, prioritization, and risk."
                ),
            },
            {
                "role": "user",
                "content": json.dumps(
                    {
                        "portfolio_counts": portfolio_counts,
                        "grouped_issues": grouped_issues,
                        "deterministic_summary": deterministic_summary,
                        "instructions": {
                            "output_format": {"summary": ["string"]},
                            "constraints": [
                                "Do not invent facts.",
                                "Return 2-4 short bullets.",
                                "Focus on prioritization and operational impact.",
                                "Avoid repeating the same idea in multiple bullets.",
                            ],
                        },
                    }
                ),
            },
        ],
    }

    completion = await _call_openai_chat(payload=payload, settings=settings)
    if completion is None:
        return deterministic_summary

    parsed = _parse_json_object(completion)
    if parsed is None:
        return deterministic_summary

    return _safe_list(parsed.get("summary"), deterministic_summary)


async def enhance_timeline_summaries_with_openai(
    *,
    deterministic_weekly_summary: list[str],
    deterministic_monthly_summary: list[str],
    timeline_counts: dict[str, int],
    settings: Settings,
) -> tuple[list[str], list[str]]:
    if not settings.openai_api_key:
        return deterministic_weekly_summary, deterministic_monthly_summary

    payload = {
        "model": settings.openai_model,
        "temperature": 0.2,
        "response_format": {"type": "json_object"},
        "messages": [
            {
                "role": "system",
                "content": (
                    "You are a founder operations assistant. Improve summary wording while staying strictly "
                    "faithful to the deterministic timeline metrics and operational counts provided."
                ),
            },
            {
                "role": "user",
                "content": json.dumps(
                    {
                        "timeline_counts": timeline_counts,
                        "deterministic_weekly_summary": deterministic_weekly_summary,
                        "deterministic_monthly_summary": deterministic_monthly_summary,
                        "instructions": {
                            "output_format": {
                                "weekly_summary": ["string"],
                                "monthly_summary": ["string"],
                            },
                            "constraints": [
                                "Do not invent facts.",
                                "Keep weekly summary to 2-3 bullets.",
                                "Keep monthly summary to 2-3 bullets.",
                                "Focus on founder/operator decision usefulness.",
                            ],
                        },
                    }
                ),
            },
        ],
    }

    completion = await _call_openai_chat(payload=payload, settings=settings)
    if completion is None:
        return deterministic_weekly_summary, deterministic_monthly_summary

    parsed = _parse_json_object(completion)
    if parsed is None:
        return deterministic_weekly_summary, deterministic_monthly_summary

    return (
        _safe_list(parsed.get("weekly_summary"), deterministic_weekly_summary),
        _safe_list(parsed.get("monthly_summary"), deterministic_monthly_summary),
    )


async def enhance_briefing_wording_with_openai(
    *,
    headline: str,
    summary: str,
    top_findings: list[str],
    recommended_moves: list[str],
    focus: str,
    briefing_type: str,
    source_snapshot: dict[str, Any],
    settings: Settings,
) -> tuple[str, str, list[str], list[str], bool]:
    if not settings.openai_api_key:
        return headline, summary, top_findings, recommended_moves, False

    payload = {
        "model": settings.openai_model,
        "temperature": 0.2,
        "response_format": {"type": "json_object"},
        "messages": [
            {
                "role": "system",
                "content": (
                    "You are a founder/operator briefing editor. Improve clarity and concise wording "
                    "without changing facts, metrics, or scope."
                ),
            },
            {
                "role": "user",
                "content": json.dumps(
                    {
                        "focus": focus,
                        "briefing_type": briefing_type,
                        "source_snapshot": source_snapshot,
                        "deterministic": {
                            "headline": headline,
                            "summary": summary,
                            "top_findings": top_findings,
                            "recommended_moves": recommended_moves,
                        },
                        "instructions": {
                            "output_format": {
                                "headline": "string",
                                "summary": "string",
                                "top_findings": ["string"],
                                "recommended_moves": ["string"],
                            },
                            "constraints": [
                                "Do not invent facts.",
                                "Keep concise and executive-readable.",
                                "Preserve intent and factual numbers.",
                            ],
                        },
                    }
                ),
            },
        ],
    }

    completion = await _call_openai_chat(payload=payload, settings=settings)
    if completion is None:
        return headline, summary, top_findings, recommended_moves, False

    parsed = _parse_json_object(completion)
    if parsed is None:
        return headline, summary, top_findings, recommended_moves, False

    polished_headline = _safe_text(parsed.get("headline"), headline)
    polished_summary = _safe_text(parsed.get("summary"), summary)
    polished_findings = _safe_list(parsed.get("top_findings"), top_findings)[:6]
    polished_moves = _safe_list(parsed.get("recommended_moves"), recommended_moves)[:6]

    llm_enhanced = (
        polished_headline != headline
        or polished_summary != summary
        or polished_findings != top_findings
        or polished_moves != recommended_moves
    )
    return polished_headline, polished_summary, polished_findings, polished_moves, llm_enhanced


async def _call_openai_chat(*, payload: dict[str, Any], settings: Settings) -> str | None:
    try:
        async with httpx.AsyncClient(timeout=httpx.Timeout(settings.openai_timeout_seconds)) as client:
            response = await client.post(
                "https://api.openai.com/v1/chat/completions",
                headers={
                    "Authorization": f"Bearer {settings.openai_api_key}",
                    "Content-Type": "application/json",
                },
                json=payload,
            )
            response.raise_for_status()
            data = response.json()
    except (httpx.HTTPError, ValueError):
        return None

    try:
        return str(data["choices"][0]["message"]["content"]).strip()
    except (KeyError, IndexError, TypeError):
        return None


def _parse_json_object(content: str) -> dict[str, Any] | None:
    text = content.strip()
    if text.startswith("```"):
        text = text.strip("`")
        if text.startswith("json"):
            text = text[4:].strip()
    try:
        value = json.loads(text)
    except json.JSONDecodeError:
        return None
    if isinstance(value, dict):
        return value
    return None


def _safe_text(value: Any, fallback: str) -> str:
    if isinstance(value, str) and value.strip():
        return value.strip()
    return fallback


def _safe_list(value: Any, fallback: list[str]) -> list[str]:
    if isinstance(value, list):
        cleaned = [item.strip() for item in value if isinstance(item, str) and item.strip()]
        if cleaned:
            return cleaned[:5]
    return fallback
