
import re

from flask import Blueprint, request, jsonify
from werkzeug.security import generate_password_hash, check_password_hash
from flask_jwt_extended import create_access_token
from app import db
from sqlalchemy import text


auth_bp = Blueprint("auth", __name__)


def validate_email(email):
    """
    Check email syntax and domain structure.
    This does not verify that the mailbox actually exists.
    """
    pattern = (
        r"^[a-zA-Z0-9._%+-]+@"
        r"[a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)*"
        r"\.[a-zA-Z]{2,}$"
    )

    if not re.match(pattern, email):
        return False

    if ".." in email:
        return False

    local_part, domain = email.rsplit("@", 1)

    if local_part.startswith(".") or local_part.endswith("."):
        return False

    if len(email) > 254 or len(local_part) > 64:
        return False

    domain_parts = domain.split(".")

    for part in domain_parts:
        if (
            not part
            or part.startswith("-")
            or part.endswith("-")
        ):
            return False

    return True


def validate_password(password):
    """
    Password must contain:
    - At least 8 characters
    - One uppercase letter
    - One lowercase letter
    - One number
    - One special character
    """

    if len(password) < 8:
        return "Password must contain at least 8 characters."

    if not re.search(r"[A-Z]", password):
        return "Password must contain at least one uppercase letter."

    if not re.search(r"[a-z]", password):
        return "Password must contain at least one lowercase letter."

    if not re.search(r"[0-9]", password):
        return "Password must contain at least one number."

    if not re.search(r"[^A-Za-z0-9]", password):
        return "Password must contain at least one special character."

    return None


# USER REGISTRATION
@auth_bp.route("/register", methods=["POST"])
def register():
    data = request.get_json(silent=True)

    if not data:
        return jsonify({"message": "Invalid request data"}), 400

    name = data.get("name")
    email = data.get("email")
    password = data.get("password")
    confirm_password = data.get("confirm_password")

    if not all([name, email, password, confirm_password]):
        return jsonify({
            "message": "All fields are required."
        }), 400

    name = name.strip()
    email = email.strip().lower()

    if not name:
        return jsonify({
            "message": "Name cannot be empty."
        }), 400

    if not isinstance(email, str) or not validate_email(email):
        return jsonify({
            "message": "Please enter a valid email address."
        }), 400

    if not isinstance(password, str):
        return jsonify({
            "message": "Invalid password."
        }), 400

    if password != confirm_password:
        return jsonify({
            "message": "Passwords do not match."
        }), 400

    password_error = validate_password(password)

    if password_error:
        return jsonify({
            "message": password_error
        }), 400

    try:
        existing_user = db.session.execute(
            text("""
                SELECT id
                FROM users
                WHERE LOWER(email) = :email
                LIMIT 1
            """),
            {"email": email}
        ).fetchone()

        if existing_user:
            return jsonify({
                "message": "Email already registered."
            }), 409

        hashed_password = generate_password_hash(password)

        db.session.execute(
            text("""
                INSERT INTO users (name, email, password)
                VALUES (:name, :email, :password)
            """),
            {
                "name": name,
                "email": email,
                "password": hashed_password
            }
        )

        db.session.commit()

        return jsonify({
            "message": "Registration successful."
        }), 201

    except Exception as error:
        db.session.rollback()
        print("Registration error:", error)

        return jsonify({
            "message": "Registration failed. Please try again."
        }), 500


# USER LOGIN
@auth_bp.route("/login", methods=["POST"])
def login():
    data = request.get_json(silent=True)

    if not data:
        return jsonify({
            "message": "Invalid request data."
        }), 400

    email = data.get("email")
    password = data.get("password")

    if not email or not password:
        return jsonify({
            "message": "Email and password are required."
        }), 400

    if not isinstance(email, str) or not isinstance(password, str):
        return jsonify({
            "message": "Invalid email or password."
        }), 401

    email = email.strip().lower()

    if not validate_email(email):
        return jsonify({
            "message": "Invalid email or password."
        }), 401

    try:
        user = db.session.execute(
            text("""
                SELECT id, name, email, password, role
                FROM users
                WHERE LOWER(email) = :email
                LIMIT 1
            """),
            {"email": email}
        ).fetchone()

        if not user or not check_password_hash(
            user.password, password
        ):
            return jsonify({
                "message": "Invalid email or password."
            }), 401

        access_token = create_access_token(
            identity=str(user.id),
            additional_claims={"role": user.role}
        )

        return jsonify({
            "message": "Login successful.",
            "access_token": access_token,
            "user": {
                "id": user.id,
                "name": user.name,
                "email": user.email,
                "role": user.role
            }
        }), 200

    except Exception as error:
        print("Login error:", error)

        return jsonify({
            "message": "Login failed. Please try again."
        }), 500
