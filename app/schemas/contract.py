from __future__ import annotations

from collections.abc import Mapping
from typing import Any, Literal

from pydantic import BaseModel, Field


class ContractDetailResponse(BaseModel):
    uuid: str | None = None
    title: str | None = None
    customer_name: str | None = None
    customer_uuid: str | None = None
    contract_status: str | None = None
    contract_start_date: str | None = None
    contract_end_date: str | None = None
    contract_amount: float | None = None
    currency: str | None = None
    payment_terms: str | None = None
    is_evergreen: bool | None = None
    invoice_start_date: str | None = None
    preferred_invoice_day: int | None = None
    plan_items: list[dict[str, Any]] = Field(default_factory=list)
    contract_summary: str | None = None
    source_record_type: Literal["list", "detail", "unknown"] = Field(default="unknown", exclude=True)
    field_presence: dict[str, bool] = Field(default_factory=dict, exclude=True)


class ContractListResponse(BaseModel):
    count: int
    items: list[ContractDetailResponse]


TRACKED_FIELDS = {
    "uuid",
    "title",
    "customer",
    "contract_status",
    "contract_start_date",
    "contract_end_date",
    "contract_amount",
    "currency",
    "payment_terms",
    "is_evergreen",
    "invoice_start_date",
    "preferred_invoice_day",
    "plan_items",
    "contract_summary",
}


def normalize_contract(
    raw: Mapping[str, Any],
    *,
    source_record_type: Literal["list", "detail", "unknown"] = "unknown",
) -> ContractDetailResponse:
    customer = raw.get("customer")

    customer_name: str | None = None
    customer_uuid: str | None = None

    if isinstance(customer, Mapping):
        customer_name = _safe_str(customer.get("name"))
        customer_uuid = _safe_str(customer.get("uuid"))
    elif isinstance(customer, str):
        customer_name = customer

    plan_items_raw = raw.get("plan_items")
    plan_items: list[dict[str, Any]] = []
    if isinstance(plan_items_raw, list):
        plan_items = [item for item in plan_items_raw if isinstance(item, dict)]

    field_presence = {field: field in raw for field in TRACKED_FIELDS}
    if isinstance(customer, Mapping):
        field_presence["customer_name"] = "name" in customer
        field_presence["customer_uuid"] = "uuid" in customer
    else:
        field_presence["customer_name"] = "customer" in raw
        field_presence["customer_uuid"] = False

    return ContractDetailResponse(
        uuid=_safe_str(raw.get("uuid")),
        title=_safe_str(raw.get("title")),
        customer_name=customer_name,
        customer_uuid=customer_uuid,
        contract_status=_safe_str(raw.get("contract_status")),
        contract_start_date=_safe_str(raw.get("contract_start_date")),
        contract_end_date=_safe_str(raw.get("contract_end_date")),
        contract_amount=_safe_float(raw.get("contract_amount")),
        currency=_safe_str(raw.get("currency")),
        payment_terms=_safe_str(raw.get("payment_terms")),
        is_evergreen=_safe_bool(raw.get("is_evergreen")),
        invoice_start_date=_safe_str(raw.get("invoice_start_date")),
        preferred_invoice_day=_safe_int(raw.get("preferred_invoice_day")),
        plan_items=plan_items,
        contract_summary=_safe_str(raw.get("contract_summary")),
        source_record_type=source_record_type,
        field_presence=field_presence,
    )


def merge_contract_data(
    *,
    detail_contract: ContractDetailResponse,
    list_contract: ContractDetailResponse,
) -> ContractDetailResponse:
    merged = detail_contract.model_copy(deep=True)

    scalar_fields = [
        "uuid",
        "title",
        "customer_name",
        "customer_uuid",
        "contract_status",
        "contract_start_date",
        "contract_end_date",
        "contract_amount",
        "currency",
        "payment_terms",
        "is_evergreen",
        "invoice_start_date",
        "preferred_invoice_day",
        "contract_summary",
    ]
    for field in scalar_fields:
        detail_value = getattr(detail_contract, field)
        if detail_value is None:
            setattr(merged, field, getattr(list_contract, field))

    if not detail_contract.plan_items and list_contract.plan_items:
        merged.plan_items = list_contract.plan_items

    presence_union: dict[str, bool] = {}
    all_fields = set(detail_contract.field_presence) | set(list_contract.field_presence)
    for field in all_fields:
        presence_union[field] = detail_contract.field_presence.get(field, False) or list_contract.field_presence.get(field, False)

    merged.field_presence = presence_union
    return merged


def _safe_str(value: Any) -> str | None:
    if value is None:
        return None
    if isinstance(value, str):
        value = value.strip()
        return value or None
    return str(value)


def _safe_float(value: Any) -> float | None:
    if value is None:
        return None
    try:
        return float(value)
    except (TypeError, ValueError):
        return None


def _safe_bool(value: Any) -> bool | None:
    if isinstance(value, bool):
        return value
    if isinstance(value, str):
        lowered = value.strip().lower()
        if lowered in {"true", "1", "yes"}:
            return True
        if lowered in {"false", "0", "no"}:
            return False
    return None


def _safe_int(value: Any) -> int | None:
    if value is None:
        return None
    try:
        return int(value)
    except (TypeError, ValueError):
        return None
