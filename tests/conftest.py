from collections.abc import AsyncIterator
from typing import Any

import pytest
from fastapi.testclient import TestClient

from app.api.dependencies import get_justpaid_client
from app.core.config import get_settings
from app.main import app


class FakeJustPaidClient:
    def __init__(
        self,
        contracts: list[dict[str, Any]] | None = None,
        detail: dict[str, Any] | None = None,
        details_by_id: dict[str, dict[str, Any]] | None = None,
        invoices: list[dict[str, Any]] | None = None,
        mrr_payload: dict[str, Any] | None = None,
    ):
        self._contracts = contracts or []
        self._detail = detail or {}
        self._details_by_id = details_by_id or {}
        self._invoices = invoices or []
        self._mrr_payload = mrr_payload or {"request_id": "test", "data": []}

    async def list_contracts(self) -> list[dict[str, Any]]:
        return self._contracts

    async def get_contract(self, contract_id: str) -> dict[str, Any]:
        if contract_id in self._details_by_id:
            return self._details_by_id[contract_id]

        if self._detail:
            return self._detail

        for contract in self._contracts:
            if contract.get("uuid") == contract_id:
                return contract
        return {}

    async def list_invoices(self) -> list[dict[str, Any]]:
        return self._invoices

    async def get_mrr_metrics(self) -> dict[str, Any]:
        return self._mrr_payload


@pytest.fixture
def client() -> TestClient:
    def _clear_overrides() -> None:
        app.dependency_overrides.clear()

    _clear_overrides()
    test_client = TestClient(app)
    try:
        yield test_client
    finally:
        _clear_overrides()


@pytest.fixture(autouse=True)
def default_test_settings(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("DEMO_MODE", "false")
    get_settings.cache_clear()
    yield
    get_settings.cache_clear()


@pytest.fixture
def override_justpaid_client() -> Any:
    def _override(
        payload_contracts: list[dict[str, Any]] | None = None,
        payload_detail: dict[str, Any] | None = None,
        payload_details_by_id: dict[str, dict[str, Any]] | None = None,
        payload_invoices: list[dict[str, Any]] | None = None,
        payload_mrr: dict[str, Any] | None = None,
    ) -> None:
        async def _provider() -> AsyncIterator[FakeJustPaidClient]:
            yield FakeJustPaidClient(
                contracts=payload_contracts,
                detail=payload_detail,
                details_by_id=payload_details_by_id,
                invoices=payload_invoices,
                mrr_payload=payload_mrr,
            )

        app.dependency_overrides[get_justpaid_client] = _provider

    return _override
