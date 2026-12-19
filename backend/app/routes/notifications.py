
from flask import Blueprint, jsonify
from flask_jwt_extended import jwt_required, get_jwt_identity
from sqlalchemy import text

notification_bp = Blueprint("notifications", __name__)


# Get notifications for the logged-in user
@notification_bp.route("/", methods=["GET"])
@jwt_required()
def get_notifications():
    from app import db

    user_id = get_jwt_identity()

    try:
        result = db.session.execute(
            text("""
                SELECT id, message, is_read, created_at
                FROM notifications
                WHERE user_id = :user_id
                ORDER BY created_at DESC
            """),
            {"user_id": user_id}
        ).mappings().all()

        unread_count = sum(
            1 for n in result if not n["is_read"]
        )

        notifications = [
            {
                "id": n["id"],
                "message": n["message"],
                "is_read": bool(n["is_read"]),
                "created_at": (
                    n["created_at"].isoformat()
                    if n["created_at"] else None
                )
            }
            for n in result
        ]

        return jsonify({
            "notifications": notifications,
            "unread_count": unread_count
        }), 200

    except Exception:
        db.session.rollback()
        return jsonify({
            "message": "Failed to fetch notifications"
        }), 500


# Mark one notification as read
@notification_bp.route(
    "/<int:notification_id>/read",
    methods=["PATCH"]
)
@jwt_required()
def mark_notification_read(notification_id):
    from app import db

    user_id = get_jwt_identity()

    try:
        result = db.session.execute(
            text("""
                UPDATE notifications
                SET is_read = TRUE
                WHERE id = :notification_id
                AND user_id = :user_id
            """),
            {
                "notification_id": notification_id,
                "user_id": user_id
            }
        )

        if result.rowcount == 0:
            db.session.rollback()
            return jsonify({
                "message": "Notification not found"
            }), 404

        db.session.commit()

        return jsonify({
            "message": "Notification marked as read"
        }), 200

    except Exception:
        db.session.rollback()
        return jsonify({
            "message": "Failed to update notification"
        }), 500


# Mark all notifications as read
@notification_bp.route("/read-all", methods=["PATCH"])
@jwt_required()
def mark_all_notifications_read():
    from app import db

    user_id = get_jwt_identity()

    try:
        db.session.execute(
            text("""
                UPDATE notifications
                SET is_read = TRUE
                WHERE user_id = :user_id
                AND is_read = FALSE
            """),
            {"user_id": user_id}
        )

        db.session.commit()

        return jsonify({
            "message": "All notifications marked as read"
        }), 200

    except Exception:
        db.session.rollback()
        return jsonify({
            "message": "Failed to update notifications"
        }), 500
