"""Observation storage interface with an in-memory default and a DynamoDB adapter."""

from __future__ import annotations

from copy import deepcopy
from decimal import Decimal
import os
import threading
from typing import Any, Mapping, Protocol


class ObservationStore(Protocol):
    storage_kind: str

    def list_observations(self) -> list[dict[str, Any]]:
        ...

    def save_observation(self, observation: Mapping[str, Any]) -> dict[str, Any]:
        ...


class InMemoryObservationStore:
    """Thread-safe local store for development and unit tests (resets on restart)."""

    storage_kind = "in_memory"

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._items: list[dict[str, Any]] = []

    def list_observations(self) -> list[dict[str, Any]]:
        with self._lock:
            return [deepcopy(item) for item in self._items]

    def save_observation(self, observation: Mapping[str, Any]) -> dict[str, Any]:
        record = deepcopy(dict(observation))
        with self._lock:
            self._items.insert(0, record)
        return deepcopy(record)


def _to_dynamodb(value: Any) -> Any:
    if isinstance(value, float):
        return Decimal(str(value))
    if isinstance(value, dict):
        return {k: _to_dynamodb(v) for k, v in value.items()}
    if isinstance(value, list):
        return [_to_dynamodb(v) for v in value]
    return value


def _from_dynamodb(value: Any) -> Any:
    if isinstance(value, Decimal):
        return int(value) if value % 1 == 0 else float(value)
    if isinstance(value, dict):
        return {k: _from_dynamodb(v) for k, v in value.items()}
    if isinstance(value, list):
        return [_from_dynamodb(v) for v in value]
    return value


class DynamoDBObservationStore:
    """Future AWS adapter. Expects boto3 and IAM execution role credentials at runtime."""

    storage_kind = "dynamodb"

    def __init__(self, table_name: str, region_name: str | None = None) -> None:
        if not table_name.strip():
            raise ValueError("DynamoDB table name must not be empty.")
        # Import lazily so local testing works without installing boto3.
        import boto3  # type: ignore[import-not-found]

        resource = boto3.resource("dynamodb", region_name=region_name)
        self._table = resource.Table(table_name)

    def list_observations(self) -> list[dict[str, Any]]:
        items: list[dict[str, Any]] = []
        response = self._table.scan()
        items.extend(_from_dynamodb(response.get("Items", [])))
        while "LastEvaluatedKey" in response:
            response = self._table.scan(ExclusiveStartKey=response["LastEvaluatedKey"])
            items.extend(_from_dynamodb(response.get("Items", [])))
        items.sort(key=lambda item: str(item.get("createdAt", "")), reverse=True)
        return items

    def save_observation(self, observation: Mapping[str, Any]) -> dict[str, Any]:
        self._table.put_item(Item=_to_dynamodb(dict(observation)))
        return deepcopy(dict(observation))


def create_store_from_env() -> ObservationStore:
    """Select DynamoDB when configured; never fall back to in-memory inside AWS Lambda."""
    table_name = os.environ.get("OBSERVATIONS_TABLE", "").strip()
    if table_name:
        region_name = os.environ.get("AWS_REGION") or os.environ.get("AWS_DEFAULT_REGION")
        return DynamoDBObservationStore(table_name=table_name, region_name=region_name)

    if os.environ.get("AWS_LAMBDA_FUNCTION_NAME", "").strip():
        raise RuntimeError(
            "OBSERVATIONS_TABLE environment variable is required when running in AWS Lambda."
        )

    return InMemoryObservationStore()
