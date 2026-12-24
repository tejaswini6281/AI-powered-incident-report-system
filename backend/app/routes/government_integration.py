
import secrets

from flask import (
    Blueprint,
    request,
    jsonify,
    current_app,
    g
)

from sqlalchemy import text, bindparam
from app import db

from app.services.priority_detector import detect_priority
from app.services.department_router import recommend_department
from app.services.ward_detector import detect_ward


government_integration_bp = Blueprint(
    "government_integration",
    __name__
)


# Agency permissions based on existing department IDs
AGENCY_DEPARTMENTS = {
    "GHMC": [1, 2, 6, 7, 8],
    "POLICE": [3, 4],
    "FIRE": [5]
}


def verify_government_api_key():

    if not current_app.config.get(
        "GOVERNMENT_INTEGRATION_ENABLED", False
    ):
        return jsonify({
            "success": False,
            "message": "Government integration is disabled."
        }), 503

    provided_key = request.headers.get("X-API-Key", "")

    clients = current_app.config.get(
        "GOVERNMENT_API_CLIENTS", {}
    )

    if not provided_key:
        return jsonify({
            "success": False,
            "message": "API key required."
        }), 401

    authenticated_agency = None

    for agency, key in clients.items():

        if key and secrets.compare_digest(provided_key, key):
            authenticated_agency = agency
            break

    if not authenticated_agency:
        return jsonify({
            "success": False,
            "message": "Invalid API key."
        }), 401

    if authenticated_agency not in AGENCY_DEPARTMENTS:
        return jsonify({
            "success": False,
            "message": "Agency permissions are not configured."
        }), 403

    g.government_system = authenticated_agency

    return None


def get_source_system():
    return g.government_system


def get_allowed_departments():
    return AGENCY_DEPARTMENTS.get(
        get_source_system(), []
    )


def serialize_incident(row):

    incident = dict(row)

    if incident.get("created_at"):
        incident["created_at"] = (
            incident["created_at"].isoformat()
        )

    for field in ("latitude", "longitude"):

        if incident.get(field) is not None:
            incident[field] = float(incident[field])

    return incident


def incident_access_query():

    return text("""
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
            i.source_system,
            i.external_reference,
            i.created_at

        FROM incidents i

        WHERE
            i.source_system = :agency

            OR EXISTS (
                SELECT 1
                FROM assignments a
                WHERE a.incident_id = i.id
                AND a.department_id IN :department_ids
            )

        ORDER BY i.created_at DESC
    """).bindparams(
        bindparam("department_ids", expanding=True)
    )


@government_integration_bp.route(
    "/health",
    methods=["GET"]
)
def integration_health():

    error = verify_government_api_key()

    if error:
        return error

    return jsonify({
        "success": True,
        "service": "Civexa Government Integration API",
        "version": "v1",
        "status": "connected",
        "authenticated_system": get_source_system()
    }), 200


# --------------------------------------------------
# GET: RETRIEVE INCIDENTS ACCESSIBLE TO THE AGENCY
# --------------------------------------------------

@government_integration_bp.route(
    "/incidents",
    methods=["GET"]
)
def get_government_incidents():

    error = verify_government_api_key()

    if error:
        return error

    try:

        limit = min(
            max(request.args.get("limit", 50, type=int), 1),
            100
        )

        offset = max(
            request.args.get("offset", 0, type=int), 0
        )

        query = incident_access_query()

        rows = db.session.execute(
            query,
            {
                "agency": get_source_system(),
                "department_ids": get_allowed_departments()
            }
        ).mappings().all()

        incidents = [
            serialize_incident(row)
            for row in rows[offset:offset + limit]
        ]

        return jsonify({
            "success": True,
            "authenticated_system": get_source_system(),
            "count": len(incidents),
            "limit": limit,
            "offset": offset,
            "incidents": incidents
        }), 200

    except Exception:

        db.session.rollback()

        current_app.logger.exception(
            "Government incident retrieval failed"
        )

        return jsonify({
            "success": False,
            "message": "Unable to retrieve incidents."
        }), 500


# --------------------------------------------------
# GET: RETRIEVE ONE INCIDENT
# --------------------------------------------------

@government_integration_bp.route(
    "/incidents/<int:incident_id>",
    methods=["GET"]
)
def get_government_incident_details(incident_id):

    error = verify_government_api_key()

    if error:
        return error

    try:

        query = text("""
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
                i.source_system,
                i.external_reference,
                i.created_at

            FROM incidents i

            WHERE i.id = :incident_id

            AND (
                i.source_system = :agency

                OR EXISTS (
                    SELECT 1
                    FROM assignments a
                    WHERE a.incident_id = i.id
                    AND a.department_id IN :department_ids
                )
            )
        """).bindparams(
            bindparam("department_ids", expanding=True)
        )

        row = db.session.execute(
            query,
            {
                "incident_id": incident_id,
                "agency": get_source_system(),
                "department_ids": get_allowed_departments()
            }
        ).mappings().first()

        if not row:

            return jsonify({
                "success": False,
                "message": "Incident not found or access denied."
            }), 404

        return jsonify({
            "success": True,
            "incident": serialize_incident(row)
        }), 200

    except Exception:

        db.session.rollback()

        current_app.logger.exception(
            "Government incident detail retrieval failed"
        )

        return jsonify({
            "success": False,
            "message": "Unable to retrieve incident."
        }), 500


# --------------------------------------------------
# POST: RECEIVE AND AUTOMATICALLY ROUTE GOVERNMENT
# INCIDENTS USING EXISTING CIVEXA LOGIC
# --------------------------------------------------

@government_integration_bp.route(
    "/incidents",
    methods=["POST"]
)
def receive_government_incident():

    error = verify_government_api_key()

    if error:
        return error

    source = get_source_system()

    data = request.get_json(silent=True) or {}

    required_fields = [
        "external_reference",
        "title",
        "description",
        "category"
    ]

    missing = [
        field for field in required_fields
        if not str(data.get(field, "")).strip()
    ]

    if missing:

        return jsonify({
            "success": False,
            "message": "Missing required fields.",
            "fields": missing
        }), 400

    external_reference = str(
        data["external_reference"]
    ).strip()

    title = str(data["title"]).strip()
    description = str(data["description"]).strip()
    category = str(data["category"]).strip()

    if len(external_reference) > 150:
        return jsonify({
            "success": False,
            "message": "External reference is too long."
        }), 400

    if len(title) > 200 or len(category) > 100:
        return jsonify({
            "success": False,
            "message": "Title or category is too long."
        }), 400

    latitude = data.get("latitude")
    longitude = data.get("longitude")

    # Both coordinates must be supplied together.
    if (latitude is None) != (longitude is None):
        return jsonify({
            "success": False,
            "message": "Both latitude and longitude are required."
        }), 400

    try:

        if latitude is not None:

            latitude = float(latitude)
            longitude = float(longitude)

            if not (
                -90 <= latitude <= 90
                and -180 <= longitude <= 180
            ):
                raise ValueError()

    except (ValueError, TypeError):

        return jsonify({
            "success": False,
            "message": "Invalid GPS coordinates."
        }), 400

    try:

        # ------------------------------------------
        # Prevent duplicate external submissions.
        # ------------------------------------------

        existing = db.session.execute(text("""
            SELECT id
            FROM incidents
            WHERE source_system = :source
              AND external_reference = :reference
        """), {
            "source": source,
            "reference": external_reference
        }).first()

        if existing:

            return jsonify({
                "success": False,
                "message": "Incident already submitted.",
                "incident_id": existing.id
            }), 409

        # ------------------------------------------
        # 1. Reuse existing Civexa priority detector.
        # ------------------------------------------

        priority = detect_priority(
            category,
            description
        )

        # ------------------------------------------
        # 2. Reuse existing ward detection.
        # ------------------------------------------

        detected_ward = detect_ward(
            latitude,
            longitude
        )

        ward_id = (
            detected_ward["ward_id"]
            if detected_ward else None
        )

        # ------------------------------------------
        # 3. Reuse existing department recommendation.
        # ------------------------------------------

        recommended_department = recommend_department(
            category,
            description
        )

        department_id = None
        assigned_department = None

        # ------------------------------------------
        # 4. Validate using existing ward-category
        # department jurisdiction mapping.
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
        # 5. Set initial status based on assignment.
        # ------------------------------------------

        incident_status = (
            "assigned" if department_id else "reported"
        )

        # ------------------------------------------
        # 6. Save government incident.
        # ------------------------------------------

        result = db.session.execute(text("""
            INSERT INTO incidents (
                user_id,
                title,
                description,
                category,
                priority,
                status,
                latitude,
                longitude,
                ward_id,
                source_system,
                external_reference
            )

            VALUES (
                NULL,
                :title,
                :description,
                :category,
                :priority,
                :status,
                :latitude,
                :longitude,
                :ward_id,
                :source,
                :reference
            )
        """), {
            "title": title,
            "description": description,
            "category": category,
            "priority": priority,
            "status": incident_status,
            "latitude": latitude,
            "longitude": longitude,
            "ward_id": ward_id,
            "source": source,
            "reference": external_reference
        })

        incident_id = result.lastrowid

        # ------------------------------------------
        # 7. Record initial incident status history.
        # ------------------------------------------

        db.session.execute(text("""
            INSERT INTO status_updates (
                incident_id,
                updated_by,
                status,
                remarks,
                created_at
            )

            VALUES (
                :incident_id,
                NULL,
                :status,
                :remarks,
                NOW()
            )
        """), {
            "incident_id": incident_id,
            "status": incident_status,
            "remarks": (
                f"Incident received from {source} "
                "through the government integration API."
            )
        })

        # ------------------------------------------
        # 8. Create assignment using existing table.
        # ------------------------------------------

        if department_id:

            db.session.execute(text("""
                INSERT INTO assignments (
                    incident_id,
                    department_id
                )

                VALUES (
                    :incident_id,
                    :department_id
                )
            """), {
                "incident_id": incident_id,
                "department_id": department_id
            })

            # --------------------------------------
            # 9. Notify officers matching BOTH
            # department and ward.
            # --------------------------------------

            notification_message = (
                f"New government-referred incident assigned: "
                f"{title} (Report ID: #{incident_id}, "
                f"Category: {category}). "
                "Please review and take necessary action."
            )

            db.session.execute(text("""
                INSERT INTO notifications (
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
            """), {
                "message": notification_message,
                "department_id": department_id,
                "ward_id": ward_id
            })

        # ------------------------------------------
        # 10. Commit all related changes together.
        # ------------------------------------------

        db.session.commit()

        return jsonify({
            "success": True,
            "message": "Government incident received and processed.",
            "incident_id": incident_id,
            "source_system": source,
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
            "Government incident submission and routing failed"
        )

        return jsonify({
            "success": False,
            "message": "Unable to submit government incident."
        }), 500


# --------------------------------------------------
# PATCH: UPDATE PROGRESS FOR AUTHORIZED AGENCIES
# --------------------------------------------------

@government_integration_bp.route(
    "/incidents/<int:incident_id>/status",
    methods=["PATCH"]
)
def update_government_incident_status(incident_id):

    error = verify_government_api_key()

    if error:
        return error

    source = get_source_system()

    data = request.get_json(silent=True) or {}

    new_status = str(
        data.get("status", "")
    ).lower().strip()

    remarks = str(
        data.get("remarks", "")
    ).strip()

    allowed_transitions = {
        "assigned": "accepted",
        "accepted": "in_progress"
    }

    if new_status not in allowed_transitions.values():

        return jsonify({
            "success": False,
            "message": (
                "Allowed status updates are accepted "
                "and in_progress."
            )
        }), 400

    try:

        incident = db.session.execute(
            text("""
                SELECT i.id, i.status

                FROM incidents i

                WHERE i.id = :incident_id

                AND EXISTS (
                    SELECT 1
                    FROM assignments a
                    WHERE a.incident_id = i.id
                    AND a.department_id IN :department_ids
                )

                FOR UPDATE
            """).bindparams(
                bindparam("department_ids", expanding=True)
            ),
            {
                "incident_id": incident_id,
                "department_ids": get_allowed_departments()
            }
        ).first()

        if not incident:

            return jsonify({
                "success": False,
                "message": (
                    "Incident not found or agency "
                    "does not have permission."
                )
            }), 404

        expected_previous = allowed_transitions.get(
            incident.status
        )

        if expected_previous != new_status:

            return jsonify({
                "success": False,
                "message": "Invalid status transition.",
                "current_status": incident.status,
                "requested_status": new_status
            }), 409

        db.session.execute(text("""
            UPDATE incidents
            SET status = :status
            WHERE id = :incident_id
        """), {
            "status": new_status,
            "incident_id": incident_id
        })

        db.session.execute(text("""
            INSERT INTO status_updates (
                incident_id,
                updated_by,
                status,
                remarks,
                updated_by_integration
            )

            VALUES (
                :incident_id,
                NULL,
                :status,
                :remarks,
                :source
            )
        """), {
            "incident_id": incident_id,
            "status": new_status,
            "remarks": remarks or None,
            "source": source
        })

        db.session.commit()

        return jsonify({
            "success": True,
            "message": "Incident status updated.",
            "incident_id": incident_id,
            "status": new_status,
            "updated_by_integration": source
        }), 200

    except Exception:

        db.session.rollback()

        current_app.logger.exception(
            "Government status update failed"
        )

        return jsonify({
            "success": False,
            "message": "Unable to update incident status."
        }), 500

# --------------------------------------------------
# GET: INCIDENT STATUS AND PROGRESS HISTORY
# --------------------------------------------------

@government_integration_bp.route(
    "/incidents/<int:incident_id>/history",
    methods=["GET"]
)
def get_government_incident_history(incident_id):

    error = verify_government_api_key()

    if error:
        return error

    try:

        # Verify that the agency can access this incident.
        incident = db.session.execute(
            text("""
                SELECT
                    i.id,
                    i.title,
                    i.status,
                    i.source_system,
                    i.external_reference,
                    i.created_at

                FROM incidents i

                WHERE i.id = :incident_id

                AND (
                    i.source_system = :agency

                    OR EXISTS (
                        SELECT 1
                        FROM assignments a
                        WHERE a.incident_id = i.id
                        AND a.department_id IN :department_ids
                    )
                )
            """).bindparams(
                bindparam(
                    "department_ids",
                    expanding=True
                )
            ),
            {
                "incident_id": incident_id,
                "agency": get_source_system(),
                "department_ids": get_allowed_departments()
            }
        ).mappings().first()

        if not incident:

            return jsonify({
                "success": False,
                "message": "Incident not found or access denied."
            }), 404

        # Retrieve complete status history.
        history = db.session.execute(
            text("""
                SELECT
                    status,
                    remarks,
                    created_at,
                    updated_by_integration

                FROM status_updates

                WHERE incident_id = :incident_id

                ORDER BY created_at ASC, id ASC
            """),
            {
                "incident_id": incident_id
            }
        ).mappings().all()

        history_data = []

        for item in history:

            entry = dict(item)

            if entry.get("created_at"):
                entry["created_at"] = (
                    entry["created_at"].isoformat()
                )

            history_data.append(entry)

        incident_data = dict(incident)

        if incident_data.get("created_at"):
            incident_data["created_at"] = (
                incident_data["created_at"].isoformat()
            )

        return jsonify({
            "success": True,
            "authenticated_system": get_source_system(),
            "incident": incident_data,
            "current_status": incident["status"],
            "history": history_data
        }), 200

    except Exception:

        db.session.rollback()

        current_app.logger.exception(
            "Government incident history retrieval failed"
        )

        return jsonify({
            "success": False,
            "message": "Unable to retrieve incident history."
        }), 500

# --------------------------------------------------
# GET: RESOLUTION AND CITIZEN FEEDBACK STATUS
# --------------------------------------------------

@government_integration_bp.route(
    "/incidents/<int:incident_id>/resolution-status",
    methods=["GET"]
)
def get_government_resolution_status(incident_id):

    error = verify_government_api_key()

    if error:
        return error

    try:

        incident = db.session.execute(
            text("""
                SELECT
                    i.id,
                    i.title,
                    i.status,
                    i.source_system,
                    i.external_reference

                FROM incidents i

                WHERE i.id = :incident_id

                AND (
                    i.source_system = :agency

                    OR EXISTS (
                        SELECT 1
                        FROM assignments a
                        WHERE a.incident_id = i.id
                        AND a.department_id IN :department_ids
                    )
                )
            """).bindparams(
                bindparam(
                    "department_ids",
                    expanding=True
                )
            ),
            {
                "incident_id": incident_id,
                "agency": get_source_system(),
                "department_ids": get_allowed_departments()
            }
        ).mappings().first()

        if not incident:

            return jsonify({
                "success": False,
                "message": "Incident not found or access denied."
            }), 404

        resolution = db.session.execute(
            text("""
                SELECT
                    resolution_photo,
                    remarks,
                    created_at

                FROM incident_resolutions

                WHERE incident_id = :incident_id

                ORDER BY created_at DESC, id DESC

                LIMIT 1
            """),
            {
                "incident_id": incident_id
            }
        ).mappings().first()

        feedback = db.session.execute(
            text("""
                SELECT
                    rating,
                    feedback,
                    is_resolved,
                    reopen_reason,
                    evidence_photo,
                    created_at

                FROM incident_feedback

                WHERE incident_id = :incident_id

                ORDER BY created_at DESC, id DESC

                LIMIT 1
            """),
            {
                "incident_id": incident_id
            }
        ).mappings().first()

        resolution_data = None

        if resolution:

            resolution_data = dict(resolution)

            resolution_data["evidence_available"] = bool(
                resolution_data.get("resolution_photo")
            )

            # Do not expose internal upload paths.
            resolution_data.pop("resolution_photo", None)

            if resolution_data.get("created_at"):
                resolution_data["created_at"] = (
                    resolution_data["created_at"].isoformat()
                )

        feedback_data = None

        if feedback:

            feedback_data = dict(feedback)

            feedback_data["citizen_evidence_available"] = bool(
                feedback_data.get("evidence_photo")
            )

            # Do not expose internal upload paths.
            feedback_data.pop("evidence_photo", None)

            if feedback_data.get("created_at"):
                feedback_data["created_at"] = (
                    feedback_data["created_at"].isoformat()
                )

            if feedback_data.get("is_resolved") is not None:
                feedback_data["is_resolved"] = bool(
                    feedback_data["is_resolved"]
                )

        incident_data = dict(incident)

        return jsonify({
            "success": True,
            "authenticated_system": get_source_system(),
            "incident": incident_data,
            "current_status": incident["status"],
            "resolution": resolution_data,
            "citizen_feedback": feedback_data
        }), 200

    except Exception:

        db.session.rollback()

        current_app.logger.exception(
            "Government resolution status retrieval failed"
        )

        return jsonify({
            "success": False,
            "message": "Unable to retrieve resolution status."
        }), 500
