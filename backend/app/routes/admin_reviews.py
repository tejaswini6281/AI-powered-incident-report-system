
from flask import Blueprint, request, jsonify
from flask_jwt_extended import jwt_required, get_jwt_identity
from sqlalchemy import text

from app import db


admin_reviews_bp = Blueprint("admin_reviews", __name__)


VALID_DECISIONS = {
    "verified",
    "follow_up_required",
    "further_investigation"
}


def verify_admin(admin_id):
    return db.session.execute(
        text("""
            SELECT id
            FROM users
            WHERE id = :admin_id
              AND role = 'admin'
            LIMIT 1
        """),
        {"admin_id": admin_id}
    ).first()


# SUBMIT ADMIN REVIEW
@admin_reviews_bp.route(
    "/<int:incident_id>/reviews",
    methods=["POST"]
)
@jwt_required()
def add_admin_review(incident_id):

    admin_id = get_jwt_identity()

    if not verify_admin(admin_id):
        return jsonify({
            "message": "Admin access required."
        }), 403

    data = request.get_json() or {}

    decision = (data.get("decision") or "").strip().lower()
    remarks = (data.get("remarks") or "").strip()

    if decision not in VALID_DECISIONS:
        return jsonify({
            "message": "Invalid admin review decision."
        }), 400

    if not remarks:
        return jsonify({
            "message": "Review remarks are required."
        }), 400

    incident = db.session.execute(
        text("""
            SELECT
                id,
                title,
                status,
                user_id,
                ward_id
            FROM incidents
            WHERE id = :incident_id
            LIMIT 1
        """),
        {"incident_id": incident_id}
    ).mappings().first()

    if not incident:
        return jsonify({
            "message": "Incident not found."
        }), 404

    try:

        # SAVE ADMIN REVIEW
        result = db.session.execute(
            text("""
                INSERT INTO incident_admin_reviews
                (
                    incident_id,
                    admin_id,
                    decision,
                    remarks,
                    created_at
                )
                VALUES (
                    :incident_id,
                    :admin_id,
                    :decision,
                    :remarks,
                    NOW()
                )
            """),
            {
                "incident_id": incident_id,
                "admin_id": admin_id,
                "decision": decision,
                "remarks": remarks
            }
        )

        review_id = result.lastrowid

        decision_text = decision.replace("_", " ")

        message = (
            f"Admin reviewed Incident #{incident_id} - "
            f"{incident['title']}. "
            f"Decision: {decision_text}. "
            f"Remarks: {remarks}"
        )

        # NOTIFY THE CITIZEN
        if incident["user_id"]:

            db.session.execute(
                text("""
                    INSERT INTO notifications
                    (user_id, message, is_read, created_at)
                    VALUES (
                        :user_id,
                        :message,
                        FALSE,
                        NOW()
                    )
                """),
                {
                    "user_id": incident["user_id"],
                    "message": message
                }
            )

        # NOTIFY MATCHING DEPARTMENT AND WARD OFFICERS
        db.session.execute(
            text("""
                INSERT INTO notifications
                (user_id, message, is_read, created_at)

                SELECT DISTINCT
                    u.id,
                    :message,
                    FALSE,
                    NOW()

                FROM users u

                JOIN assignments a
                    ON a.department_id = u.department_id

                WHERE a.incident_id = :incident_id
                  AND u.role = 'officer'
                  AND u.ward_id = :ward_id
                  AND :ward_id IS NOT NULL
            """),
            {
                "message": message,
                "incident_id": incident_id,
                "ward_id": incident["ward_id"]
            }
        )

        db.session.commit()

        return jsonify({
            "message": "Admin review recorded successfully.",
            "review_id": review_id,
            "incident_id": incident_id,
            "decision": decision,
            "remarks": remarks
        }), 201

    except Exception:
        db.session.rollback()

        return jsonify({
            "message": "Unable to save admin review."
        }), 500


# GET ADMIN REVIEW HISTORY
@admin_reviews_bp.route(
    "/<int:incident_id>/reviews",
    methods=["GET"]
)
@jwt_required()
def get_admin_reviews(incident_id):

    admin_id = get_jwt_identity()

    if not verify_admin(admin_id):
        return jsonify({
            "message": "Admin access required."
        }), 403

    incident = db.session.execute(
        text("""
            SELECT id
            FROM incidents
            WHERE id = :incident_id
            LIMIT 1
        """),
        {"incident_id": incident_id}
    ).first()

    if not incident:
        return jsonify({
            "message": "Incident not found."
        }), 404

    reviews = db.session.execute(
        text("""
            SELECT
                r.id,
                r.incident_id,
                r.admin_id,
                u.name AS admin_name,
                r.decision,
                r.remarks,
                r.created_at

            FROM incident_admin_reviews r

            LEFT JOIN users u
                ON u.id = r.admin_id

            WHERE r.incident_id = :incident_id

            ORDER BY r.created_at DESC, r.id DESC
        """),
        {"incident_id": incident_id}
    ).mappings().all()

    records = []

    for review in reviews:
        item = dict(review)

        if item["created_at"]:
            item["created_at"] = item["created_at"].isoformat()

        records.append(item)

    return jsonify({
        "incident_id": incident_id,
        "reviews": records
    }), 200
