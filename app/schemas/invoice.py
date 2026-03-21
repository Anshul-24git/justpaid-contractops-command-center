from __future__ import annotations

from collections.abc import Mapping
from typing import Any

from pydantic import BaseModel


class InvoiceSummary(BaseModel):
    uuid: str | None = None
    customer_name: str | None = None
    customer_uuid: str | None = None
    status: str | None = None
    amount: float | None = None
    due_date: str | None = None
    invoice_date: str | None = None
    payment_link: str | None = None
    currency: str | None = None
    description: str | None = None
    created_at: str | None = None


def normalize_invoice(raw: Mapping[str, Any]) -> InvoiceSummary:
    customer = raw.get("customer")
    customer_name: str | None = None
    customer_uuid: str | None = None

    if isinstance(customer, Mapping):
        customer_name = _safe_str(customer.get("name"))
        customer_uuid = _safe_str(customer.get("uuid"))
    elif isinstance(customer, str):
        customer_name = customer

    return InvoiceSummary(
        uuid=_safe_str(raw.get("uuid")),
        customer_name=customer_name,
        customer_uuid=customer_uuid,
        status=_safe_str(raw.get("status")),
        amount=_safe_float(raw.get("amount")),
        due_date=_safe_str(raw.get("due_date")),
        invoice_date=_safe_str(raw.get("invoice_date")),
        payment_link=_safe_str(raw.get("payment_link")),
        currency=_safe_str(raw.get("currency")),
        description=_safe_str(raw.get("description")),
        created_at=_safe_str(raw.get("created_at")),
    )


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
