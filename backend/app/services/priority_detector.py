
import joblib
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent
MODEL_PATH = BASE_DIR / "priority_model.pkl"

try:
    model = joblib.load(MODEL_PATH)
    print("Civexa ML Priority Model loaded successfully!")
except Exception as e:
    model = None
    print("ML model could not be loaded:", e)


def detect_priority(category, description):

    category_text = (category or "").strip().lower()
    incident_text = f"{category_text} {description or ''}".lower()
    emergency_categories = {
    "fire",
    "fire emergency",
    "harassment",
    "domestic violence"
}

    if category.strip().lower() in emergency_categories:
     return "critical"

    # Emergency categories always receive critical priority
    emergency_categories = {
        "fire",
        "fire emergency",
        "harassment",
        "domestic violence"
    }

    if category_text in emergency_categories:
        return "critical"

    # Emergency keyword overrides
    critical_keywords = [
        "fire", "life threatening", "trapped",
        "major accident", "building collapse",
        "electric shock", "gas leak",
        "live electric wire", "people injured",
        "person injured", "people are injured",
        "fire is spreading", "harassment",
        "domestic violence", "physical assault",
        "immediate danger"
    ]

    if any(word in incident_text for word in critical_keywords):
        return "critical"

    # Use trained ML model for other incidents
    if model is None:
        return rule_based_priority(incident_text)

    try:
        prediction = model.predict([incident_text])[0]
        return prediction

    except Exception as e:
        print("ML prediction failed:", e)
        return rule_based_priority(incident_text)


def rule_based_priority(incident_text):

    high_keywords = [
        "major leakage", "severe damage",
        "dangerous road", "electric wire",
        "overflowing sewage", "heavy flooding"
    ]

    low_keywords = [
        "minor issue", "small garbage",
        "minor blockage", "small pothole"
    ]

    if any(word in incident_text for word in high_keywords):
        return "high"

    if any(word in incident_text for word in low_keywords):
        return "low"

    return "medium"
