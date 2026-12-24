
from flask import Blueprint, request, jsonify
from flask_jwt_extended import jwt_required, get_jwt, get_jwt_identity
from sqlalchemy import text

from app import db

assignment_bp = Blueprint("assignments", __name__)


# ADMIN: VIEW ALL INCIDENTS
@assignment_bp.route("/incidents", methods=["GET"])
@jwt_required()
def get_all_incidents():

    if get_jwt().get("role") != "admin":
        return jsonify({"message": "Admin access required"}), 403

    incidents = db.session.execute(
        text("""
            SELECT
                i.id,
                i.title,
                i.description,
                i.category,
                i.priority,
                i.status,
                i.latitude,
                i.longitude,
                i.created_at,
                i.ward_id,
                ar.name AS ward_name,
                u.name AS citizen_name,
                u.email AS citizen_email,
                d.name AS department_name
            FROM incidents i
            JOIN users u ON i.user_id = u.id
            LEFT JOIN areas ar ON i.ward_id = ar.id
            LEFT JOIN assignments a ON i.id = a.incident_id
            LEFT JOIN departments d ON a.department_id = d.id
            ORDER BY i.created_at DESC
        """)
    ).mappings().all()

    return jsonify({
        "incidents": [dict(item) for item in incidents]
    }), 200


# ADMIN: ASSIGN INCIDENT TO A DEPARTMENT
@assignment_bp.route("/", methods=["POST"])
@jwt_required()
def assign_incident():

    if get_jwt().get("role") != "admin":
        return jsonify({"message": "Admin access required"}), 403

    admin_id = get_jwt_identity()
    data = request.get_json() or {}

    incident_id = data.get("incident_id")
    department_id = data.get("department_id")

    if not incident_id or not department_id:
        return jsonify({
            "message": "Incident ID and department ID are required"
        }), 400

    incident = db.session.execute(
        text("""
            SELECT id, title, ward_id, category, status
            FROM incidents
            WHERE id = :id
        """),
        {"id": incident_id}
    ).mappings().first()

    if not incident:
        return jsonify({"message": "Incident not found"}), 404

    if not incident["ward_id"]:
        return jsonify({
            "message": "Incident has no detected ward. Cannot assign automatically."
        }), 400

    department = db.session.execute(
        text("SELECT id, name FROM departments WHERE id = :id"),
        {"id": department_id}
    ).mappings().first()

    if not department:
        return jsonify({"message": "Department not found"}), 404

    valid_mapping = db.session.execute(
        text("""
            SELECT id
            FROM department_jurisdictions
            WHERE area_id = :ward_id
              AND department_id = :department_id
              AND LOWER(TRIM(incident_category)) =
                  LOWER(TRIM(:category))
              AND is_active = TRUE
            LIMIT 1
        """),
        {
            "ward_id": incident["ward_id"],
            "department_id": department_id,
            "category": incident["category"]
        }
    ).first()

    if not valid_mapping:
        return jsonify({
            "message": "This department is not authorized for this incident category in the reported ward."
        }), 403

    existing = db.session.execute(
        text("""
            SELECT id
            FROM assignments
            WHERE incident_id = :incident_id
        """),
        {"incident_id": incident_id}
    ).first()

    if existing:
        return jsonify({
            "message": "Incident is already assigned"
        }), 409

    try:

        # CREATE ASSIGNMENT
        db.session.execute(
            text("""
                INSERT INTO assignments (incident_id, department_id)
                VALUES (:incident_id, :department_id)
            """),
            {
                "incident_id": incident_id,
                "department_id": department_id
            }
        )

        # UPDATE INCIDENT STATUS
        db.session.execute(
            text("""
                UPDATE incidents
                SET status = 'assigned'
                WHERE id = :incident_id
            """),
            {"incident_id": incident_id}
        )

        # RECORD STATUS TIMESTAMP FOR ESCALATION TIMER
        db.session.execute(
            text("""
                INSERT INTO status_updates
                (
                    incident_id,
                    updated_by,
                    status,
                    remarks,
                    created_at
                )
                VALUES
                (
                    :incident_id,
                    :admin_id,
                    'assigned',
                    'Incident assigned to department by admin.',
                    NOW()
                )
            """),
            {
                "incident_id": incident_id,
                "admin_id": admin_id
            }
        )

        # NOTIFY MATCHING OFFICERS
        notification_message = (
            f"New incident assigned: {incident['title']} "
            f"(Incident ID: {incident_id}). "
            f"Category: {incident['category']}. "
            f"Your department: {department['name']}."
        )

        notification_result = db.session.execute(
            text("""
                INSERT INTO notifications
                    (user_id, message, is_read, created_at)
                SELECT
                    u.id,
                    :message,
                    FALSE,
                    NOW()
                FROM users u
                WHERE u.role = 'officer'
                  AND u.department_id = :department_id
                  AND u.ward_id = :ward_id
            """),
            {
                "message": notification_message,
                "department_id": department_id,
                "ward_id": incident["ward_id"]
            }
        )

        notified_officers = max(notification_result.rowcount, 0)

        db.session.commit()

        return jsonify({
            "message": "Incident assigned successfully",
            "incident_id": incident_id,
            "department_id": department_id,
            "department_name": department["name"],
            "ward_id": incident["ward_id"],
            "status": "assigned",
            "notifications_sent": notified_officers
        }), 200

    except Exception:

        db.session.rollback()

        current_app.logger.exception(
            "Admin incident assignment failed"
        )

        return jsonify({
            "message": "Unable to assign incident. Please try again."
        }), 500
