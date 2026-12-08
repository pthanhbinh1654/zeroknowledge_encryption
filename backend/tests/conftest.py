"""Pytest fixtures providing isolated in-memory MongoDB and MinIO backends."""

import copy
import os
import re
import sys
from pathlib import Path

BACKEND_ROOT = str(Path(__file__).resolve().parents[1])
if BACKEND_ROOT not in sys.path:
    sys.path.insert(0, BACKEND_ROOT)
from dataclasses import dataclass
from datetime import datetime
from typing import Any, Dict, Iterable, List, Optional, Sequence, Tuple, Union

import pytest
from bson import ObjectId

os.environ.setdefault("TESTING", "true")
os.environ.setdefault("ENVIRONMENT", "development")
os.environ.setdefault("HCAPTCHA_ENABLED", "false")
os.environ.setdefault("SECRET_KEY", "test-secret-key-at-least-32-bytes-long-for-jwt")
# Never let a developer's local backend/.env send real SMTP emails during pytest
os.environ["SMTP_USERNAME"] = ""
os.environ["SMTP_PASSWORD"] = ""

from fastapi.testclient import TestClient  # noqa: E402

from app.core.config import settings  # noqa: E402
from app.core.minio_client import minio_client  # noqa: E402
from app.database import set_database_for_testing  # noqa: E402
from main import app  # noqa: E402


@dataclass
class _InsertOneResult:
    inserted_id: Any


@dataclass
class _UpdateResult:
    matched_count: int
    modified_count: int


@dataclass
class _DeleteResult:
    deleted_count: int


def _get_nested(doc: Dict[str, Any], dotted_key: str) -> Any:
    current: Any = doc
    for part in dotted_key.split("."):
        if isinstance(current, dict) and part in current:
            current = current[part]
        else:
            return None
    return current


def _matches_condition(value: Any, cond: Any) -> bool:
    if isinstance(cond, dict) and any(k.startswith("$") for k in cond):
        for op, expected in cond.items():
            if op == "$gt":
                if value is None or not (value > expected):
                    return False
            elif op == "$gte":
                if value is None or not (value >= expected):
                    return False
            elif op == "$lt":
                if value is None or not (value < expected):
                    return False
            elif op == "$lte":
                if value is None or not (value <= expected):
                    return False
            elif op == "$ne":
                if value == expected:
                    return False
            elif op == "$in":
                if value not in expected:
                    return False
            elif op == "$regex":
                flags = re.IGNORECASE if "i" in str(cond.get("$options", "")) else 0
                pattern = re.compile(expected, flags)
                if value is None or not pattern.search(str(value)):
                    return False
            elif op == "$options":
                continue
        return True
    return value == cond


def _matches_query(doc: Dict[str, Any], query: Optional[Dict[str, Any]]) -> bool:
    if not query:
        return True
    for key, cond in query.items():
        if key == "$or":
            if not any(_matches_query(doc, branch) for branch in cond):
                return False
        elif key == "$and":
            if not all(_matches_query(doc, branch) for branch in cond):
                return False
        else:
            val = _get_nested(doc, key)
            if not _matches_condition(val, cond):
                return False
    return True


def _apply_projection(
    doc: Dict[str, Any], projection: Optional[Dict[str, int]]
) -> Dict[str, Any]:
    copied = copy.deepcopy(doc)
    if not projection:
        return copied

    include_keys = [k for k, v in projection.items() if v and k != "_id"]
    if include_keys:
        result: Dict[str, Any] = {}
        if projection.get("_id", 1) != 0 and "_id" in copied:
            result["_id"] = copied["_id"]
        for k in include_keys:
            if k in copied:
                result[k] = copied[k]
        return result

    for k, v in projection.items():
        if v == 0:
            copied.pop(k, None)
    return copied


class InMemoryCursor:
    """Chainable cursor mimicking pymongo Cursor."""

    def __init__(self, docs: List[Dict[str, Any]]):
        self._docs = docs

    def sort(
        self,
        key_or_list: Union[str, Sequence[Tuple[str, int]]],
        direction: int = 1,
    ) -> "InMemoryCursor":
        if isinstance(key_or_list, str):
            specs = [(key_or_list, direction)]
        else:
            specs = list(key_or_list)

        for field, dir_flag in reversed(specs):
            reverse = dir_flag < 0
            self._docs.sort(
                key=lambda d: (
                    _get_nested(d, field) is not None,
                    _get_nested(d, field) or 0,
                ),
                reverse=reverse,
            )
        return self

    def skip(self, count: int) -> "InMemoryCursor":
        self._docs = self._docs[max(0, count) :]
        return self

    def limit(self, count: int) -> "InMemoryCursor":
        if count >= 0:
            self._docs = self._docs[:count]
        return self

    def __iter__(self):
        return iter(self._docs)


def _eval_expr(doc: Dict[str, Any], expr: Any) -> Any:
    if expr is None:
        return None
    if isinstance(expr, str) and expr.startswith("$"):
        return _get_nested(doc, expr[1:])
    if isinstance(expr, dict):
        if "$dateToString" in expr:
            spec = expr["$dateToString"]
            dt = _eval_expr(doc, spec.get("date"))
            fmt = spec.get("format", "%Y-%m-%d")
            return dt.strftime(fmt) if isinstance(dt, datetime) else ""
        return {k: _eval_expr(doc, v) for k, v in expr.items()}
    return expr


class InMemoryCollection:
    """Lightweight in-memory MongoDB collection for integration testing."""

    def __init__(self, name: str):
        self.name = name
        self._docs: List[Dict[str, Any]] = []

    def create_index(self, *args: Any, **kwargs: Any) -> str:
        return "idx_ok"

    def insert_one(self, doc: Dict[str, Any]) -> _InsertOneResult:
        stored = copy.deepcopy(doc)
        if "_id" not in stored:
            stored["_id"] = ObjectId()
        self._docs.append(stored)
        return _InsertOneResult(inserted_id=stored["_id"])

    def find_one(
        self,
        query: Optional[Dict[str, Any]] = None,
        projection: Optional[Dict[str, int]] = None,
    ) -> Optional[Dict[str, Any]]:
        for doc in self._docs:
            if _matches_query(doc, query):
                return _apply_projection(doc, projection)
        return None

    def find(
        self,
        query: Optional[Dict[str, Any]] = None,
        projection: Optional[Dict[str, int]] = None,
    ) -> InMemoryCursor:
        matched = [
            _apply_projection(doc, projection)
            for doc in self._docs
            if _matches_query(doc, query)
        ]
        return InMemoryCursor(matched)

    def count_documents(self, query: Optional[Dict[str, Any]] = None) -> int:
        return sum(1 for doc in self._docs if _matches_query(doc, query))

    def distinct(
        self, field: str, query: Optional[Dict[str, Any]] = None
    ) -> List[Any]:
        values: List[Any] = []
        for doc in self._docs:
            if _matches_query(doc, query):
                val = _get_nested(doc, field)
                if val is not None and val not in values:
                    values.append(val)
        return values

    def update_one(
        self, query: Dict[str, Any], update: Dict[str, Any]
    ) -> _UpdateResult:
        for doc in self._docs:
            if _matches_query(doc, query):
                modified = self._apply_update(doc, update)
                return _UpdateResult(matched_count=1, modified_count=int(modified))
        return _UpdateResult(matched_count=0, modified_count=0)

    def update_many(
        self, query: Dict[str, Any], update: Dict[str, Any]
    ) -> _UpdateResult:
        matched = 0
        modified = 0
        for doc in self._docs:
            if _matches_query(doc, query):
                matched += 1
                if self._apply_update(doc, update):
                    modified += 1
        return _UpdateResult(matched_count=matched, modified_count=modified)

    def _apply_update(self, doc: Dict[str, Any], update: Dict[str, Any]) -> bool:
        changed = False
        if "$set" in update:
            for k, v in update["$set"].items():
                if doc.get(k) != v:
                    changed = True
                doc[k] = copy.deepcopy(v)
        if "$inc" in update:
            for k, delta in update["$inc"].items():
                doc[k] = doc.get(k, 0) + delta
                changed = True
        return changed

    def delete_one(self, query: Dict[str, Any]) -> _DeleteResult:
        for idx, doc in enumerate(self._docs):
            if _matches_query(doc, query):
                del self._docs[idx]
                return _DeleteResult(deleted_count=1)
        return _DeleteResult(deleted_count=0)

    def delete_many(self, query: Dict[str, Any]) -> _DeleteResult:
        before = len(self._docs)
        self._docs = [d for d in self._docs if not _matches_query(d, query)]
        return _DeleteResult(deleted_count=before - len(self._docs))

    def aggregate(self, pipeline: Iterable[Dict[str, Any]]) -> List[Dict[str, Any]]:
        docs = [copy.deepcopy(d) for d in self._docs]
        for stage in pipeline:
            if "$match" in stage:
                docs = [d for d in docs if _matches_query(d, stage["$match"])]
            elif "$group" in stage:
                spec = stage["$group"]
                id_expr = spec["_id"]
                groups: List[Tuple[Any, List[Dict[str, Any]]]] = []
                for d in docs:
                    gid = _eval_expr(d, id_expr)
                    for existing_id, bucket in groups:
                        if existing_id == gid:
                            bucket.append(d)
                            break
                    else:
                        groups.append((gid, [d]))

                grouped_docs: List[Dict[str, Any]] = []
                for gid, bucket in groups:
                    row: Dict[str, Any] = {"_id": gid}
                    for field, agg_op in spec.items():
                        if field == "_id":
                            continue
                        if "$sum" in agg_op:
                            target = agg_op["$sum"]
                            if isinstance(target, (int, float)):
                                row[field] = target * len(bucket)
                            else:
                                row[field] = sum(
                                    (_eval_expr(item, target) or 0) for item in bucket
                                )
                        elif "$avg" in agg_op:
                            target = agg_op["$avg"]
                            vals = [
                                (_eval_expr(item, target) or 0) for item in bucket
                            ]
                            row[field] = (sum(vals) / len(vals)) if vals else 0
                    grouped_docs.append(row)
                docs = grouped_docs
            elif "$sort" in stage:
                for field, dir_flag in reversed(list(stage["$sort"].items())):
                    docs.sort(
                        key=lambda d: _get_nested(d, field) or 0,
                        reverse=dir_flag < 0,
                    )
            elif "$limit" in stage:
                docs = docs[: stage["$limit"]]
        return docs


class InMemoryDatabase:
    """In-memory MongoDB database container."""

    def __init__(self):
        self._collections: Dict[str, InMemoryCollection] = {}

    def command(self, name: str, *args: Any, **kwargs: Any) -> Dict[str, Any]:
        if name == "ping":
            return {"ok": 1.0}
        return {"ok": 1.0}

    def __getitem__(self, name: str) -> InMemoryCollection:
        if name not in self._collections:
            self._collections[name] = InMemoryCollection(name)
        return self._collections[name]

    def __getattr__(self, name: str) -> InMemoryCollection:
        if name.startswith("_"):
            raise AttributeError(name)
        return self[name]


class InMemoryMinIOStore:
    """Bucket-aware in-memory MinIO object store to verify per-user bucket isolation."""

    def __init__(self):
        self.buckets: Dict[str, Dict[str, bytes]] = {}


@pytest.fixture()
def mock_env(monkeypatch: pytest.MonkeyPatch):
    settings.TESTING = True
    settings.ENVIRONMENT = "development"
    settings.HCAPTCHA_ENABLED = False
    settings.RATE_LIMIT_ENABLED = False
    settings.SMTP_USERNAME = None
    settings.SMTP_PASSWORD = None

    fake_db = InMemoryDatabase()
    set_database_for_testing(fake_db)

    store = InMemoryMinIOStore()

    def _check_conn(bucket_name: Optional[str] = None) -> bool:
        b = bucket_name or minio_client.default_bucket_name
        store.buckets.setdefault(b, {})
        return True

    def _upload(
        file_name: str,
        file_data: Any,
        file_size: int,
        user_email: Optional[str] = None,
    ) -> bool:
        bucket = (
            minio_client._get_user_bucket_name(user_email)
            if user_email
            else minio_client.default_bucket_name
        )
        store.buckets.setdefault(bucket, {})[file_name] = file_data.read()
        return True

    def _download(
        file_name: str, user_email: Optional[str] = None
    ) -> Optional[bytes]:
        if user_email:
            bucket = minio_client._get_user_bucket_name(user_email)
            if file_name in store.buckets.get(bucket, {}):
                return store.buckets[bucket][file_name]
        return store.buckets.get(minio_client.default_bucket_name, {}).get(file_name)

    def _delete(file_name: str, user_email: Optional[str] = None) -> bool:
        bucket = (
            minio_client._get_user_bucket_name(user_email)
            if user_email
            else minio_client.default_bucket_name
        )
        if file_name in store.buckets.get(bucket, {}):
            del store.buckets[bucket][file_name]
            return True
        return False

    monkeypatch.setattr(minio_client, "_check_connection", _check_conn)
    monkeypatch.setattr(minio_client, "upload_file", _upload)
    monkeypatch.setattr(minio_client, "download_file", _download)
    monkeypatch.setattr(minio_client, "delete_file", _delete)

    yield {"db": fake_db, "minio": store}

    set_database_for_testing(None)


@pytest.fixture()
def client(mock_env):
    with TestClient(app) as test_client:
        yield test_client
