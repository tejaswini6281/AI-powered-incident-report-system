
import "./ReportIncident.css";
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { apiRequest } from "../services/api";

import {
  MapContainer,
  TileLayer,
  CircleMarker,
  useMapEvents
} from "react-leaflet";

import "leaflet/dist/leaflet.css";


const categoryValues = {
  "Pothole / Road Damage": "pothole",
  Garbage: "garbage",
  Drainage: "drainage",
  Streetlight: "streetlight",
  "Water Leakage": "water leakage",
  "Fire Emergency": "fire",
  "Traffic Issue": "traffic",
  Other: "other",
};


// Map click handler and selected location marker.
function LocationPicker({ onSelect, position }) {

  useMapEvents({
    click(e) {
      onSelect(e.latlng.lat, e.latlng.lng);
    }
  });

  return position ? (
    <CircleMarker
      center={position}
      radius={9}
      pathOptions={{
        color: "#ffffff",
        fillColor: "#6846d8",
        fillOpacity: 1,
        weight: 3
      }}
    />
  ) : null;
}


export default function ReportIncident() {

  const navigate = useNavigate();

  const [form, setForm] = useState({
    title: "",
    description: "",
    category: "pothole",
    latitude: "",
    longitude: "",
  });

  const [media, setMedia] = useState(null);
  const [message, setMessage] = useState("");

  const [loading, setLoading] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);

  const [locationLoading, setLocationLoading] = useState(false);
  const [locationAccuracy, setLocationAccuracy] = useState(null);

  // Initial map location: Kapra, Hyderabad.
  const [mapCenter, setMapCenter] = useState([
    17.4900,
    78.5600
  ]);


  // -----------------------------------------
  // MANUAL MAP LOCATION SELECTION
  // -----------------------------------------

  const selectMapLocation = (latitude, longitude) => {

    setForm((prev) => ({
      ...prev,
      latitude: String(latitude),
      longitude: String(longitude)
    }));

    setLocationAccuracy(null);

    setMessage(
      "Incident location selected successfully from the map."
    );
  };


  // -----------------------------------------
  // IMAGE AND VIDEO UPLOAD + AI ANALYSIS
  // -----------------------------------------

  const handleMediaChange = async (e) => {

    const file = e.target.files?.[0] || null;

    setMedia(file);
    setMessage("");

    if (!file) return;

    const isImage = file.type.startsWith("image/");
    const isVideo = file.type.startsWith("video/");

    if (!isImage && !isVideo) {

      setMessage("Please select a valid image or video.");
      setMedia(null);
      e.target.value = "";

      return;
    }

    const maxSize = isImage
      ? 10 * 1024 * 1024
      : 50 * 1024 * 1024;

    if (file.size > maxSize) {

      setMessage(
        isImage
          ? "Please select an image smaller than 10 MB."
          : "Please select a video smaller than 50 MB."
      );

      setMedia(null);
      e.target.value = "";

      return;
    }


    // Validate video duration.
    if (isVideo) {

      const videoUrl = URL.createObjectURL(file);

      const videoElement = document.createElement("video");

      videoElement.preload = "metadata";
      videoElement.src = videoUrl;

      const durationValid = await new Promise((resolve) => {

        videoElement.onloadedmetadata = () => {
          resolve(videoElement.duration <= 60);
        };

        videoElement.onerror = () => resolve(false);

      });

      URL.revokeObjectURL(videoUrl);

      if (!durationValid) {

        setMessage(
          "Please select a valid video of 60 seconds or less."
        );

        setMedia(null);
        e.target.value = "";

        return;
      }
    }


    // Send image or video to AI analysis endpoint.
    setAnalyzing(true);

    setMessage(
      isImage
        ? "Gemini AI is analysing your incident image..."
        : "Gemini AI is analysing your incident video. This may take a little longer..."
    );

    try {

      const data = new FormData();

      data.append("media", file);

      const result = await apiRequest("/incidents/analyze", {
        method: "POST",
        body: data,
      });


      if (!result.analysis?.is_civic_issue) {

        setMessage(
          result.message ||
          "No clear civic issue identified. Please enter the details manually."
        );

        return;
      }

      const analysis = result.analysis;

      const detectedCategory =
        categoryValues[analysis.category] || "other";


      setForm((prev) => ({
        ...prev,
        title: analysis.title || prev.title,
        category: detectedCategory,
        description: analysis.description || prev.description,
      }));


      setMessage(
        `AI ${isImage ? "image" : "video"} analysis completed successfully! Please review the generated incident details.`
      );

    } catch (error) {

      setMessage(
        error.message ||
        "AI analysis failed. You can enter the incident details manually."
      );

    } finally {

      setAnalyzing(false);

    }
  };


  // -----------------------------------------
  // GET CURRENT GPS LOCATION
  // -----------------------------------------

  const getLocation = () => {

    setMessage("");
    setLocationLoading(true);
    setLocationAccuracy(null);

    if (!navigator.geolocation) {

      setMessage(
        "Your browser does not support GPS location."
      );

      setLocationLoading(false);

      return;
    }


    navigator.geolocation.getCurrentPosition(

      (position) => {

        const latitude = position.coords.latitude;
        const longitude = position.coords.longitude;

        setForm((prev) => ({
          ...prev,
          latitude: String(latitude),
          longitude: String(longitude),
        }));

        setMapCenter([latitude, longitude]);

        setLocationAccuracy(
          position.coords.accuracy
        );

        setMessage(
          "Your current GPS location was captured successfully."
        );

        setLocationLoading(false);

      },


      (error) => {

        let errorMessage =
          "Unable to identify your location.";

        if (error.code === error.PERMISSION_DENIED) {

          errorMessage =
            "Location permission denied. Please allow location access in your browser.";

        } else if (
          error.code === error.POSITION_UNAVAILABLE
        ) {

          errorMessage =
            "Your current location is unavailable. Please check your device GPS.";

        } else if (error.code === error.TIMEOUT) {

          errorMessage =
            "Location request timed out. Please try again.";

        }

        setMessage(errorMessage);
        setLocationLoading(false);

      },

      {
        enableHighAccuracy: true,
        timeout: 20000,
        maximumAge: 0,
      }

    );
  };


  // -----------------------------------------
  // SUBMIT INCIDENT
  // -----------------------------------------

  const handleSubmit = async (e) => {

    e.preventDefault();

    setMessage("");

    if (analyzing) {

      setMessage(
        "Please wait until AI analysis is complete."
      );

      return;
    }

    if (!form.title.trim()) {

      setMessage("Please enter an incident title.");

      return;
    }

    if (!form.description.trim()) {

      setMessage(
        "Please enter an incident description."
      );

      return;
    }

    if (!form.latitude || !form.longitude) {

      setMessage(
        "Please share your current location or select a location on the map."
      );

      return;
    }


    setLoading(true);

    try {

      const data = new FormData();

      data.append("title", form.title.trim());
      data.append("description", form.description.trim());
      data.append("category", form.category);

      data.append("latitude", form.latitude);
      data.append("longitude", form.longitude);

      if (media) {
        data.append("media", media);
      }


      const result = await apiRequest("/incidents/", {
        method: "POST",
        body: data,
      });


      // Prepare success message.
      const successMessage =
        `Incident reported successfully! ID: ${result.incident_id}. Priority: ${result.priority}. Ward: ${result.ward_name || "Not identified"}.`;


      // Reset form after successful submission.
      setForm({
        title: "",
        description: "",
        category: "pothole",
        latitude: "",
        longitude: "",
      });

      setMedia(null);
      setLocationAccuracy(null);

      setMapCenter([
        17.4900,
        78.5600
      ]);

      const fileInput =
        document.getElementById("incident-media");

      if (fileInput) {
        fileInput.value = "";
      }


      // Navigate to Citizen Dashboard.
      navigate("/citizen", {
        state: {
          successMessage
        }
      });

    } catch (error) {

      setMessage(error.message);

    } finally {

      setLoading(false);

    }
  };


  // -----------------------------------------
  // FRONTEND UI
  // -----------------------------------------

  return (

    <div className="form-page">

      <div className="form-card">

        <h2>Report an Incident</h2>

        <p>
          Help us make your community safer.
        </p>


        <form onSubmit={handleSubmit}>


          {/* MEDIA UPLOAD */}

          <label>Upload Photo or Video</label>

          <input
            id="incident-media"
            type="file"
            accept="image/jpeg,image/png,image/webp,video/mp4,video/quicktime"
            capture="environment"
            onChange={handleMediaChange}
            disabled={analyzing || loading}
          />


          {media && (

            <p className="location-details">
              Selected file: {media.name}
            </p>

          )}


          {analyzing && (

            <div className="location-details">
              AI is analysing your media. Please wait...
            </div>

          )}


          {/* INCIDENT TITLE */}

          <label>Incident Title</label>

          <input
            value={form.title}
            onChange={(e) =>
              setForm({
                ...form,
                title: e.target.value
              })
            }
            placeholder="AI will generate a title, or enter one manually"
            required
          />


          {/* CATEGORY */}

          <label>Category</label>

          <select
            value={form.category}
            onChange={(e) =>
              setForm({
                ...form,
                category: e.target.value
              })
            }
          >

            <option value="pothole">
              Pothole / Road Damage
            </option>

            <option value="garbage">
              Garbage
            </option>

            <option value="drainage">
              Drainage
            </option>

            <option value="streetlight">
              Streetlight
            </option>

            <option value="water leakage">
              Water Leakage
            </option>

            <option value="fire">
              Fire Emergency
            </option>

            <option value="traffic">
              Traffic Issue
            </option>

            <option value="other">
              Other
            </option>

          </select>


          {/* DESCRIPTION */}

          <label>Incident Description</label>

          <textarea
            value={form.description}
            onChange={(e) =>
              setForm({
                ...form,
                description: e.target.value
              })
            }
            placeholder="AI will generate a description, or enter the details manually..."
            required
          />


          {/* LOCATION */}

          <label>Incident Location</label>

          <p className="location-details">
          </p>


          <button
            type="button"
            onClick={getLocation}
            disabled={locationLoading || loading}
          >

            {locationLoading
              ? "Detecting Location..."
              : "Share Current Location"}

          </button>


          <p className="location-details">
          </p>


          {/* INTERACTIVE MAP */}

          <div className="incident-map">

            <MapContainer
              center={mapCenter}
              zoom={13}
              scrollWheelZoom={true}
              style={{
                height: "350px",
                width: "100%"
              }}
            >

              <TileLayer
                attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
                url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
              />

              <LocationPicker
                onSelect={selectMapLocation}
                position={
                  form.latitude && form.longitude
                    ? [
                        Number(form.latitude),
                        Number(form.longitude)
                      ]
                    : null
                }
              />

            </MapContainer>

          </div>


          {/* SELECTED COORDINATES */}

          {form.latitude && form.longitude && (

            <div className="location-details">

              <p>
                <strong>Selected incident location</strong>
              </p>

              <p>
                Latitude: {form.latitude}
              </p>

              <p>
                Longitude: {form.longitude}
              </p>

              {locationAccuracy !== null && (

                <p>
                  GPS accuracy: approximately{" "}
                  {Math.round(locationAccuracy)} metres
                </p>

              )}

            </div>

          )}


          {/* SUBMIT */}

          <button
            type="submit"
            disabled={
              loading ||
              analyzing ||
              locationLoading
            }
          >

            {loading
              ? "Submitting..."
              : "Submit Incident"}

          </button>


        </form>


        {message && (

          <p role="status">
            {message}
          </p>

        )}

      </div>

    </div>

  );

}
