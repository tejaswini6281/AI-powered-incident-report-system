
import json

from shapely.geometry import shape, Point
from sqlalchemy import text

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
            boundary = shape(json.loads(ward["boundary_geojson"]))

            if boundary.is_valid and boundary.covers(point):
                return {
                    "ward_id": ward["id"],
                    "ward_name": ward["name"]
                }

        return None

    except Exception:
        return None
