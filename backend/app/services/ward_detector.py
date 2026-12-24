
import json

from shapely.geometry import shape, Point
from sqlalchemy import text

from flask import current_app
from app import db


def detect_ward(latitude, longitude):

    if latitude is None or longitude is None:
        return None

    try:
        point = Point(float(longitude), float(latitude))

        wards = db.session.execute(
            text("""
                SELECT id, name, boundary_geojson
                FROM areas
                WHERE city_id = 1
                  AND area_type = 'ward'
                  AND is_active = TRUE
            """)
        ).mappings().all()

        for ward in wards:

            try:
                geojson = json.loads(ward["boundary_geojson"])
                boundary = shape(geojson)

                # Repair invalid ward boundaries.
                if not boundary.is_valid:
                    boundary = boundary.buffer(0)

                if not boundary.is_empty and boundary.covers(point):
                    return {
                        "ward_id": ward["id"],
                        "ward_name": ward["name"]
                    }

            except Exception:
                current_app.logger.exception(
                    "Invalid geometry for ward %s",
                    ward["id"]
                )

        return None

    except Exception:
        current_app.logger.exception("Ward detection failed")
        return None
