from __future__ import annotations

from collections.abc import Mapping
from dataclasses import dataclass
from typing import Any

import httpx

from app.core.config import Settings


@dataclass
class JustPaidAPIError(Exception):
    status_code: int
    detail: str


class JustPaidClient:
    """Thin async client for JustPaid API with path behavior baked in."""

    def __init__(self, settings: Settings):
        self._base_url = settings.justpaid_base_url.rstrip("/")
        self._api_key = settings.justpaid_api_key
        self._timeout = settings.request_timeout_seconds
        self._client: httpx.AsyncClient | None = None

    async def __aenter__(self) -> JustPaidClient:
        self._client = httpx.AsyncClient(
            base_url=self._base_url,
            headers={
                "Authorization": f"Bearer {self._api_key}",
                "Accept": "application/json",
            },
            timeout=httpx.Timeout(self._timeout),
            follow_redirects=True,
        )
        return self

    async def __aexit__(self, exc_type: Any, exc: Any, tb: Any) -> None:
        await self.close()

    async def close(self) -> None:
        if self._client is not None:
            await self._client.aclose()
            self._client = None

    async def list_contracts(self) -> list[dict[str, Any]]:
        """List endpoint with required trailing slash."""
        payload = await self._get("/api/v1/contract/")
        return self._extract_list(payload)

    async def get_contract(self, contract_id: str) -> dict[str, Any]:
        """Detail endpoint without trailing slash."""
        payload = await self._get(f"/api/v1/contract/{contract_id}")
        return self._extract_detail(payload, entity_key="contract")

    async def list_invoices(self) -> list[dict[str, Any]]:
        """List endpoint with required trailing slash."""
        payload = await self._get("/api/v1/invoice/")
        return self._extract_list(payload)

    async def get_invoice(self, invoice_id: str) -> dict[str, Any]:
        """Detail endpoint without trailing slash."""
        payload = await self._get(f"/api/v1/invoice/{invoice_id}")
        return self._extract_detail(payload, entity_key="invoice")

    async def get_mrr_metrics(self) -> Any:
        """MRR metrics endpoint."""
        return await self._get("/api/v1/metrics/mrr")

    async def _get(self, path: str) -> Any:
        if self._client is None:
            raise RuntimeError("JustPaidClient must be used as an async context manager.")

        try:
            response = await self._client.get(path)
            response.raise_for_status()
        except httpx.HTTPStatusError as exc:
            detail = self._extract_error_detail(exc.response)
            raise JustPaidAPIError(status_code=exc.response.status_code, detail=detail) from exc
        except httpx.RequestError as exc:
            raise JustPaidAPIError(
                status_code=502,
                detail=f"Failed to reach JustPaid API: {exc}",
            ) from exc

        try:
            return response.json()
        except ValueError as exc:
            raise JustPaidAPIError(status_code=502, detail="JustPaid API returned non-JSON response") from exc

    @staticmethod
    def _extract_error_detail(response: httpx.Response) -> str:
        try:
            payload = response.json()
        except ValueError:
            return response.text or f"JustPaid API error ({response.status_code})"

        if isinstance(payload, Mapping):
            for key in ("detail", "error", "message"):
                value = payload.get(key)
                if isinstance(value, str) and value.strip():
                    return value
        return f"JustPaid API error ({response.status_code})"

    @staticmethod
    def _extract_list(payload: Any) -> list[dict[str, Any]]:
        if isinstance(payload, list):
            return [item for item in payload if isinstance(item, dict)]

        if not isinstance(payload, Mapping):
            return []

        list_candidates: list[Any] = [
            payload.get("items"),
            payload.get("contracts"),
            payload.get("data"),
            payload.get("results"),
        ]

        nested_data = payload.get("data")
        if isinstance(nested_data, Mapping):
            list_candidates.extend(
                [
                    nested_data.get("items"),
                    nested_data.get("contracts"),
                    nested_data.get("results"),
                ]
            )

        for candidate in list_candidates:
            if isinstance(candidate, list):
                return [item for item in candidate if isinstance(item, dict)]

        return []

    @staticmethod
    def _extract_detail(payload: Any, entity_key: str) -> dict[str, Any]:
        if not isinstance(payload, Mapping):
            return {}

        if entity_key in payload and isinstance(payload[entity_key], Mapping):
            return dict(payload[entity_key])

        data = payload.get("data")
        if isinstance(data, Mapping):
            entity = data.get(entity_key)
            if isinstance(entity, Mapping):
                return dict(entity)
            return dict(data)

        return dict(payload)
