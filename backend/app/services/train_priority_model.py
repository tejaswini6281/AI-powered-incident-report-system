
import pandas as pd
import joblib

from pathlib import Path

from sklearn.model_selection import (
    train_test_split,
    StratifiedKFold,
    cross_val_score
)

from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.pipeline import Pipeline

from sklearn.metrics import (
    accuracy_score,
    classification_report,
    confusion_matrix,
    ConfusionMatrixDisplay
)

import matplotlib.pyplot as plt


# File locations
BASE_DIR = Path(__file__).resolve().parent
DATASET_PATH = BASE_DIR / "priority_training_data.csv"
MODEL_PATH = BASE_DIR / "priority_model.pkl"

PRIORITY_LABELS = ["critical", "high", "medium", "low"]


# Load dataset
data = pd.read_csv(DATASET_PATH)

# Clean dataset
data = data.dropna(subset=["category", "description", "priority"])

data["category"] = data["category"].astype(str).str.strip()
data["description"] = data["description"].astype(str).str.strip()
data["priority"] = data["priority"].astype(str).str.strip().str.lower()

data = data[
    data["priority"].isin(PRIORITY_LABELS)
]

data["incident_text"] = (
    data["category"] + " " + data["description"]
)

X = data["incident_text"]
y = data["priority"]

print("\nCIVEXA DATASET SUMMARY")
print("----------------------")
print("Total examples:", len(data))
print("\nExamples per priority:")
print(y.value_counts())

# Ensure enough examples for 5-fold validation
if y.value_counts().min() < 5:
    raise ValueError(
        "Each priority must contain at least 5 examples."
    )


# Create ML pipeline
def create_model():

    return Pipeline([
        ("tfidf", TfidfVectorizer(
            lowercase=True,
            ngram_range=(1, 2),
            stop_words="english"
        )),

        ("classifier", LogisticRegression(
            max_iter=2000,
            class_weight="balanced"
        ))
    ])


# Train/test split
X_train, X_test, y_train, y_test = train_test_split(
    X,
    y,
    test_size=0.25,
    random_state=42,
    stratify=y
)


# Train evaluation model
evaluation_model = create_model()

evaluation_model.fit(X_train, y_train)

predictions = evaluation_model.predict(X_test)


# Test accuracy
print("\nCIVEXA TEST EVALUATION")
print("----------------------")

test_accuracy = accuracy_score(y_test, predictions)

print("Test Accuracy:", round(test_accuracy * 100, 2), "%")

print("\nClassification Report:")

print(classification_report(
    y_test,
    predictions,
    labels=PRIORITY_LABELS,
    zero_division=0
))


# Confusion matrix
matrix = confusion_matrix(
    y_test,
    predictions,
    labels=PRIORITY_LABELS
)

print("\nCONFUSION MATRIX")
print("----------------")
print("Rows = Actual priority")
print("Columns = Predicted priority")

print(pd.DataFrame(
    matrix,
    index=PRIORITY_LABELS,
    columns=PRIORITY_LABELS
))


# 5-fold cross-validation
print("\n5-FOLD CROSS-VALIDATION")
print("-----------------------")

cross_validation = StratifiedKFold(
    n_splits=5,
    shuffle=True,
    random_state=42
)

cv_scores = cross_val_score(
    create_model(),
    X,
    y,
    cv=cross_validation,
    scoring="accuracy"
)

print("Fold scores:", cv_scores.round(3))
print("Average accuracy:", round(cv_scores.mean() * 100, 2), "%")
print("Standard deviation:", round(cv_scores.std() * 100, 2), "%")


# Plot confusion matrix
display = ConfusionMatrixDisplay(
    confusion_matrix=matrix,
    display_labels=PRIORITY_LABELS
)

display.plot(cmap="Purples", values_format="d")
plt.title("Civexa Priority Classification")
plt.tight_layout()

plt.savefig(
    BASE_DIR / "priority_confusion_matrix.png",
    dpi=150
)

plt.close()


# Train final model using all available data
print("\nTraining final model using all dataset examples...")

final_model = create_model()
final_model.fit(X, y)

joblib.dump(final_model, MODEL_PATH)

print("\nModel trained and saved successfully!")
print("Model location:", MODEL_PATH)
print("Confusion matrix saved successfully!")
