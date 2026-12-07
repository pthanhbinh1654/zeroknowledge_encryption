"""
SQLite Document Store (PyMongo-Compatible Subset)
=================================================
Durable embedded document store using Python's stdlib sqlite3 (WAL mode).
Enables single-container self-hosting without requiring an external MongoDB
service, while keeping 100% API compatibility with existing MongoDB services.
"""

from __future__ import annotations

import copy
import json
import re
import sqlite3
import threading
from datetime import datetime
from pathlib import Path
from typing import Any, Dict, Iterable, List, Optional, Tuple

from bson import ObjectId


def _encode_value(value: Any) -> Any:
    if isinstance(value, ObjectId):
        return {"$oid": str(value)}
    if isinstance(value, datetime):
        return {"$date": value.isoformat()}
    if isinstance(value, dict):
        return {k: _encode_value(v) for k, v in value.items()}
    if isinstance(value, list):
        return [_encode_value(v) for v in value]
    return value


def _decode_value(value: Any) -> Any:
    if isinstance(value, dict):
        if len(value) == 1 and "$oid" in value:
            return ObjectId(value["$oid"])
        if len(value) == 1 and "$date" in value:
            return datetime.fromisoformat(value["$date"])
        return {k: _decode_value(v) for k, v in value.items()}
    if isinstance(value, list):
        return [_decode_value(v) for v in value]
    return value


def _get_nested(doc: Dict[str, Any], path: str) -> Tuple[bool, Any]:
    curr: Any = doc
    for part in path.split("."):
        if isinstance(curr, dict) and part in curr:
            curr = curr[part]
        else:
            return False, None
    return True, curr


def _set_nested(doc: Dict[str, Any], path: str, value: Any) -> None:
    parts = path.split(".")
    curr = doc
    for part in parts[:-1]:
        if part not in curr or not isinstance(curr[part], dict):
            curr[part] = {}
        curr = curr[part]
    curr[parts[-1]] = value


def _unset_nested(doc: Dict[str, Any], path: str) -> None:
    parts = path.split(".")
    curr = doc
    for part in parts[:-1]:
        if not isinstance(curr, dict) or part not in curr:
            return
        curr = curr[part]
    if isinstance(curr, dict):
        curr.pop(parts[-1], None)


def _matches_filter(doc: Dict[str, Any], query: Optional[Dict[str, Any]]) -> bool:
    if not query:
        return True
    for key, expected in query.items():
        if key == "$or":
            if not any(_matches_filter(doc, sub) for sub in expected):
                return False
            continue
        if key == "$and":
            if not all(_matches_filter(doc, sub) for sub in expected):
                return False
            continue

        exists, actual = _get_nested(doc, key)
        if isinstance(expected, dict):
            for op, operand in expected.items():
                if op == "$exists":
                    if bool(operand) != exists:
                        return False
                elif op == "$ne":
                    if actual == operand:
                        return False
                elif op == "$in":
                    if isinstance(actual, list):
                        if not any(item in operand for item in actual):
                            return False
                    elif actual not in operand:
                        return False
                elif op == "$nin":
                    if actual in operand:
                        return False
                elif op == "$gt":
                    if actual is None or not (actual > operand):
                        return False
                elif op == "$gte":
                    if actual is None or not (actual >= operand):
                        return False
                elif op == "$lt":
                    if actual is None or not (actual < operand):
                        return False
                elif op == "$lte":
                    if actual is None or not (actual <= operand):
                        return False
                elif op == "$regex":
                    flags = re.IGNORECASE if "i" in expected.get("$options", "") else 0
                    if not isinstance(actual, str) or re.search(operand, actual, flags) is None:
                        return False
                elif op == "$options":
                    continue
        else:
            if isinstance(actual, list) and not isinstance(expected, list):
                if expected not in actual:
                    return False
            elif actual != expected:
                return False
    return True


def _apply_update(doc: Dict[str, Any], update: Dict[str, Any]) -> None:
    if "$set" in update:
        for k, v in update["$set"].items():
            _set_nested(doc, k, copy.deepcopy(v))
    if "$inc" in update:
        for k, delta in update["$inc"].items():
            exists, cur = _get_nested(doc, k)
            base = cur if exists and isinstance(cur, (int, float)) else 0
            _set_nested(doc, k, base + delta)
    if "$push" in update:
        for k, val in update["$push"].items():
            exists, cur = _get_nested(doc, k)
            arr = list(cur) if exists and isinstance(cur, list) else []
            arr.append(copy.deepcopy(val))
            _set_nested(doc, k, arr)
    if "$unset" in update:
        for k in update["$unset"]:
            _unset_nested(doc, k)


class _InsertOneResult:
    def __init__(self, inserted_id: Any):
        self.inserted_id = inserted_id


class _UpdateResult:
    def __init__(self, matched_count: int, modified_count: int):
        self.matched_count = matched_count
        self.modified_count = modified_count


class _DeleteResult:
    def __init__(self, deleted_count: int):
        self.deleted_count = deleted_count


class _SQLiteCursor:
    def __init__(self, docs: List[Dict[str, Any]]):
        self._docs = list(docs)
        self._sort_specs: List[Tuple[str, int]] = []
        self._skip_count: int = 0
        self._limit_count: Optional[int] = None

    def sort(self, key_or_list: Any, direction: int = 1) -> "_SQLiteCursor":
        if isinstance(key_or_list, str):
            self._sort_specs = [(key_or_list, direction)]
        else:
            self._sort_specs = list(key_or_list)
        return self

    def skip(self, count: int) -> "_SQLiteCursor":
        self._skip_count = max(0, count)
        return self

    def limit(self, count: int) -> "_SQLiteCursor":
        self._limit_count = count if count > 0 else None
        return self

    def _materialize(self) -> List[Dict[str, Any]]:
        result = list(self._docs)
        for field, order in reversed(self._sort_specs):
            reverse = order < 0
            result.sort(
                key=lambda d: (
                    _get_nested(d, field)[1] is None,
                    str(_get_nested(d, field)[1])
                    if isinstance(_get_nested(d, field)[1], ObjectId)
                    else _get_nested(d, field)[1]
                    if _get_nested(d, field)[1] is not None
                    else "",
                ),
                reverse=reverse,
            )
        if self._skip_count:
            result = result[self._skip_count :]
        if self._limit_count is not None:
            result = result[: self._limit_count]
        return result

    def __iter__(self):
        return iter(self._materialize())

    def __len__(self) -> int:
        return len(self._materialize())


class SQLiteCollection:
    """PyMongo-compatible collection backed by a shared SQLite table."""

    def __init__(self, db: "SQLiteDocumentDatabase", name: str):
        self._db = db
        self._name = name

    def _load_all(self) -> List[Dict[str, Any]]:
        with self._db._lock:
            rows = self._db._conn.execute(
                "SELECT payload FROM documents WHERE collection = ?",
                (self._name,),
            ).fetchall()
        return [_decode_value(json.loads(r[0])) for r in rows]

    def _save_doc(self, doc: Dict[str, Any]) -> None:
        doc_id = str(doc["_id"])
        encoded = json.dumps(_encode_value(doc), ensure_ascii=False)
        with self._db._lock:
            self._db._conn.execute(
                "INSERT OR REPLACE INTO documents (collection, doc_id, payload) VALUES (?, ?, ?)",
                (self._name, doc_id, encoded),
            )
            self._db._conn.commit()

    def _delete_ids(self, doc_ids: Iterable[str]) -> int:
        ids = list(doc_ids)
        if not ids:
            return 0
        with self._db._lock:
            placeholders = ",".join("?" for _ in ids)
            cur = self._db._conn.execute(
                f"DELETE FROM documents WHERE collection = ? AND doc_id IN ({placeholders})",
                [self._name, *ids],
            )
            self._db._conn.commit()
            return cur.rowcount

    def create_index(self, *args: Any, **kwargs: Any) -> str:
        return f"{self._name}_idx"

    def insert_one(self, document: Dict[str, Any]) -> _InsertOneResult:
        doc = copy.deepcopy(document)
        if "_id" not in doc or doc["_id"] is None:
            doc["_id"] = ObjectId()
        self._save_doc(doc)
        return _InsertOneResult(doc["_id"])

    def find_one(
        self,
        query: Optional[Dict[str, Any]] = None,
        projection: Optional[Dict[str, int]] = None,
        sort: Optional[List[Tuple[str, int]]] = None,
    ) -> Optional[Dict[str, Any]]:
        docs = [d for d in self._load_all() if _matches_filter(d, query)]
        if sort:
            cursor = _SQLiteCursor(docs).sort(sort)
            docs = list(cursor)
        if not docs:
            return None
        doc = docs[0]
        if projection:
            include_fields = {k for k, v in projection.items() if v}
            exclude_fields = {k for k, v in projection.items() if not v}
            if include_fields:
                result = {k: doc[k] for k in include_fields if k in doc}
                if "_id" not in exclude_fields and "_id" in doc:
                    result["_id"] = doc["_id"]
                return result
            return {k: v for k, v in doc.items() if k not in exclude_fields}
        return doc

    def find(
        self,
        query: Optional[Dict[str, Any]] = None,
        projection: Optional[Dict[str, int]] = None,
    ) -> _SQLiteCursor:
        docs = [d for d in self._load_all() if _matches_filter(d, query)]
        if projection:
            include_fields = {k for k, v in projection.items() if v}
            exclude_fields = {k for k, v in projection.items() if not v}
            projected = []
            for d in docs:
                if include_fields:
                    row = {k: d[k] for k in include_fields if k in d}
                    if "_id" not in exclude_fields and "_id" in d:
                        row["_id"] = d["_id"]
                    projected.append(row)
                else:
                    projected.append({k: v for k, v in d.items() if k not in exclude_fields})
            docs = projected
        return _SQLiteCursor(docs)

    def count_documents(self, query: Optional[Dict[str, Any]] = None) -> int:
        return sum(1 for d in self._load_all() if _matches_filter(d, query))

    def update_one(
        self,
        query: Dict[str, Any],
        update: Dict[str, Any],
        upsert: bool = False,
    ) -> _UpdateResult:
        docs = self._load_all()
        for doc in docs:
            if _matches_filter(doc, query):
                _apply_update(doc, update)
                self._save_doc(doc)
                return _UpdateResult(1, 1)
        if upsert:
            new_doc: Dict[str, Any] = {
                k: v for k, v in query.items() if not k.startswith("$") and not isinstance(v, dict)
            }
            new_doc.setdefault("_id", ObjectId())
            _apply_update(new_doc, update)
            self._save_doc(new_doc)
            return _UpdateResult(0, 1)
        return _UpdateResult(0, 0)

    def update_many(self, query: Dict[str, Any], update: Dict[str, Any]) -> _UpdateResult:
        matched = 0
        for doc in self._load_all():
            if _matches_filter(doc, query):
                _apply_update(doc, update)
                self._save_doc(doc)
                matched += 1
        return _UpdateResult(matched, matched)

    def delete_one(self, query: Dict[str, Any]) -> _DeleteResult:
        for doc in self._load_all():
            if _matches_filter(doc, query):
                deleted = self._delete_ids([str(doc["_id"])])
                return _DeleteResult(deleted)
        return _DeleteResult(0)

    def delete_many(self, query: Dict[str, Any]) -> _DeleteResult:
        ids = [str(doc["_id"]) for doc in self._load_all() if _matches_filter(doc, query)]
        return _DeleteResult(self._delete_ids(ids))

    def distinct(self, key: str, query: Optional[Dict[str, Any]] = None) -> List[Any]:
        seen: List[Any] = []
        for doc in self._load_all():
            if query and not _matches_filter(doc, query):
                continue
            found, val = _get_nested(doc, key)
            if not found:
                continue
            values = val if isinstance(val, list) else [val]
            for item in values:
                if item not in seen:
                    seen.append(item)
        return seen

    def aggregate(self, pipeline: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
        docs = self._load_all()
        for stage in pipeline:
            if "$match" in stage:
                docs = [d for d in docs if _matches_filter(d, stage["$match"])]
            elif "$group" in stage:
                spec = stage["$group"]
                group_key_expr = spec.get("_id")
                groups: Dict[Any, Tuple[Any, List[Dict[str, Any]]]] = {}
                for doc in docs:
                    if group_key_expr is None:
                        raw_key: Any = None
                        hash_key: Any = None
                    elif isinstance(group_key_expr, str) and group_key_expr.startswith("$"):
                        _, raw_key = _get_nested(doc, group_key_expr[1:])
                        hash_key = json.dumps(raw_key, sort_keys=True, default=str) if isinstance(raw_key, (dict, list)) else raw_key
                    elif isinstance(group_key_expr, dict):
                        resolved = {}
                        for k, v in group_key_expr.items():
                            if isinstance(v, str) and v.startswith("$"):
                                _, resolved[k] = _get_nested(doc, v[1:])
                            else:
                                resolved[k] = v
                        raw_key = resolved
                        hash_key = json.dumps(resolved, sort_keys=True, default=str)
                    else:
                        raw_key = group_key_expr
                        hash_key = group_key_expr
                    if hash_key not in groups:
                        groups[hash_key] = (raw_key, [])
                    groups[hash_key][1].append(doc)

                results: List[Dict[str, Any]] = []
                for _, (gkey, items) in groups.items():
                    row: Dict[str, Any] = {"_id": gkey}
                    for field, agg in spec.items():
                        if field == "_id":
                            continue
                        if isinstance(agg, dict):
                            if "$sum" in agg:
                                expr = agg["$sum"]
                                if isinstance(expr, (int, float)):
                                    row[field] = expr * len(items)
                                elif isinstance(expr, str) and expr.startswith("$"):
                                    fname = expr[1:]
                                    row[field] = sum(
                                        (_get_nested(it, fname)[1] or 0) for it in items
                                    )
                            elif "$avg" in agg:
                                expr = agg["$avg"]
                                if isinstance(expr, str) and expr.startswith("$"):
                                    fname = expr[1:]
                                    vals = [
                                        _get_nested(it, fname)[1]
                                        for it in items
                                        if _get_nested(it, fname)[1] is not None
                                    ]
                                    row[field] = (sum(vals) / len(vals)) if vals else 0
                    results.append(row)
                docs = results
            elif "$sort" in stage:
                pairs = list(stage["$sort"].items())
                docs = list(_SQLiteCursor(docs).sort(pairs))
            elif "$limit" in stage:
                docs = docs[: stage["$limit"]]
        return docs


class SQLiteDocumentDatabase:
    """Thread-safe SQLite database exposing MongoDB-style collection access."""

    def __init__(self, db_path: str):
        path = Path(db_path)
        path.parent.mkdir(parents=True, exist_ok=True)
        self._path = str(path)
        self._lock = threading.RLock()
        self._conn = sqlite3.connect(self._path, check_same_thread=False)
        self._conn.execute("PRAGMA journal_mode=WAL;")
        self._conn.execute("PRAGMA synchronous=NORMAL;")
        self._conn.execute(
            """
            CREATE TABLE IF NOT EXISTS documents (
                collection TEXT NOT NULL,
                doc_id TEXT NOT NULL,
                payload TEXT NOT NULL,
                PRIMARY KEY (collection, doc_id)
            )
            """
        )
        self._conn.execute(
            "CREATE INDEX IF NOT EXISTS idx_documents_collection ON documents(collection)"
        )
        self._conn.commit()
        self._collections: Dict[str, SQLiteCollection] = {}

    def __getitem__(self, name: str) -> SQLiteCollection:
        if name not in self._collections:
            self._collections[name] = SQLiteCollection(self, name)
        return self._collections[name]

    def __getattr__(self, name: str) -> Any:
        if name.startswith("_"):
            raise AttributeError(name)
        return self[name]

    def command(self, cmd: str, *args: Any, **kwargs: Any) -> Dict[str, Any]:
        if cmd == "ping":
            with self._lock:
                self._conn.execute("SELECT 1").fetchone()
            return {"ok": 1}
        return {"ok": 1}

    def close(self) -> None:
        with self._lock:
            self._conn.close()
