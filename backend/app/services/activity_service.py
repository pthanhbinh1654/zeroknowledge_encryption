"""
Activity Service - Quản lý hoạt động người dùng
==============================================
Service để lưu trữ và truy vấn hoạt động của người dùng (tương thích pymongo).
"""

import logging
from datetime import datetime, timedelta, timezone
from typing import Optional

from pymongo import DESCENDING

from app.database import get_database
from app.models.activity import (
    ACTIVITY_COLLECTION,
    ActivityCreateRequest,
    ActivityListResponse,
    ActivityStatsResponse,
    ActivityStatus,
    ActivityType,
    UserActivity,
)

logger = logging.getLogger(__name__)


def _utc_now() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


class ActivityService:
    """Service quản lý hoạt động người dùng."""

    def __init__(self):
        self.db = get_database()
        self._indexes_ensured = False

    def _get_collection(self):
        """Lấy collection và đảm bảo các index cơ bản."""
        collection = self.db[ACTIVITY_COLLECTION]
        if not self._indexes_ensured:
            try:
                collection.create_index([("user_id", 1), ("timestamp", -1)])
                collection.create_index([("activity_type", 1)])
                collection.create_index([("status", 1)])
                self._indexes_ensured = True
            except Exception as e:
                logger.debug(f"Index initialization skipped for {ACTIVITY_COLLECTION}: {e}")
        return collection

    async def log_activity(
        self,
        user_id: str,
        request: ActivityCreateRequest,
        ip_address: Optional[str] = None,
        user_agent: Optional[str] = None,
    ) -> UserActivity:
        """Ghi log hoạt động mới."""
        try:
            collection = self._get_collection()
            activity = UserActivity(
                user_id=user_id,
                activity_type=request.activity_type,
                status=request.status,
                description=request.description,
                details=request.details,
                file_name=request.file_name,
                file_size=request.file_size,
                algorithm=request.algorithm,
                encryption_mode=request.encryption_mode,
                ip_address=ip_address,
                user_agent=user_agent,
                error_message=request.error_message,
                error_code=request.error_code,
                timestamp=_utc_now(),
            )

            collection.insert_one(activity.model_dump())
            logger.info(f"Logged activity {request.activity_type} for user {user_id}")
            return activity
        except Exception as e:
            logger.error(f"Error logging activity: {e}")
            raise

    async def get_user_activities(
        self,
        user_id: str,
        page: int = 1,
        limit: int = 20,
        activity_type: Optional[ActivityType] = None,
        status: Optional[ActivityStatus] = None,
        start_date: Optional[datetime] = None,
        end_date: Optional[datetime] = None,
    ) -> ActivityListResponse:
        """Lấy danh sách hoạt động của user."""
        try:
            collection = self._get_collection()
            page = max(1, page)
            limit = max(1, min(limit, 200))

            filter_query: dict = {"user_id": user_id}
            if activity_type:
                filter_query["activity_type"] = (
                    activity_type.value
                    if hasattr(activity_type, "value")
                    else activity_type
                )
            if status:
                filter_query["status"] = (
                    status.value if hasattr(status, "value") else status
                )

            if start_date or end_date:
                date_filter: dict = {}
                if start_date:
                    date_filter["$gte"] = start_date.replace(tzinfo=None)
                if end_date:
                    date_filter["$lte"] = end_date.replace(tzinfo=None)
                filter_query["timestamp"] = date_filter

            total = collection.count_documents(filter_query)
            skip = (page - 1) * limit
            cursor = (
                collection.find(filter_query)
                .sort("timestamp", DESCENDING)
                .skip(skip)
                .limit(limit)
            )

            activities = []
            for doc in cursor:
                doc_copy = dict(doc)
                doc_copy.pop("_id", None)
                activities.append(UserActivity(**doc_copy))

            total_pages = (total + limit - 1) // limit if limit > 0 else 0
            return ActivityListResponse(
                activities=activities,
                total=total,
                page=page,
                limit=limit,
                total_pages=total_pages,
            )
        except Exception as e:
            logger.error(f"Error getting user activities: {e}")
            raise

    async def get_activity_stats(self, user_id: str) -> ActivityStatsResponse:
        """Lấy thống kê hoạt động của user."""
        try:
            collection = self._get_collection()
            now = _utc_now()
            today_start = now.replace(hour=0, minute=0, second=0, microsecond=0)
            week_start = today_start - timedelta(days=now.weekday())
            month_start = today_start.replace(day=1)

            docs = list(
                collection.find({"user_id": user_id}).sort("timestamp", DESCENDING)
            )
            total_activities = len(docs)
            activities_today = 0
            activities_this_week = 0
            activities_this_month = 0
            by_type: dict[str, int] = {}
            by_status: dict[str, int] = {}
            by_algorithm: dict[str, int] = {}

            for doc in docs:
                ts = doc.get("timestamp")
                if isinstance(ts, datetime):
                    ts_naive = ts.replace(tzinfo=None)
                    if ts_naive >= today_start:
                        activities_today += 1
                    if ts_naive >= week_start:
                        activities_this_week += 1
                    if ts_naive >= month_start:
                        activities_this_month += 1

                act_type = doc.get("activity_type")
                if hasattr(act_type, "value"):
                    act_type = act_type.value
                if act_type:
                    by_type[str(act_type)] = by_type.get(str(act_type), 0) + 1

                st = doc.get("status")
                if hasattr(st, "value"):
                    st = st.value
                if st:
                    by_status[str(st)] = by_status.get(str(st), 0) + 1

                algo = doc.get("algorithm")
                if algo:
                    by_algorithm[str(algo)] = by_algorithm.get(str(algo), 0) + 1

            recent_activities = []
            for doc in docs[:10]:
                doc_copy = dict(doc)
                doc_copy.pop("_id", None)
                recent_activities.append(UserActivity(**doc_copy))

            return ActivityStatsResponse(
                total_activities=total_activities,
                activities_today=activities_today,
                activities_this_week=activities_this_week,
                activities_this_month=activities_this_month,
                by_type=by_type,
                by_status=by_status,
                by_algorithm=by_algorithm,
                recent_activities=recent_activities,
            )
        except Exception as e:
            logger.error(f"Error getting activity stats: {e}")
            raise

    async def delete_user_activities(self, user_id: str) -> int:
        """Xóa tất cả hoạt động của user."""
        try:
            collection = self._get_collection()
            result = collection.delete_many({"user_id": user_id})
            logger.info(f"Deleted {result.deleted_count} activities for user {user_id}")
            return result.deleted_count
        except Exception as e:
            logger.error(f"Error deleting user activities: {e}")
            raise


activity_service = ActivityService()
