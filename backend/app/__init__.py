
from flask import Flask, jsonify
from flask_cors import CORS
from flask_sqlalchemy import SQLAlchemy
from flask_jwt_extended import JWTManager

db = SQLAlchemy()
jwt = JWTManager()


def create_app():
    app = Flask(__name__)
    app.config.from_object("config.Config")

    db.init_app(app)
    jwt.init_app(app)
    CORS(app)

    # Authentication routes
    from app.routes.auth import auth_bp
    app.register_blueprint(
        auth_bp,
        url_prefix="/api/auth"
    )

    # Department routes
    from app.routes.departments import department_bp
    app.register_blueprint(
        department_bp,
        url_prefix="/api/departments"
    )

    # Incident routes
    from app.routes.incidents import incident_bp
    app.register_blueprint(
        incident_bp,
        url_prefix="/api/incidents"
    )

    # Government officer routes
    from app.routes.officers import officer_bp
    app.register_blueprint(
        officer_bp,
        url_prefix="/api/officers"
    )

    # Officer incident routes
    from app.routes.officer_incidents import officer_incident_bp
    app.register_blueprint(
        officer_incident_bp,
        url_prefix="/api/officer/incidents"
    )

    # Incident assignment routes
    from app.routes.assignments import assignment_bp
    app.register_blueprint(
        assignment_bp,
        url_prefix="/api/assignments"
    )

    # Notification routes
    from app.routes.notifications import notification_bp
    app.register_blueprint(
        notification_bp,
        url_prefix="/api/notifications"
    )

    # Home route
    @app.route("/")
    def home():
        return jsonify({
            "message": "Welcome to Civexa Backend!",
            "status": "Running"
        })

    return app
