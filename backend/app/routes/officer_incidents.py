
import os
import uuid

from flask import (
    Blueprint,
    request,
    jsonify,
    current_app,
    send_from_directory
)

from flask_jwt_extended import (
    jwt_required,
    get_jwt,
    get_jwt_identity
)

from werkzeug.utils import secure_filename
from sqlalchemy import text

from app import db


officer_incident_bp = Blueprint(
    "officer_incidents",
    __name__
)


RESOLUTION_IMAGE_EXTENSIONS = {
    "jpg",
    "jpeg",
    "png",
    "webp"
}


# =====================================================
# HELPER: VERIFY OFFICER AND INCIDENT ASSIGNMENT
# =====================================================

def get_authorized_incident(officer_id, incident_id):

    return db.session.execute(
        text("""
            SELECT
                i.id,
                i.title,
                i.status,
                i.user_id AS citizen_id,
                i.ward_id,
                u.department_id,
                u.ward_id AS officer_ward_id

            FROM incidents i

            JOIN assignments a
                ON a.incident_id = i.id

            JOIN users u
                ON u.id = :officer_id

            WHERE i.id = :incident_id
              AND u.role = 'officer'
              AND a.department_id = u.department_id
              AND i.ward_id = u.ward_id
        """),
        {
            "officer_id": officer_id,
            "incident_id": incident_id
        }
    ).mappings().first()


# =====================================================
# GET OFFICER PROFILE AND ASSIGNED INCIDENTS
# =====================================================

@officer_incident_bp.route("/", methods=["GET"])
@jwt_required()
def get_assigned_incidents():

    claims = get_jwt()

    if claims.get("role") != "officer":
        return jsonify({
            "message": "Officer access required"
        }), 403

    officer_id = get_jwt_identity()

    officer = db.session.execute(
        text("""
            SELECT
                u.department_id,
                u.ward_id,
                d.name AS department_name,
                ar.name AS ward_name

            FROM users u

            LEFT JOIN departments d
                ON d.id = u.department_id

            LEFT JOIN areas ar
                ON ar.id = u.ward_id

            WHERE u.id = :id
              AND u.role = 'officer'
        """),
        {"id": officer_id}
    ).mappings().first()

    if (
        not officer
        or not officer["department_id"]
        or not officer["ward_id"]
    ):
        return jsonify({
            "message": "Officer department or ward is not assigned"
        }), 400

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
                i.image_path,
                i.created_at,
                u.name AS citizen_name,
                d.name AS department_name,
                ar.name AS ward_name

            FROM incidents i

            JOIN assignments a
                ON i.id = a.incident_id

            JOIN departments d
                ON a.department_id = d.id

            JOIN users u
                ON i.user_id = u.id

            JOIN areas ar
                ON i.ward_id = ar.id

            WHERE a.department_id = :department_id
              AND i.ward_id = :ward_id

            ORDER BY i.created_at DESC
        """),
        {
            "department_id": officer["department_id"],
            "ward_id": officer["ward_id"]
        }
    ).mappings().all()

    return jsonify({
        "officer": {
            "department_name": officer["department_name"],
            "ward_name": officer["ward_name"]
        },
        "incidents": [
            dict(item) for item in incidents
        ]
    }), 200


# =====================================================
# UPDATE INCIDENT STATUS
# ACCEPTED -> IN_PROGRESS
# =====================================================

@officer_incident_bp.route(
    "/<int:incident_id>/status",
    methods=["PATCH"]
)
@jwt_required()
def update_incident_status(incident_id):

    if get_jwt().get("role") != "officer":
        return jsonify({
            "message": "Officer access required"
        }), 403

    officer_id = get_jwt_identity()

    data = request.get_json() or {}
    new_status = data.get("status")

    if new_status not in ["accepted", "in_progress"]:
        return jsonify({
            "message": (
                "Use the resolution upload endpoint to resolve an incident. "
                "A resolution photo and remarks are mandatory."
            )
        }), 400

    assignment = get_authorized_incident(
        officer_id,
        incident_id
    )

    if not assignment:
        return jsonify({
            "message": "You are not authorized to update this incident"
        }), 403

    current_status = assignment["status"]

    valid_transitions = {
        "assigned": "accepted",
        "accepted": "in_progress"
    }

    if valid_transitions.get(current_status) != new_status:
        return jsonify({
            "message": (
                f"Invalid status transition. "
                f"Current status: {current_status}"
            )
        }), 400

    notification_messages = {
        "accepted": (
            f"Your report #{incident_id} "
            f"('{assignment['title']}') has been accepted "
            "by the assigned department."
        ),
        "in_progress": (
            f"Work has started on your report #{incident_id} "
            f"('{assignment['title']}')."
        )
    }

    try:

        db.session.execute(
            text("""
                UPDATE incidents
                SET status = :status
                WHERE id = :incident_id
            """),
            {
                "status": new_status,
                "incident_id": incident_id
            }
        )

        db.session.execute(
            text("""
                INSERT INTO status_updates
                    (incident_id, updated_by, status, remarks, created_at)
                VALUES
                    (:incident_id, :officer_id, :status, :remarks, NOW())
            """),
            {
                "incident_id": incident_id,
                "officer_id": officer_id,
                "status": new_status,
                "remarks": notification_messages[new_status]
            }
        )

        db.session.execute(
            text("""
                INSERT INTO notifications
                    (user_id, message, is_read, created_at)
                VALUES
                    (:user_id, :message, FALSE, NOW())
            """),
            {
                "user_id": assignment["citizen_id"],
                "message": notification_messages[new_status]
            }
        )

        db.session.commit()

        return jsonify({
            "message": "Incident status updated successfully",
            "incident_id": incident_id,
            "status": new_status,
            "notification_sent": True
        }), 200

    except Exception:

        db.session.rollback()

        current_app.logger.exception(
            "Officer incident status update failed"
        )

        return jsonify({
            "message": "Unable to update incident status. Please try again."
        }), 500


# =====================================================
# OFFICER: UPLOAD RESOLUTION PHOTO AND MARK RESOLVED
# =====================================================

@officer_incident_bp.route(
    "/<int:incident_id>/resolve",
    methods=["POST"]
)
@jwt_required()
def resolve_incident(incident_id):

    if get_jwt().get("role") != "officer":
        return jsonify({
            "message": "Officer access required"
        }), 403

    officer_id = get_jwt_identity()

    assignment = get_authorized_incident(
        officer_id,
        incident_id
    )

    if not assignment:
        return jsonify({
            "message": "You are not authorized to resolve this incident"
        }), 403

    if assignment["status"] != "in_progress":
        return jsonify({
            "message": (
                "Only incidents currently in progress "
                "can be marked as resolved."
            )
        }), 400

    remarks = (request.form.get("remarks") or "").strip()

    if not remarks:
        return jsonify({
            "message": "Resolution remarks are required"
        }), 400

    uploaded_file = request.files.get("resolution_photo")

    if not uploaded_file or not uploaded_file.filename:
        return jsonify({
            "message": "A resolution photo is mandatory"
        }), 400

    extension = uploaded_file.filename.rsplit(".", 1)[-1].lower()

    if (
        "." not in uploaded_file.filename
        or extension not in RESOLUTION_IMAGE_EXTENSIONS
    ):
        return jsonify({
            "message": "Upload a JPG, JPEG, PNG or WEBP resolution photo"
        }), 400

    upload_folder = current_app.config["UPLOAD_FOLDER"]
    os.makedirs(upload_folder, exist_ok=True)

    original_name = secure_filename(uploaded_file.filename)

    if not original_name:
        return jsonify({
            "message": "Invalid photo filename"
        }), 400

    unique_name = (
        f"resolution_{uuid.uuid4().hex}_{original_name}"
    )

    file_path = os.path.join(
        upload_folder,
        unique_name
    )

    try:

        uploaded_file.save(file_path)

        db.session.execute(
            text("""
                INSERT INTO incident_resolutions
                (
                    incident_id,
                    officer_id,
                    resolution_photo,
                    remarks,
                    created_at
                )
                VALUES
                (
                    :incident_id,
                    :officer_id,
                    :photo,
                    :remarks,
                    NOW()
                )
            """),
            {
                "incident_id": incident_id,
                "officer_id": officer_id,
                "photo": unique_name,
                "remarks": remarks
            }
        )

        db.session.execute(
            text("""
                UPDATE incidents
                SET status = 'resolved_pending_confirmation'
                WHERE id = :incident_id
            """),
            {"incident_id": incident_id}
        )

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
                    :officer_id,
                    'resolved_pending_confirmation',
                    :remarks,
                    NOW()
                )
            """),
            {
                "incident_id": incident_id,
                "officer_id": officer_id,
                "remarks": remarks
            }
        )

        citizen_message = (
            f"Incident #{incident_id} has been marked as resolved. "
            "The officer has uploaded resolution evidence. "
            "Please review the photo and confirm whether the issue is fixed."
        )

        db.session.execute(
            text("""
                INSERT INTO notifications
                    (user_id, message, is_read, created_at)
                VALUES
                    (:user_id, :message, FALSE, NOW())
            """),
            {
                "user_id": assignment["citizen_id"],
                "message": citizen_message
            }
        )

        db.session.commit()

        return jsonify({
            "message": (
                "Resolution evidence uploaded successfully. "
                "Waiting for citizen confirmation."
            ),
            "incident_id": incident_id,
            "status": "resolved_pending_confirmation",
            "resolution_photo": unique_name
        }), 200

    except Exception:

        db.session.rollback()

        if os.path.exists(file_path):
            os.remove(file_path)

        current_app.logger.exception(
            "Incident resolution upload failed"
        )

        return jsonify({
            "message": "Unable to upload resolution evidence. Please try again."
        }), 500


# =====================================================
# HELPER: VERIFY ADMIN ACCESS
# =====================================================

def verify_admin_access():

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

    return bool(admin and admin["role"] == "admin")


# =====================================================
# ADMIN: VIEW OFFICER RESOLUTION PHOTO
# =====================================================

@officer_incident_bp.route(
    "/admin/incidents/<int:incident_id>/resolution-photo",
    methods=["GET"]
)
@jwt_required()
def admin_view_resolution_photo(incident_id):

    if not verify_admin_access():
        return jsonify({
            "message": "Admin access required"
        }), 403

    resolution = db.session.execute(
        text("""
            SELECT resolution_photo
            FROM incident_resolutions
            WHERE incident_id = :incident_id
            ORDER BY id DESC
            LIMIT 1
        """),
        {"incident_id": incident_id}
    ).mappings().first()

    if not resolution or not resolution["resolution_photo"]:
        return jsonify({
            "message": "Resolution photo not found"
        }), 404

    filename = os.path.basename(
        resolution["resolution_photo"]
    )

    return send_from_directory(
        current_app.config["UPLOAD_FOLDER"],
        filename,
        as_attachment=False
    )


# =====================================================
# ADMIN: VIEW CITIZEN FEEDBACK EVIDENCE
# =====================================================

@officer_incident_bp.route(
    "/admin/incidents/<int:incident_id>/feedback-photo",
    methods=["GET"]
)
@jwt_required()
def admin_view_feedback_photo(incident_id):

    if not verify_admin_access():
        return jsonify({
            "message": "Admin access required"
        }), 403

    feedback = db.session.execute(
        text("""
            SELECT evidence_photo
            FROM incident_feedback
            WHERE incident_id = :incident_id
            ORDER BY id DESC
            LIMIT 1
        """),
        {"incident_id": incident_id}
    ).mappings().first()

    if not feedback or not feedback["evidence_photo"]:
        return jsonify({
            "message": "Feedback photo not found"
        }), 404

    filename = os.path.basename(
        feedback["evidence_photo"]
    )

    return send_from_directory(
        current_app.config["UPLOAD_FOLDER"],
        filename,
        as_attachment=False
    )
