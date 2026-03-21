from __future__ import annotations

import asyncio
from collections.abc import Mapping
from typing import Any

from app.clients.justpaid import JustPaidAPIError, JustPaidClient
from app.schemas.contract import ContractDetailResponse, merge_contract_data, normalize_contract


async def enrich_contracts_with_details(
    *,
    client: JustPaidClient,
    contracts_raw: list[dict[str, Any]],
    concurrency_limit: int = 5,
) -> list[ContractDetailResponse]:
    list_contracts = [
        normalize_contract(raw, source_record_type="list")
        for raw in contracts_raw
        if isinstance(raw, Mapping)
    ]
    semaphore = asyncio.Semaphore(max(1, concurrency_limit))

    async def _fetch_detail(list_contract: ContractDetailResponse) -> ContractDetailResponse:
        contract_id = list_contract.uuid
        if not contract_id:
            return list_contract

        async with semaphore:
            try:
                detail_raw = await client.get_contract(contract_id)
            except JustPaidAPIError:
                return list_contract

        if not isinstance(detail_raw, Mapping):
            return list_contract

        detail_contract = normalize_contract(detail_raw, source_record_type="detail")
        return merge_contract_data(detail_contract=detail_contract, list_contract=list_contract)

    return await asyncio.gather(*[_fetch_detail(contract) for contract in list_contracts])
