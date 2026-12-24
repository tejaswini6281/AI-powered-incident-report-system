from flask import Blueprint, jsonify
from flask_jwt_extended import jwt_required, get_jwt_identity
from sqlalchemy import text

from app import db

admin_accountability_bp = Blueprint(
    "admin_accountability",
    __name__
)


@admin_accountability_bp.route("/accountability", methods=["GET"])
@jwt_required()
def get_accountability_records():

    admin_id = get_jwt_identity()

    admin = db.session.execute(
        text("""
            SELECT role
            FROM users
            WHERE id = :admin_id
            LIMIT 1
        """),
        {"admin_id": admin_id}
    ).mappings().first()

    if not admin or admin["role"] != "admin":
        return jsonify({"message": "Admin access required."}), 403

    records = db.session.execute(
        text("""
            SELECT
                i.id AS incident_id,
                i.title,
                i.category,
                i.priority,
                i.status,
                i.created_at,
                citizen.name AS citizen_name,

                resolution.resolution_photo,
                resolution.remarks AS resolution_remarks,
                resolution.created_at AS resolution_date,
                officer.name AS officer_name,

                feedback.rating,
                feedback.feedback AS citizen_feedback,
                feedback.is_resolved,
                feedback.reopen_reason,
                feedback.evidence_photo,
                feedback.created_at AS feedback_date

            FROM incidents i

            LEFT JOIN users citizen
                ON citizen.id = i.user_id

            LEFT JOIN incident_resolutions resolution
                ON resolution.id = (
                    SELECT MAX(r.id)
                    FROM incident_resolutions r
                    WHERE r.incident_id = i.id
                )

            LEFT JOIN users officer
                ON officer.id = resolution.officer_id

            LEFT JOIN incident_feedback feedback
                ON feedback.id = (
                    SELECT MAX(f.id)
                    FROM incident_feedback f
                    WHERE f.incident_id = i.id
                )

            WHERE i.status IN (
                'resolved_pending_confirmation',
                'resolved',
                'closed',
                'reopened'
            )

            ORDER BY i.id DESC
        """)
    ).mappings().all()

    result = []

    for record in records:
        item = dict(record)

        for key, value in item.items():
            if hasattr(value, "isoformat"):
                item[key] = value.isoformat()

        result.append(item)

    return jsonify({"records": result}), 200