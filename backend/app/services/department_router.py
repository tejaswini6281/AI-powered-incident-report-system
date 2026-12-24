
from sqlalchemy import text
from app import db


DEPARTMENT_KEYWORDS = {
    "Municipal Corporation": [
        "garbage", "waste", "litter", "public cleanliness",
        "sanitation"
    ],
    "Roads and Highways Department": [
        "pothole", "damaged road", "road damage",
        "broken road"
    ],
    "Traffic Police Department": [
        "traffic", "signal", "traffic jam",
        "road congestion"
    ],
    "Police Department": [
    "theft", "crime", "harassment", "suspicious",
    "public safety", "domestic violence",
    "physical assault", "abuse"
],

"Fire and Emergency Services": [
    "fire", "smoke", "burning", "fire accident",
    "fire emergency", "building fire"
],
    "Water Supply Department": [
        "water leakage", "water pipe", "water supply",
        "pipeline leak"
    ],
    "Sewerage Department": [
        "drainage", "sewage", "blocked drain",
        "overflowing drain"
    ],
    "Electricity Department": [
        "streetlight", "electric pole", "power line",
        "electrical issue"
    ]
}


def recommend_department(category, description):

    text_to_check = f"{category} {description}".lower()

    for department_name, keywords in DEPARTMENT_KEYWORDS.items():

        if any(keyword in text_to_check for keyword in keywords):

            department = db.session.execute(
                text("""
                    SELECT id, name
                    FROM departments
                    WHERE name = :name
                """),
                {"name": department_name}
            ).mappings().first()

            if department:
                return dict(department)

    return None
