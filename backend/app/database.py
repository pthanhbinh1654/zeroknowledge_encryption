# app/database.py
# Lazy database proxy supporting embedded SQLite (default) and MongoDB (optional)

import logging
from typing import Any, Optional

from pymongo import MongoClient

from app.core.config import settings
from app.storage.sqlite_db import SQLiteDocumentDatabase

logger = logging.getLogger(__name__)

_client: Optional[MongoClient] = None
_database: Optional[Any] = None
_testing_database: Optional[Any] = None


def get_client() -> MongoClient:
    """Lấy MongoDB client với connection pooling (lazy connect)."""
    global _client
    if _client is None:
        _client = MongoClient(
            settings.DATABASE_URL,
            maxPoolSize=20,
            minPoolSize=1,
            maxIdleTimeMS=30000,
            serverSelectionTimeoutMS=5000,
            connect=False,
        )
    return _client


def _resolve_raw_database() -> Any:
    """Trả về database thực (SQLite mặc định, MongoDB khi cấu hình, hoặc mock khi test)."""
    global _database
    if _testing_database is not None:
        return _testing_database
    if _database is None:
        backend = settings.DATABASE_BACKEND.lower()
        if backend == "sqlite":
            _database = SQLiteDocumentDatabase(settings.SQLITE_DB_PATH)
            logger.info(f"Sử dụng SQLite database: {settings.SQLITE_DB_PATH}")
        else:
            client = get_client()
            _database = client[settings.DATABASE_NAME]
            logger.info(f"Sử dụng MongoDB database: {settings.DATABASE_NAME}")
    return _database


class _CollectionProxy:
    """Proxy động tới collection, cho phép lazy connect và mock khi test."""

    def __init__(self, collection_name: str):
        self._collection_name = collection_name

    def _target(self) -> Any:
        return _resolve_raw_database()[self._collection_name]

    def __getattr__(self, name: str) -> Any:
        return getattr(self._target(), name)


class _DatabaseProxy:
    """Proxy động tới database đang hoạt động."""

    def command(self, *args: Any, **kwargs: Any) -> Any:
        return _resolve_raw_database().command(*args, **kwargs)

    def __getitem__(self, collection_name: str) -> _CollectionProxy:
        return _CollectionProxy(collection_name)

    def get_collection(self, collection_name: str) -> _CollectionProxy:
        return self[collection_name]

    def __getattr__(self, name: str) -> Any:
        if name.startswith("_"):
            raise AttributeError(name)
        raw_db = _testing_database
        if raw_db is not None and hasattr(raw_db, name):
            attr = getattr(raw_db, name)
            if callable(attr):
                return attr
        return _CollectionProxy(name)


_db_proxy = _DatabaseProxy()
db = _db_proxy


def get_database() -> Any:
    """Lấy đối tượng database proxy (không chặn import khi chưa bật dịch vụ ngoài)."""
    return _db_proxy


def ping_database() -> bool:
    """Kiểm tra kết nối thực tế tới SQLite hoặc MongoDB."""
    if _testing_database is not None:
        _testing_database.command("ping")
        return True
    if settings.DATABASE_BACKEND.lower() == "sqlite":
        _resolve_raw_database().command("ping")
        return True
    client = get_client()
    client.admin.command("ping")
    return True


def set_database_for_testing(mock_db: Optional[Any]) -> None:
    """Thiết lập hoặc gỡ database giả lập phục vụ unit/integration test."""
    global _testing_database
    _testing_database = mock_db


def close_connection() -> None:
    """Đóng kết nối SQLite hoặc MongoDB."""
    global _client, _database
    if isinstance(_database, SQLiteDocumentDatabase):
        _database.close()
        _database = None
        logger.info("Đã đóng kết nối SQLite")
    if _client is not None:
        _client.close()
        _client = None
        _database = None
        logger.info("Đã đóng kết nối MongoDB")


class Database:
    """Lớp bọc database để truy cập collection dễ dàng."""

    @classmethod
    def get_db(cls) -> Any:
        return get_database()

    @classmethod
    def get_collection(cls, collection_name: str) -> Any:
        return get_database()[collection_name]
