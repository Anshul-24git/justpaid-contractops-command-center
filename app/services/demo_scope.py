from __future__ import annotations

from collections.abc import Mapping, Sequence
from typing import TypeVar

from app.core.config import Settings

TContract = TypeVar("TContract")


def filter_contracts_for_demo_scope(
    contracts: Sequence[TContract],
    *,
    settings: Settings,
) -> list[TContract]:
    if not settings.demo_mode:
        return list(contracts)

    allowed_uuids = {value.strip() for value in settings.demo_curated_contract_uuids if value.strip()}
    if not allowed_uuids:
        return list(contracts)

    return [
        contract
        for contract in contracts
        if _extract_uuid(contract) in allowed_uuids
    ]


def _extract_uuid(contract: TContract) -> str:
    if isinstance(contract, Mapping):
        value = contract.get("uuid")
        return str(value).strip() if isinstance(value, str) else ""

    value = getattr(contract, "uuid", None)
    return str(value).strip() if isinstance(value, str) else ""
