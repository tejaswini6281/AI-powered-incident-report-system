
from apscheduler.schedulers.background import BackgroundScheduler
from sqlalchemy import text

from app import db


EMERGENCY_CATEGORIES = {
    "fire",
    "fire emergency",
    "harassment",
    "domestic violence"
}

# Thresholds are elapsed seconds since entering the current status.
CIVIC_THRESHOLDS = {
    1: 2 * 60 * 60,             # 2 hours
    2: 2 * 24 * 60 * 60,        # 2 days
    3: 6 * 24 * 60 * 60,        # 6 days
    4: 14 * 24 * 60 * 60        # 14 days
}

EMERGENCY_THRESHOLD = 10 * 60   # 10 minutes

ACTIVE_STATUSES = (
    "reported",
    "assigned",
    "accepted",
    "in_progress",
    "reopened"
)

_scheduler = None


def process_escalations(app):

    with app.app_context():

        incidents = db.session.execute(
            text("""
                SELECT
                    i.id,
                    i.title,
                    i.category,
                    i.status,
                    i.ward_id,
                    i.created_at,
                    COALESCE(
    (
        SELECT MAX(su.created_at)
        FROM status_updates su
        WHERE su.incident_id = i.id
          AND su.status = i.status
    ),
    i.created_at
) AS status_since,
                    TIMESTAMPDIFF(
                        SECOND,
                        COALESCE(
                            (
                                SELECT MAX(su.created_at)
                                FROM status_updates su
                                WHERE su.incident_id = i.id
                                  AND su.status = i.status
                            ),
                            i.created_at
                        ),
                        NOW()
                    ) AS elapsed_seconds,

                    (
                        SELECT a.department_id
                        FROM assignments a
                        WHERE a.incident_id = i.id
                        ORDER BY a.id DESC
                        LIMIT 1
                    ) AS department_id

                FROM incidents i
                WHERE i.status IN (
                    'reported',
                    'assigned',
                    'accepted',
                    'in_progress',
                    'reopened'
                )
            """)
        ).mappings().all()

        for incident in incidents:

            try:
                incident_id = incident["id"]
                category = (incident["category"] or "").strip().lower()
                elapsed = incident["elapsed_seconds"] or 0

                is_emergency = category in EMERGENCY_CATEGORIES

                if is_emergency:
                    if elapsed < EMERGENCY_THRESHOLD:
                        continue

                    # All four levels trigger together for emergencies.
                    due_levels = [1, 2, 3, 4]

                else:
                    due_levels = [
                        level
                        for level, threshold in CIVIC_THRESHOLDS.items()
                        if elapsed >= threshold
                    ]

                for level in due_levels:

                    # Prevent the same level being recorded twice.
                    already_escalated = db.session.execute(
    text("""
        SELECT id
        FROM incident_escalations
        WHERE incident_id = :incident_id
          AND escalation_level = :level
          AND escalated_at >= :status_since
        LIMIT 1
    """),
    {
        "incident_id": incident_id,
        "level": level,
        "status_since": incident["status_since"]
    }
).first()

                    if already_escalated:
                        continue

                    reason = (
                        f"Emergency incident: Level {level} escalation. "
                        "All escalation levels were triggered after the "
                        "10-minute emergency response threshold."
                        if is_emergency
                        else (
                            f"Incident exceeded the Level {level} "
                            "response threshold."
                        )
                    )

                    db.session.execute(
                        text("""
                            INSERT INTO incident_escalations
                            (
                                incident_id,
                                escalation_level,
                                reason,
                                escalated_at,
                                status
                            )
                            VALUES
                            (
                                :incident_id,
                                :level,
                                :reason,
                                NOW(),
                                'active'
                            )
                        """),
                        {
                            "incident_id": incident_id,
                            "level": level,
                            "reason": reason
                        }
                    )

                    message = (
                        f"URGENT: Incident #{incident_id} - "
                        f"{incident['title']} has reached "
                        f"ESCALATION LEVEL {level}. "
                        f"Category: {incident['category']}. "
                        f"Current status: {incident['status']}."
                    )

                    # Notify all registered administrators.
                    db.session.execute(
                        text("""
                            INSERT INTO notifications
                                (user_id, message, is_read, created_at)
                            SELECT
                                id,
                                :message,
                                FALSE,
                                NOW()
                            FROM users
                            WHERE role = 'admin'
                        """),
                        {"message": message}
                    )

                    # Notify only officers assigned to this
                    # incident's department and ward.
                    if (
                        incident["department_id"]
                        and incident["ward_id"]
                    ):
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
                                WHERE u.role = 'officer'
                                  AND u.department_id = :department_id
                                  AND u.ward_id = :ward_id
                            """),
                            {
                                "message": message,
                                "department_id": incident["department_id"],
                                "ward_id": incident["ward_id"]
                            }
                        )

                db.session.commit()

            except Exception:
                db.session.rollback()
                app.logger.exception(
                    "Escalation failed for incident %s",
                    incident["id"]
                )


def initialize_escalation_scheduler(app):

    global _scheduler

    if app.config.get("TESTING"):
        return

    if _scheduler and _scheduler.running:
        return

    _scheduler = BackgroundScheduler(daemon=True)

    _scheduler.add_job(
        func=lambda: process_escalations(app),
        trigger="interval",
        minutes=1,
        id="civexa_incident_escalations",
        replace_existing=True,
        max_instances=1,
        coalesce=True
    )

    _scheduler.start()
    print("CIVEXA ESCALATION SCHEDULER IS RUNNING")
    app.logger.info("Civexa automatic escalation scheduler started.")
