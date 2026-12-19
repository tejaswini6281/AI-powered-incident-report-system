
from flask import Blueprint, request, jsonify
from werkzeug.security import generate_password_hash
from flask_jwt_extended import jwt_required, get_jwt
from sqlalchemy import text

from app import db

officer_bp = Blueprint("officers", __name__)


# =====================================================
# ADMIN: GET AVAILABLE WARDS
# =====================================================

@officer_bp.route("/wards", methods=["GET"])
@jwt_required()
def get_wards():

    if get_jwt().get("role") != "admin":
        return jsonify({"message": "Admin access required"}), 403

    wards = db.session.execute(
        text("""
            SELECT id, name
            FROM areas
            WHERE city_id = 1
              AND area_type = 'ward'
              AND is_active = TRUE
            ORDER BY name
        """)
    ).mappings().all()

    return jsonify({
        "wards": [dict(w) for w in wards]
    }), 200


# =====================================================
# ADMIN: REGISTER GOVERNMENT DEPARTMENT OFFICER
# =====================================================

@officer_bp.route("/register", methods=["POST"])
@jwt_required()
def register_officer():

    if get_jwt().get("role") != "admin":
        return jsonify({"message": "Admin access required"}), 403

    data = request.get_json() or {}

    name = data.get("name")
    email = data.get("email")
    password = data.get("password")
    department_id = data.get("department_id")
    ward_id = data.get("ward_id")

    if not all([name, email, password, department_id, ward_id]):
        return jsonify({
            "message": "All fields are required"
        }), 400

    if len(password) < 8:
        return jsonify({
            "message": "Password must be at least 8 characters"
        }), 400

    if db.session.execute(
        text("SELECT id FROM users WHERE email = :email"),
        {"email": email.strip()}
    ).first():
        return jsonify({
            "message": "Email already registered"
        }), 409

    department = db.session.execute(
        text("""
            SELECT id
            FROM departments
            WHERE id = :id
        """),
        {"id": department_id}
    ).first()

    if not department:
        return jsonify({
            "message": "Department not found"
        }), 404

    ward = db.session.execute(
        text("""
            SELECT id
            FROM areas
            WHERE id = :ward_id
              AND city_id = 1
              AND area_type = 'ward'
              AND is_active = TRUE
        """),
        {"ward_id": ward_id}
    ).first()

    if not ward:
        return jsonify({
            "message": "Invalid ward selected"
        }), 404

    try:
        result = db.session.execute(
            text("""
                INSERT INTO users
                (
                    name,
                    email,
                    password,
                    role,
                    department_id,
                    ward_id
                )
                VALUES
                (
                    :name,
                    :email,
                    :password,
                    'officer',
                    :department_id,
                    :ward_id
                )
            """),
            {
                "name": name.strip(),
                "email": email.strip(),
                "password": generate_password_hash(password),
                "department_id": department_id,
                "ward_id": ward_id
            }
        )

        db.session.commit()

        return jsonify({
            "message": "Government officer registered successfully",
            "officer_id": result.lastrowid
        }), 201

    except Exception:
        db.session.rollback()
        raise


# =====================================================
# ADMIN: AREA-WISE DEPARTMENT AND OFFICER MANAGEMENT
# =====================================================

@officer_bp.route("/area-management", methods=["GET"])
@jwt_required()
def get_area_management():

    if get_jwt().get("role") != "admin":
        return jsonify({
            "message": "Admin access required"
        }), 403

    try:
        rows = db.session.execute(
            text("""
                SELECT
                    ar.id AS ward_id,
                    ar.name AS ward_name,

                    d.id AS department_id,
                    d.name AS department_name,

                    u.id AS officer_id,
                    u.name AS officer_name,
                    u.email AS officer_email

                FROM areas ar

                LEFT JOIN users u
                    ON u.ward_id = ar.id
                    AND u.role = 'officer'

                LEFT JOIN departments d
                    ON d.id = u.department_id

                WHERE ar.city_id = 1
                  AND ar.area_type = 'ward'
                  AND ar.is_active = TRUE

                ORDER BY
                    ar.name,
                    d.name,
                    u.name
            """)
        ).mappings().all()

        areas = {}

        for row in rows:

            ward_id = row["ward_id"]

            if ward_id not in areas:
                areas[ward_id] = {
                    "ward_id": ward_id,
                    "ward_name": row["ward_name"],
                    "departments": {}
                }

            if row["department_id"] is not None:

                department_id = row["department_id"]

                if department_id not in areas[ward_id]["departments"]:
                    areas[ward_id]["departments"][department_id] = {
                        "department_id": department_id,
                        "department_name": row["department_name"],
                        "officers": []
                    }

                if row["officer_id"] is not None:
                    areas[ward_id]["departments"][department_id][
                        "officers"
                    ].append({
                        "officer_id": row["officer_id"],
                        "officer_name": row["officer_name"],
                        "officer_email": row["officer_email"]
                    })

        result = []

        for area in areas.values():
            area["departments"] = list(
                area["departments"].values()
            )
            result.append(area)

        return jsonify({
            "areas": result,
            "total_wards": len(result)
        }), 200

    except Exception:
        db.session.rollback()
        raise
