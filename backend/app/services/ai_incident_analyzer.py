
import os
import json
import time
import cv2

from google import genai
from google.genai import types
from google.genai import errors


MODEL_NAME = "gemini-3.5-flash-lite"

ALLOWED_CATEGORIES = [
    "Pothole / Road Damage",
    "Garbage",
    "Drainage",
    "Streetlight",
    "Water Leakage",
    "Fire Emergency",
    "Traffic Issue",
    "Other"
]


def get_gemini_client():
    api_key = os.getenv("GEMINI_API_KEY")

    if not api_key:
        raise ValueError("GEMINI_API_KEY is missing from environment variables.")

    return genai.Client(api_key=api_key)


def validate_analysis(analysis):
    required_fields = [
        "is_civic_issue",
        "title",
        "category",
        "description"
    ]

    if not isinstance(analysis, dict):
        raise ValueError("Invalid AI response.")

    if not all(field in analysis for field in required_fields):
        raise ValueError("Gemini returned incomplete incident details.")

    if analysis["category"] not in ALLOWED_CATEGORIES:
        analysis["category"] = "Other"

    return analysis


def analyze_incident_image(image_path):
    client = get_gemini_client()

    extension = os.path.splitext(image_path)[1].lower()

    mime_types = {
        ".jpg": "image/jpeg",
        ".jpeg": "image/jpeg",
        ".png": "image/png",
        ".webp": "image/webp"
    }

    mime_type = mime_types.get(extension)

    if not mime_type:
        raise ValueError("Unsupported image format.")

    with open(image_path, "rb") as image_file:
        image_bytes = image_file.read()

    prompt = """
    Analyse this image as a civic incident reporting assistant.

    Identify visible issues such as potholes, damaged roads, garbage,
    drainage problems, water leakage, fire, smoke, fallen electric wires,
    flooding and other public infrastructure problems.

    Return ONLY valid JSON with these fields:
    {
      "is_civic_issue": true,
      "title": "Short incident title",
      "category": "Allowed category",
      "description": "Description of the visible issue"
    }

    Allowed categories:
    Pothole / Road Damage, Garbage, Drainage, Streetlight,
    Water Leakage, Fire Emergency, Traffic Issue, Other.

    Do not invent details that cannot be seen.
    If no civic issue is visible, set is_civic_issue to false.
    """

    response = client.models.generate_content(
        model=MODEL_NAME,
        contents=[
            prompt,
            types.Part.from_bytes(
                data=image_bytes,
                mime_type=mime_type
            )
        ],
        config=types.GenerateContentConfig(
            response_mime_type="application/json",
            temperature=0.2
        )
    )

    analysis = json.loads(response.text)
    return validate_analysis(analysis)


def analyze_incident_video(video_path):
    client = get_gemini_client()

    video = cv2.VideoCapture(video_path)

    if not video.isOpened():
        raise ValueError("Unable to read the uploaded video.")

    fps = video.get(cv2.CAP_PROP_FPS)
    frame_count = video.get(cv2.CAP_PROP_FRAME_COUNT)

    if fps <= 0 or frame_count <= 0:
        video.release()
        raise ValueError("Invalid or unreadable video.")

    duration = frame_count / fps

    if duration > 60:
        video.release()
        raise ValueError("Video must be 60 seconds or less.")

    # Extract up to 3 representative frames.
    sample_count = min(3, max(1, int(duration) + 1))

    frame_positions = [
        int(i * (frame_count - 1) / max(sample_count - 1, 1))
        for i in range(sample_count)
    ]

    image_parts = []

    try:
        for position in frame_positions:
            video.set(cv2.CAP_PROP_POS_FRAMES, position)

            success, frame = video.read()

            if not success:
                continue

            # Resize frames to reduce processing time.
            height, width = frame.shape[:2]
            scale = min(480 / width, 480 / height, 1)

            if scale < 1:
                frame = cv2.resize(
                    frame,
                    (int(width * scale), int(height * scale))
                )

            success, encoded = cv2.imencode(
                ".jpg",
                frame,
                [cv2.IMWRITE_JPEG_QUALITY, 60]
            )

            if success:
                image_parts.append(
                    types.Part.from_bytes(
                        data=encoded.tobytes(),
                        mime_type="image/jpeg"
                    )
                )

    finally:
        video.release()

    if not image_parts:
        raise ValueError("Could not extract frames from video.")

    prompt = """
    You are a civic incident detection assistant.

    These images are frames extracted from one video in chronological order.

    Analyse all frames together and identify visible civic problems such as:
    potholes, damaged roads, garbage, drainage, water leakage,
    fire, smoke, streetlight damage, traffic problems and flooding.

    Do not invent details that are not visible.

    Return ONLY valid JSON:
    {
      "is_civic_issue": true,
      "title": "Short incident title",
      "category": "Allowed category",
      "description": "Description of the visible issue"
    }

    Allowed categories:
    Pothole / Road Damage, Garbage, Drainage, Streetlight,
    Water Leakage, Fire Emergency, Traffic Issue, Other.

    If no civic issue is visible, set is_civic_issue to false.
    """

    # Retry temporary Gemini server errors.
    response = None

    for attempt in range(3):
        try:
            response = client.models.generate_content(
                model=MODEL_NAME,
                contents=[prompt] + image_parts,
                config=types.GenerateContentConfig(
                    response_mime_type="application/json",
                    temperature=0.2
                )
            )
            break

        except errors.ServerError:
            if attempt == 2:
                raise

            time.sleep(2 * (attempt + 1))

    if response is None or not response.text:
        raise ValueError("Gemini returned an empty response.")

    analysis = json.loads(response.text)

    return validate_analysis(analysis)
