
import os
import uuid
import tempfile

from flask import (
    Blueprint,
    request,
    jsonify,
    current_app,
    send_from_directory
)

from flask_jwt_extended import (
    jwt_required,
    get_jwt_identity,
    get_jwt
)
from werkzeug.utils import secure_filename
from sqlalchemy import text

from app import db

from app.services.priority_detector import detect_priority
from app.services.department_router import recommend_department
from app.services.ward_detector import detect_ward

from app.services.ai_incident_analyzer import (
    analyze_incident_image,
    analyze_incident_video
)


incident_bp = Blueprint("incidents", __name__)


ALLOWED_EXTENSIONS = {
    "jpg", "jpeg", "png", "webp", "mp4", "mov"
}

IMAGE_EXTENSIONS = {
    "jpg", "jpeg", "png", "webp"
}


def allowed_file(filename):
    return (
        "." in filename
        and filename.rsplit(".", 1)[1].lower() in ALLOWED_EXTENSIONS
    )


# --------------------------------------------------
# 1. AI ANALYSIS OF UPLOADED INCIDENT IMAGE OR VIDEO
# --------------------------------------------------

@incident_bp.route("/analyze", methods=["POST"])
@jwt_required()
def analyze_uploaded_incident():

    uploaded_file = request.files.get("media")

    if not uploaded_file or not uploaded_file.filename:
        return jsonify({
            "message": "Please upload an incident image or video"
        }), 400

    if not allowed_file(uploaded_file.filename):
        return jsonify({
            "message": "Unsupported file type. Upload JPG, PNG, WEBP, MP4 or MOV."
        }), 400

    extension = uploaded_file.filename.rsplit(".", 1)[1].lower()
    temp_path = None

    try:
        with tempfile.NamedTemporaryFile(
            suffix=f".{extension}",
            delete=False
        ) as temp_file:

            uploaded_file.save(temp_file)
            temp_path = temp_file.name

        if extension in IMAGE_EXTENSIONS:
            analysis = analyze_incident_image(temp_path)
            media_type = "image"
        else:
            analysis = analyze_incident_video(temp_path)
            media_type = "video"

        if not analysis.get("is_civic_issue"):
            return jsonify({
                "message": "No clear civic issue was identified. Please enter the details manually.",
                "analysis": analysis
            }), 200

        return jsonify({
            "message": f"Incident {media_type} analysed successfully",
            "analysis": {
                "is_civic_issue": True,
                "title": analysis["title"],
                "category": analysis["category"],
                "description": analysis["description"]
            }
        }), 200

    except Exception:

        current_app.logger.exception(
            "AI incident media analysis failed"
        )

        return jsonify({
            "message": "AI analysis failed. Please try again or enter the details manually."
        }), 502

    finally:

        if temp_path and os.path.exists(temp_path):
            os.remove(temp_path)


# --------------------------------------------------
# 2. REPORT A NEW INCIDENT WITH AUTOMATIC ROUTING
# --------------------------------------------------

@incident_bp.route("/", methods=["POST"])
@jwt_required()
def create_incident():

    user_id = get_jwt_identity()

    title = request.form.get("title")
    description = request.form.get("description")
    category = request.form.get("category")

    latitude = request.form.get("latitude") or None
    longitude = request.form.get("longitude") or None

    if not title or not description or not category:
        return jsonify({
            "message": "Title, description and category are required"
        }), 400

    if (latitude is None) != (longitude is None):
        return jsonify({
            "message": "Both latitude and longitude are required"
        }), 400

    # Validate coordinates.
    try:
        if latitude is not None:
            latitude = float(latitude)
            longitude = float(longitude)

            if not (
                -90 <= latitude <= 90
                and -180 <= longitude <= 180
            ):
                raise ValueError("Invalid coordinates")

    except (TypeError, ValueError):
        return jsonify({
            "message": "Invalid incident coordinates"
        }), 400

    image_path = None

    uploaded_file = request.files.get("media")

    if uploaded_file and uploaded_file.filename:

        if not allowed_file(uploaded_file.filename):
            return jsonify({
                "message": "Unsupported file type"
            }), 400

        upload_folder = current_app.config["UPLOAD_FOLDER"]
        os.makedirs(upload_folder, exist_ok=True)

        original_name = secure_filename(uploaded_file.filename)
        unique_name = f"{uuid.uuid4().hex}_{original_name}"

        uploaded_file.save(
            os.path.join(upload_folder, unique_name)
        )

        image_path = unique_name

    try:

        # ------------------------------------------
        # Predict incident priority using ML.
        # ------------------------------------------

        priority = detect_priority(category, description)

        # ------------------------------------------
        # Detect geographical ward.
        # ------------------------------------------

        detected_ward = detect_ward(latitude, longitude)

        ward_id = (
            detected_ward["ward_id"]
            if detected_ward else None
        )

        # ------------------------------------------
        # Identify recommended department.
        # ------------------------------------------

        recommended_department = recommend_department(
            category,
            description
        )

        department_id = None
        assigned_department = None

        # ------------------------------------------
        # Validate department using ward + category.
        # ------------------------------------------

        if ward_id and recommended_department:

            jurisdiction = db.session.execute(
                text("""
                    SELECT
                        d.id,
                        d.name
                    FROM department_jurisdictions dj
                    JOIN departments d
                        ON d.id = dj.department_id
                    WHERE dj.area_id = :ward_id
                      AND dj.department_id = :department_id
                      AND LOWER(TRIM(dj.incident_category))
                          = LOWER(TRIM(:category))
                      AND dj.is_active = TRUE
                      AND d.id = :department_id
                    LIMIT 1
                """),
                {
                    "ward_id": ward_id,
                    "department_id": recommended_department["id"],
                    "category": category
                }
            ).mappings().first()

            if jurisdiction:
                department_id = jurisdiction["id"]
                assigned_department = jurisdiction["name"]

        # ------------------------------------------
        # Set initial incident status.
        # ------------------------------------------

        incident_status = (
            "assigned" if department_id else "reported"
        )

        # ------------------------------------------
        # Save incident in database.
        # ------------------------------------------

        result = db.session.execute(
            text("""
                INSERT INTO incidents
                (
                    user_id,
                    title,
                    description,
                    category,
                    priority,
                    status,
                    latitude,
                    longitude,
                    image_path,
                    ward_id
                )
                VALUES
                (
                    :user_id,
                    :title,
                    :description,
                    :category,
                    :priority,
                    :status,
                    :latitude,
                    :longitude,
                    :image_path,
                    :ward_id
                )
            """),
            {
                "user_id": user_id,
                "title": title,
                "description": description,
                "category": category,
                "priority": priority,
                "status": incident_status,
                "latitude": latitude,
                "longitude": longitude,
                "image_path": image_path,
                "ward_id": ward_id
            }
        )

        incident_id = result.lastrowid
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
            :user_id,
            :status,
            'Incident reported and initial status recorded.',
            NOW()
        )
    """),
    {
        "incident_id": incident_id,
        "user_id": user_id,
        "status": incident_status
    }
)

        # ------------------------------------------
        # Create department assignment.
        # ------------------------------------------

        if department_id:

            db.session.execute(
                text("""
                    INSERT INTO assignments
                    (incident_id, department_id)
                    VALUES
                    (:incident_id, :department_id)
                """),
                {
                    "incident_id": incident_id,
                    "department_id": department_id
                }
            )

            # --------------------------------------
            # Notify officers matching BOTH
            # assigned department AND ward.
            # --------------------------------------

            notification_message = (
                f"New incident assigned: {title} "
                f"(Report ID: #{incident_id}, "
                f"Category: {category}). "
                "Please review and take necessary action."
            )

            db.session.execute(
                text("""
                    INSERT INTO notifications
                    (
                        user_id,
                        message,
                        is_read,
                        created_at
                    )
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
                    "ward_id": ward_id
                }
            )

        # ------------------------------------------
        # Commit incident, assignment and
        # notifications together.
        # ------------------------------------------

        db.session.commit()

        return jsonify({
            "message": "Incident reported successfully",
            "incident_id": incident_id,
            "priority": priority,
            "status": incident_status,
            "ward_id": ward_id,
            "ward_name": (
                detected_ward["ward_name"]
                if detected_ward else None
            ),
            "recommended_department": recommended_department,
            "assigned_department": assigned_department
        }), 201

    except Exception:

        db.session.rollback()

        current_app.logger.exception(
            "Incident submission and automatic routing failed"
        )

        return jsonify({
            "message": "Unable to submit incident. Please try again."
        }), 500


# --------------------------------------------------
# 3. GET ALL INCIDENTS REPORTED BY LOGGED-IN USER
# --------------------------------------------------

@incident_bp.route("/my", methods=["GET"])
@jwt_required()
def get_my_incidents():

    user_id = get_jwt_identity()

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
                i.ward_id,
                i.created_at,
                a.name AS ward_name,
                d.name AS department_name
            FROM incidents i
            LEFT JOIN areas a ON i.ward_id = a.id
            LEFT JOIN assignments ass ON i.id = ass.incident_id
            LEFT JOIN departments d ON ass.department_id = d.id
            WHERE i.user_id = :user_id
            ORDER BY i.created_at DESC
        """),
        {"user_id": user_id}
    ).mappings().all()

    return jsonify({
        "incidents": [dict(item) for item in incidents]
    }), 200


# --------------------------------------------------
# 4. GET INCIDENT STATUS AND PROGRESS HISTORY
# --------------------------------------------------

@incident_bp.route("/<int:incident_id>/tracking", methods=["GET"])
@jwt_required()
def track_incident(incident_id):

    user_id = get_jwt_identity()

    incident = db.session.execute(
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
                i.ward_id,
                i.created_at,
                a.name AS ward_name,
                d.name AS department_name
            FROM incidents i
            LEFT JOIN areas a ON i.ward_id = a.id
            LEFT JOIN assignments ass ON i.id = ass.incident_id
            LEFT JOIN departments d ON ass.department_id = d.id
            WHERE i.id = :incident_id
              AND i.user_id = :user_id
        """),
        {
            "incident_id": incident_id,
            "user_id": user_id
        }
    ).mappings().first()

    if not incident:
        return jsonify({
            "message": "Incident not found"
        }), 404

    updates = db.session.execute(
        text("""
            SELECT
                status,
                remarks,
                created_at
            FROM status_updates
            WHERE incident_id = :incident_id
            ORDER BY created_at ASC
        """),
        {"incident_id": incident_id}
    ).mappings().all()

    return jsonify({
        "incident": dict(incident),
        "history": [dict(update) for update in updates]
    }), 200


# --------------------------------------------------
# 5. SECURELY SERVE INCIDENT PHOTO OR VIDEO
# --------------------------------------------------

@incident_bp.route("/<int:incident_id>/media", methods=["GET"])
@jwt_required()
def get_incident_media(incident_id):

    user_id = get_jwt_identity()

    incident = db.session.execute(
        text("""
            SELECT image_path
            FROM incidents
            WHERE id = :incident_id
              AND user_id = :user_id
        """),
        {
            "incident_id": incident_id,
            "user_id": user_id
        }
    ).mappings().first()

    if not incident:
        return jsonify({
            "message": "Incident not found"
        }), 404

    filename = incident["image_path"]

    if not filename:
        return jsonify({
            "message": "No media uploaded for this incident"
        }), 404

    upload_folder = current_app.config["UPLOAD_FOLDER"]

    return send_from_directory(
        upload_folder,
        filename,
        as_attachment=False,
        conditional=True
    )

# =====================================================
# 6. CITIZEN: VIEW OFFICER RESOLUTION EVIDENCE
# =====================================================

@incident_bp.route(
    "/<int:incident_id>/resolution",
    methods=["GET"]
)
@jwt_required()
def get_resolution_evidence(incident_id):

    user_id = get_jwt_identity()
    claims = get_jwt()

    incident = db.session.execute(
        text("""
            SELECT id, user_id, status
            FROM incidents
            WHERE id = :incident_id
        """),
        {"incident_id": incident_id}
    ).mappings().first()

    if not incident:
        return jsonify({"message": "Incident not found"}), 404

    # Citizen must own the incident.
    if (
        claims.get("role") == "citizen"
        and str(incident["user_id"]) != str(user_id)
    ):
        return jsonify({"message": "Access denied"}), 403

    # Officers must belong to the assigned department and ward.
    if claims.get("role") == "officer":

        authorized = db.session.execute(
            text("""
                SELECT i.id
                FROM incidents i
                JOIN assignments a ON a.incident_id = i.id
                JOIN users u ON u.id = :officer_id
                WHERE i.id = :incident_id
                  AND u.role = 'officer'
                  AND u.department_id = a.department_id
                  AND u.ward_id = i.ward_id
            """),
            {
                "officer_id": user_id,
                "incident_id": incident_id
            }
        ).first()

        if not authorized:
            return jsonify({"message": "Access denied"}), 403

    elif claims.get("role") not in ["citizen", "admin"]:
        return jsonify({"message": "Access denied"}), 403

    resolution = db.session.execute(
        text("""
            SELECT
                r.id,
                r.incident_id,
                r.officer_id,
                r.resolution_photo,
                r.remarks,
                r.created_at,
                u.name AS officer_name
            FROM incident_resolutions r
            JOIN users u ON u.id = r.officer_id
            WHERE r.incident_id = :incident_id
            ORDER BY r.created_at DESC, r.id DESC
            LIMIT 1
        """),
        {"incident_id": incident_id}
    ).mappings().first()

    if not resolution:
        return jsonify({
            "message": "No resolution evidence available yet"
        }), 404

    result = dict(resolution)
    result["photo_url"] = (
        f"/api/incidents/{incident_id}/resolution-media"
    )

    return jsonify({
        "resolution": result,
        "incident_status": incident["status"]
    }), 200


# =====================================================
# 7. SERVE RESOLUTION PHOTO SECURELY
# =====================================================

@incident_bp.route(
    "/<int:incident_id>/resolution-media",
    methods=["GET"]
)
@jwt_required()
def get_resolution_media(incident_id):

    user_id = get_jwt_identity()
    claims = get_jwt()

    incident = db.session.execute(
        text("""
            SELECT id, user_id
            FROM incidents
            WHERE id = :incident_id
        """),
        {"incident_id": incident_id}
    ).mappings().first()

    if not incident:
        return jsonify({"message": "Incident not found"}), 404

    authorized = False

    if (
        claims.get("role") == "citizen"
        and str(incident["user_id"]) == str(user_id)
    ):
        authorized = True

    elif claims.get("role") == "admin":
        authorized = True

    elif claims.get("role") == "officer":

        authorized = bool(db.session.execute(
            text("""
                SELECT i.id
                FROM incidents i
                JOIN assignments a ON a.incident_id = i.id
                JOIN users u ON u.id = :officer_id
                WHERE i.id = :incident_id
                  AND u.role = 'officer'
                  AND u.department_id = a.department_id
                  AND u.ward_id = i.ward_id
            """),
            {
                "officer_id": user_id,
                "incident_id": incident_id
            }
        ).first())

    if not authorized:
        return jsonify({"message": "Access denied"}), 403

    resolution = db.session.execute(
        text("""
            SELECT resolution_photo
            FROM incident_resolutions
            WHERE incident_id = :incident_id
            ORDER BY created_at DESC, id DESC
            LIMIT 1
        """),
        {"incident_id": incident_id}
    ).mappings().first()

    if not resolution or not resolution["resolution_photo"]:
        return jsonify({
            "message": "Resolution photo not found"
        }), 404

    return send_from_directory(
        current_app.config["UPLOAD_FOLDER"],
        resolution["resolution_photo"],
        as_attachment=False,
        conditional=True
    )


# =====================================================
# 8. CITIZEN: CONFIRM RESOLUTION OR REOPEN INCIDENT
# =====================================================

@incident_bp.route(
    "/<int:incident_id>/feedback",
    methods=["POST"]
)
@jwt_required()
def submit_incident_feedback(incident_id):

    if get_jwt().get("role") != "citizen":
        return jsonify({
            "message": "Citizen access required"
        }), 403

    citizen_id = get_jwt_identity()

    data = request.form if request.form else (
        request.get_json(silent=True) or {}
    )

    is_resolved_value = data.get("is_resolved")

    if isinstance(is_resolved_value, bool):
        is_resolved = is_resolved_value
    elif str(is_resolved_value).lower() in ["true", "1"]:
        is_resolved = True
    elif str(is_resolved_value).lower() in ["false", "0"]:
        is_resolved = False
    else:
        return jsonify({
            "message": "Please specify whether the issue is resolved"
        }), 400

    rating = data.get("rating")
    feedback = (data.get("feedback") or "").strip()
    reopen_reason = (data.get("reopen_reason") or "").strip()

    if is_resolved:
        try:
            rating = int(rating)
        except (TypeError, ValueError):
            return jsonify({
                "message": "Please provide a rating between 1 and 5"
            }), 400

        if rating < 1 or rating > 5:
            return jsonify({
                "message": "Rating must be between 1 and 5"
            }), 400

        new_status = "closed"

    else:
        if not reopen_reason:
            return jsonify({
                "message": "Please explain why the issue is not resolved"
            }), 400

        rating = None
        new_status = "reopened"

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
              AND user_id = :citizen_id
        """),
        {
            "incident_id": incident_id,
            "citizen_id": citizen_id
        }
    ).mappings().first()

    if not incident:
        return jsonify({
            "message": "Incident not found"
        }), 404

    if incident["status"] != "resolved_pending_confirmation":
        return jsonify({
            "message": (
                "Feedback can only be submitted while "
                "the incident is awaiting your confirmation."
            )
        }), 400

    resolution = db.session.execute(
        text("""
            SELECT id
            FROM incident_resolutions
            WHERE incident_id = :incident_id
            LIMIT 1
        """),
        {"incident_id": incident_id}
    ).first()

    if not resolution:
        return jsonify({
            "message": "Resolution evidence is not available"
        }), 400

    uploaded_file = request.files.get("evidence_photo")
    evidence_photo = None
    evidence_path = None

    if uploaded_file and uploaded_file.filename:

        extension = uploaded_file.filename.rsplit(".", 1)[-1].lower()

        if (
            "." not in uploaded_file.filename
            or extension not in IMAGE_EXTENSIONS
        ):
            return jsonify({
                "message": "Upload a JPG, JPEG, PNG or WEBP photo"
            }), 400

        upload_folder = current_app.config["UPLOAD_FOLDER"]
        os.makedirs(upload_folder, exist_ok=True)

        original_name = secure_filename(uploaded_file.filename)

        if not original_name:
            return jsonify({
                "message": "Invalid evidence photo filename"
            }), 400

        evidence_photo = (
            f"feedback_{uuid.uuid4().hex}_{original_name}"
        )

        evidence_path = os.path.join(
            upload_folder,
            evidence_photo
        )

    try:

        if evidence_path:
            uploaded_file.save(evidence_path)

        # Save citizen feedback without deleting old evidence.
        db.session.execute(
            text("""
                INSERT INTO incident_feedback
                (
                    incident_id,
                    citizen_id,
                    rating,
                    feedback,
                    is_resolved,
                    reopen_reason,
                    evidence_photo,
                    created_at
                )
                VALUES
                (
                    :incident_id,
                    :citizen_id,
                    :rating,
                    :feedback,
                    :is_resolved,
                    :reopen_reason,
                    :evidence_photo,
                    NOW()
                )
            """),
            {
                "incident_id": incident_id,
                "citizen_id": citizen_id,
                "rating": rating,
                "feedback": feedback or None,
                "is_resolved": is_resolved,
                "reopen_reason": reopen_reason or None,
                "evidence_photo": evidence_photo
            }
        )

        # Update incident status.
        db.session.execute(
            text("""
                UPDATE incidents
                SET status = :status
                WHERE id = :incident_id
                  AND user_id = :citizen_id
            """),
            {
                "status": new_status,
                "incident_id": incident_id,
                "citizen_id": citizen_id
            }
        )

        history_remarks = (
            f"Citizen confirmed resolution. Rating: {rating}/5. "
            f"Feedback: {feedback}"
            if is_resolved
            else (
                f"Citizen reopened the incident. "
                f"Reason: {reopen_reason}"
            )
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
                    :citizen_id,
                    :status,
                    :remarks,
                    NOW()
                )
            """),
            {
                "incident_id": incident_id,
                "citizen_id": citizen_id,
                "status": new_status,
                "remarks": history_remarks
            }
        )

        if is_resolved:

            notification_message = (
                f"Citizen confirmed that incident #{incident_id} "
                "has been resolved and closed."
            )

            # Notify assigned officers.
            db.session.execute(
                text("""
                    INSERT INTO notifications
                        (user_id, message, is_read, created_at)
                    SELECT
                        u.id,
                        :message,
                        FALSE,
                        NOW()
                    FROM users u
                    JOIN incidents i
                        ON i.ward_id = u.ward_id
                    JOIN assignments a
                        ON a.incident_id = i.id
                       AND a.department_id = u.department_id
                    WHERE i.id = :incident_id
                      AND u.role = 'officer'
                """),
                {
                    "message": notification_message,
                    "incident_id": incident_id
                }
            )

        else:

            notification_message = (
                f"Incident #{incident_id} has been reopened by the citizen. "
                f"Reason: {reopen_reason}"
            )

            # Notify admins and the assigned officers.
            db.session.execute(
                text("""
                    INSERT INTO notifications
                        (user_id, message, is_read, created_at)
                    SELECT
                        u.id,
                        :message,
                        FALSE,
                        NOW()
                    FROM users u
                    WHERE u.role = 'admin'
                       OR (
                            u.role = 'officer'
                            AND EXISTS (
                                SELECT 1
                                FROM assignments a
                                JOIN incidents i
                                    ON i.id = a.incident_id
                                WHERE i.id = :incident_id
                                  AND a.department_id = u.department_id
                                  AND i.ward_id = u.ward_id
                            )
                       )
                """),
                {
                    "message": notification_message,
                    "incident_id": incident_id
                }
            )

        db.session.commit()

        return jsonify({
            "message": (
                "Incident confirmed and closed successfully."
                if is_resolved
                else "Incident reopened successfully. The assigned team has been notified."
            ),
            "incident_id": incident_id,
            "status": new_status
        }), 200

    except Exception:

        db.session.rollback()

        if evidence_path and os.path.exists(evidence_path):
            os.remove(evidence_path)

        current_app.logger.exception(
            "Citizen incident feedback submission failed"
        )

        return jsonify({
            "message": "Unable to submit feedback. Please try again."
        }), 500
