
import joblib
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent
MODEL_PATH = BASE_DIR / "priority_model.pkl"

model = joblib.load(MODEL_PATH)

test_incidents = [
    ("fire", "A fire is spreading inside an apartment building"),
    ("road", "A deep pothole is causing vehicles to crash"),
    ("garbage", "A small amount of litter is near a dustbin"),
    ("streetlight", "Streetlight is not working in a residential lane"),
    ("drainage", "Sewage is overflowing into several houses"),
    ("water", "A small tap is dripping slowly"),
    ("electricity", "A live electric wire has fallen near pedestrians"),
    ("road", "A few small cracks are visible on the pavement")
]

print("\nCIVEXA ML PREDICTION TEST")
print("-------------------------")

for category, description in test_incidents:

    text = f"{category} {description}"

    prediction = model.predict([text])[0]
    probabilities = model.predict_proba([text])[0]

    confidence = max(probabilities) * 100

    print("\nIncident:", description)
    print("Predicted Priority:", prediction)
    print("Model Confidence:", round(confidence, 2), "%")
