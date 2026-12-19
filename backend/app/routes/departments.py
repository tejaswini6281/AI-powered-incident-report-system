
from flask import Blueprint, request, jsonify
from flask_jwt_extended import jwt_required, get_jwt
from sqlalchemy import text
from app import db

department_bp = Blueprint("departments", __name__)


# GET ALL DEPARTMENTS
@department_bp.route("/", methods=["GET"])
@jwt_required()
def get_departments():
    departments = db.session.execute(
        text("""
            SELECT id, name, description, created_at
            FROM departments
            ORDER BY id DESC
        """)
    ).mappings().all()

    return jsonify({
        "departments": [dict(dept) for dept in departments]
    }), 200


# CREATE A DEPARTMENT (ADMIN ONLY)
@department_bp.route("/", methods=["POST"])
@jwt_required()
def create_department():
    claims = get_jwt()

    if claims.get("role") != "admin":
        return jsonify({"message": "Admin access required"}), 403

    data = request.get_json()

    if not data:
        return jsonify({"message": "Invalid request data"}), 400

    name = data.get("name")
    description = data.get("description", "")

    if not name:
        return jsonify({"message": "Department name is required"}), 400

    result = db.session.execute(
        text("""
            INSERT INTO departments (name, description)
            VALUES (:name, :description)
        """),
        {
            "name": name,
            "description": description
        }
    )

    db.session.commit()

    return jsonify({
        "message": "Department created successfully",
        "department_id": result.lastrowid
    }), 201
