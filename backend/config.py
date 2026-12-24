
import os
from datetime import timedelta
from dotenv import load_dotenv

load_dotenv()


class Config:
    SECRET_KEY = os.getenv(
        "SECRET_KEY",
        "civexa-development-key"
    )

    JWT_SECRET_KEY = os.getenv(
        "JWT_SECRET_KEY",
        "civexa-jwt-development-key"
    )

    JWT_ACCESS_TOKEN_EXPIRES = timedelta(hours=24)

    SQLALCHEMY_DATABASE_URI = os.getenv(
        "DATABASE_URL",
        "mysql+pymysql://root:YOUR_MYSQL_PASSWORD@localhost/civexa_db"
    )

    SQLALCHEMY_TRACK_MODIFICATIONS = False

    UPLOAD_FOLDER = os.path.join(
        os.path.dirname(__file__), "uploads"
    )

    MAX_CONTENT_LENGTH = 50 * 1024 * 1024

    # Government integration settings
    GOVERNMENT_INTEGRATION_ENABLED = (
        os.getenv(
            "GOVERNMENT_INTEGRATION_ENABLED", "false"
        ).lower() == "true"
    )

    GOVERNMENT_API_CLIENTS = {
        "GHMC": os.getenv("GOVERNMENT_GHMC_API_KEY", ""),
        "POLICE": os.getenv("GOVERNMENT_POLICE_API_KEY", ""),
        "FIRE": os.getenv("GOVERNMENT_FIRE_API_KEY", "")
    }

    # Ignore agencies whose keys have not been configured.
    GOVERNMENT_API_CLIENTS = {
        agency: key
        for agency, key in GOVERNMENT_API_CLIENTS.items()
        if key.strip()
    }
