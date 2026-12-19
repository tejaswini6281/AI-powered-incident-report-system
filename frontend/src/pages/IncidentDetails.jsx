
import { useEffect, useState } from "react";
import { useParams, Link } from "react-router-dom";
import {
  ArrowLeft,
  MapPin,
  Clock,
  CheckCircle2,
  Circle,
  Building2,
  AlertTriangle,
  FileText,
  Image as ImageIcon,
  Video,
  ExternalLink,
  Star,
  ShieldCheck,
  RotateCcw,
  Send
} from "lucide-react";
import { apiRequest } from "../services/api";
import API_BASE_URL from "../services/api";

const stages = [
  {
    status: "reported",
    label: "Report Submitted",
    description: "Your incident has been successfully submitted."
  },
  {
    status: "assigned",
    label: "Department Assigned",
    description: "Your report has been forwarded to the responsible department."
  },
  {
    status: "accepted",
    label: "Department Accepted",
    description: "The department has acknowledged your report."
  },
  {
    status: "in_progress",
    label: "Work In Progress",
    description: "The department has started working on the issue."
  },
  {
    status: "resolved_pending_confirmation",
    label: "Awaiting Your Confirmation",
    description: "The officer has submitted resolution evidence. Please review it."
  },
  {
    status: "reopened",
    label: "Incident Reopened",
    description: "The issue has been reported as unresolved and sent back for review."
  },
  {
    status: "closed",
    label: "Incident Closed",
    description: "You confirmed the resolution and closed this incident."
  }
];

function formatDate(date) {
  if (!date) return "Date unavailable";
  return new Date(date).toLocaleString();
}

function getStatusLabel(status) {
  return (status || "reported").replaceAll("_", " ");
}

export default function IncidentDetails() {
  const { incidentId } = useParams();

  const [incident, setIncident] = useState(null);
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [mediaUrl, setMediaUrl] = useState("");
  const [mediaError, setMediaError] = useState("");

  const [resolution, setResolution] = useState(null);
  const [resolutionPhotoUrl, setResolutionPhotoUrl] = useState("");
  const [resolutionPhotoError, setResolutionPhotoError] = useState("");

  const [rating, setRating] = useState(0);
  const [feedback, setFeedback] = useState("");
  const [isResolved, setIsResolved] = useState(true);
  const [reopenReason, setReopenReason] = useState("");
  const [feedbackPhoto, setFeedbackPhoto] = useState(null);
  const [submittingFeedback, setSubmittingFeedback] = useState(false);
  const [feedbackMessage, setFeedbackMessage] = useState("");
  const [feedbackError, setFeedbackError] = useState("");

  const [selectedRating, setSelectedRating] = useState(0);

  const apiBase = API_BASE_URL.replace(/\/$/, "");

  const fetchTracking = async () => {
    const data = await apiRequest(`/incidents/${incidentId}/tracking`);
    setIncident(data.incident);
    setHistory(data.history || []);
  };

  // Fetch incident tracking information.
  useEffect(() => {
    let cancelled = false;

    const loadTracking = async () => {
      setLoading(true);
      setError("");

      try {
        const data = await apiRequest(
          `/incidents/${incidentId}/tracking`
        );

        if (!cancelled) {
          setIncident(data.incident);
          setHistory(data.history || []);
        }
      } catch (err) {
        if (!cancelled) setError(err.message || "Unable to load this report.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    loadTracking();

    return () => {
      cancelled = true;
    };
  }, [incidentId]);

  // Fetch the citizen's original uploaded evidence.
  useEffect(() => {
    if (!incident?.image_path) {
      setMediaUrl("");
      setMediaError("");
      return;
    }

    let objectUrl = null;
    let cancelled = false;

    const fetchMedia = async () => {
      try {
        setMediaError("");

        const token = localStorage.getItem("civexa_token");

        const response = await fetch(
          `${apiBase}/incidents/${incidentId}/media`,
          {
            headers: {
              Authorization: `Bearer ${token}`
            }
          }
        );

        if (!response.ok) {
          throw new Error("Unable to load uploaded evidence.");
        }

        const blob = await response.blob();

        if (cancelled) return;

        objectUrl = URL.createObjectURL(blob);
        setMediaUrl(objectUrl);
      } catch (err) {
        if (!cancelled) setMediaError(err.message);
      }
    };

    fetchMedia();

    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [incident?.image_path, incidentId, apiBase]);

  // Fetch resolution information submitted by the officer.
  useEffect(() => {
    let cancelled = false;

    const fetchResolution = async () => {
      try {
        const data = await apiRequest(
          `/incidents/${incidentId}/resolution`
        );

        if (!cancelled) {
          setResolution(data.resolution || data);
        }
      } catch {
        if (!cancelled) setResolution(null);
      }
    };

    fetchResolution();

    return () => {
      cancelled = true;
    };
  }, [incidentId, incident?.status]);

  // Securely load the officer's resolution photograph.
  useEffect(() => {
    if (!resolution) {
      setResolutionPhotoUrl("");
      return;
    }

    let objectUrl = null;
    let cancelled = false;

    const fetchResolutionPhoto = async () => {
      try {
        setResolutionPhotoError("");

        const token = localStorage.getItem("civexa_token");

        const response = await fetch(
          `${apiBase}/incidents/${incidentId}/resolution-media`,
          {
            headers: {
              Authorization: `Bearer ${token}`
            }
          }
        );

        if (!response.ok) {
          throw new Error("Unable to load resolution evidence.");
        }

        const blob = await response.blob();

        if (cancelled) return;

        objectUrl = URL.createObjectURL(blob);
        setResolutionPhotoUrl(objectUrl);
      } catch (err) {
        if (!cancelled) setResolutionPhotoError(err.message);
      }
    };

    fetchResolutionPhoto();

    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [resolution, incidentId, apiBase]);

  const handleFeedbackSubmit = async (event) => {
    event.preventDefault();

    setFeedbackError("");
    setFeedbackMessage("");

    if (isResolved && rating < 1) {
      setFeedbackError("Please select a rating before confirming.");
      return;
    }

    if (!isResolved && !reopenReason.trim()) {
      setFeedbackError("Please explain why the issue is not resolved.");
      return;
    }

    try {
      setSubmittingFeedback(true);

      const formData = new FormData();
      formData.append("is_resolved", String(isResolved));

      if (isResolved) {
        formData.append("rating", String(rating));
        formData.append("feedback", feedback.trim());
      } else {
        formData.append("reopen_reason", reopenReason.trim());

        if (feedbackPhoto) {
          formData.append("evidence_photo", feedbackPhoto);
        }
      }

      const token = localStorage.getItem("civexa_token");

      const response = await fetch(
        `${apiBase}/incidents/${incidentId}/feedback`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`
          },
          body: formData
        }
      );

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(data.message || data.error || "Unable to submit your response.");
      }

      setFeedbackMessage(
        isResolved
          ? "Thank you! You confirmed the resolution and closed this incident."
          : "Your incident has been reopened. The responsible team has been notified."
      );

      setFeedback("");
      setRating(0);
      setSelectedRating(0);
      setReopenReason("");
      setFeedbackPhoto(null);

      await fetchTracking();
    } catch (err) {
      setFeedbackError(err.message || "Something went wrong. Please try again.");
    } finally {
      setSubmittingFeedback(false);
    }
  };

  if (loading) {
    return <div className="details-page">Loading report...</div>;
  }

  if (error) {
    return (
      <div className="details-page">
        <p>{error}</p>
        <Link to="/citizen" className="details-back">
          <ArrowLeft size={18} /> Back to Dashboard
        </Link>
      </div>
    );
  }

  if (!incident) {
    return <div className="details-page">Report not found.</div>;
  }

  const currentStatus = incident.status || "reported";

  const currentIndex = stages.findIndex(
    (stage) => stage.status === currentStatus
  );

  const isRejected = currentStatus === "rejected";
  const isPendingConfirmation =
    currentStatus === "resolved_pending_confirmation";

  const hasLocation =
    incident.latitude != null &&
    incident.longitude != null &&
    incident.latitude !== "" &&
    incident.longitude !== "";

  const isVideo = /\.(mp4|mov)$/i.test(incident.image_path || "");

  const mapsUrl = hasLocation
    ? `https://www.google.com/maps?q=${encodeURIComponent(
        `${incident.latitude},${incident.longitude}`
      )}`
    : null;

  const resolutionRemarks =
    resolution?.remarks || resolution?.resolution_remarks || "";

  const resolutionDate =
    resolution?.created_at || resolution?.resolved_at;

  const officerName =
    resolution?.officer_name || resolution?.officer?.name || "Assigned officer";

  return (
    <div className="details-page">
      <Link to="/citizen" className="details-back">
        <ArrowLeft size={18} /> Back to Dashboard
      </Link>

      {/* PAGE HEADER */}
      <div className="details-header">
        <div>
          <span className="details-eyebrow">
            CIVEXA / INCIDENT TRACKING
          </span>
          <h1>{incident.title}</h1>
          <p>Incident Report #{incidentId}</p>
        </div>

        <span className={`details-status ${currentStatus}`}>
          {getStatusLabel(currentStatus)}
        </span>
      </div>

      {/* CURRENT UPDATE */}
      <section className="details-card current-update">
        <div className="update-icon">
          {isRejected ? (
            <AlertTriangle size={25} />
          ) : currentStatus === "reopened" ? (
            <RotateCcw size={25} />
          ) : (
            <CheckCircle2 size={25} />
          )}
        </div>

        <div>
          <span className="details-section-label">CURRENT STATUS</span>
          <h2>
            {isRejected
              ? "Report Rejected"
              : stages[currentIndex]?.label || "Report Submitted"}
          </h2>
          <p>
            {isRejected
              ? "This report has been rejected by the responsible authority."
              : stages[currentIndex]?.description || stages[0].description}
          </p>
        </div>
      </section>

      {/* CITIZEN ACTION REQUIRED */}
      {isPendingConfirmation && (
        <section className="details-card confirmation-notice">
          <div className="confirmation-notice-icon">
            <ShieldCheck size={25} />
          </div>
          <div>
            <h2>Action Required: Review the Resolution</h2>
            <p>
              The officer has marked your incident as resolved and uploaded
              evidence. Please review the photograph below and confirm whether
              the issue has actually been fixed.
            </p>
          </div>
        </section>
      )}

      {/* PROGRESS TRACKER */}
      <section className="details-card">
        <div className="section-heading">
          <div>
            <span className="details-section-label">TRACKING</span>
            <h2>Report Progress</h2>
          </div>

          <span className="stage-count">
            {isRejected
              ? "Rejected"
              : `${Math.max(currentIndex + 1, 1)} of ${stages.length} stages`}
          </span>
        </div>

        {isRejected && (
          <div className="rejected-notice">
            <AlertTriangle size={19} />
            <div>
              <strong>Report rejected</strong>
              <p>Check the update history below for the reason provided.</p>
            </div>
          </div>
        )}

        <div className="visual-progress">
          {stages.map((stage, index) => {
            const completed =
              !isRejected && currentIndex >= 0 && index < currentIndex;
            const active = !isRejected && index === currentIndex;
            const upcoming = isRejected || currentIndex < 0 || index > currentIndex;

            return (
              <div
                className={`visual-stage ${completed ? "completed" : ""} ${active ? "active" : ""} ${upcoming ? "upcoming" : ""}`}
                key={stage.status}
              >
                <div className="stage-marker">
                  {completed ? (
                    <CheckCircle2 size={21} />
                  ) : active ? (
                    <span className="active-stage-dot" />
                  ) : (
                    <Circle size={21} />
                  )}
                </div>

                <div className="stage-content">
                  <strong>{stage.label}</strong>
                  <p>{stage.description}</p>
                  {active && (
                    <span className="stage-current-label">
                      CURRENT STAGE
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* INCIDENT INFORMATION */}
      <section className="details-card">
        <div className="section-heading">
          <div>
            <span className="details-section-label">REPORT INFORMATION</span>
            <h2>Incident Details</h2>
          </div>
          <FileText size={23} />
        </div>

        <div className="details-info-grid">
          <div className="info-item">
            <span>Category</span>
            <strong>{incident.category}</strong>
          </div>

          <div className="info-item">
            <span>Priority</span>
            <strong className={`priority-value ${incident.priority}`}>
              {incident.priority}
            </strong>
          </div>

          <div className="info-item">
            <span>Responsible Department</span>
            <strong>
              <Building2 size={16} />
              {incident.department_name || "Not assigned yet"}
            </strong>
          </div>

          <div className="info-item">
            <span>Date Submitted</span>
            <strong>
              <Clock size={16} />
              {formatDate(incident.created_at)}
            </strong>
          </div>
        </div>

        <div className="incident-description">
          <span>Description</span>
          <p>{incident.description || "No description provided."}</p>
        </div>

        <div className="incident-location">
          <span>
            <MapPin size={17} />
            Reported Location
          </span>

          {hasLocation ? (
            <>
              <p>
                {incident.latitude}, {incident.longitude}
              </p>

              <a
                href={mapsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="maps-link"
              >
                <MapPin size={17} />
                Open in Google Maps
                <ExternalLink size={15} />
              </a>
            </>
          ) : (
            <p>Location not available</p>
          )}
        </div>
      </section>

      {/* ORIGINAL UPLOADED EVIDENCE */}
      <section className="details-card evidence-card">
        <div className="section-heading">
          <div>
            <span className="details-section-label">ORIGINAL ATTACHMENT</span>
            <h2>Reported Evidence</h2>
          </div>

          {isVideo ? <Video size={23} /> : <ImageIcon size={23} />}
        </div>

        {!incident.image_path ? (
          <p className="no-updates">
            No photo or video was uploaded with this report.
          </p>
        ) : mediaError ? (
          <p className="media-error">{mediaError}</p>
        ) : !mediaUrl ? (
          <p className="no-updates">Loading uploaded evidence...</p>
        ) : isVideo ? (
          <video
            className="incident-media"
            src={mediaUrl}
            controls
            playsInline
          >
            Your browser does not support video playback.
          </video>
        ) : (
          <img
            className="incident-media"
            src={mediaUrl}
            alt="Original incident evidence"
          />
        )}
      </section>

      {/* OFFICER RESOLUTION EVIDENCE */}
      {resolution && (
        <section className="details-card resolution-card">
          <div className="section-heading">
            <div>
              <span className="details-section-label">OFFICER SUBMITTED EVIDENCE</span>
              <h2>Resolution Verification</h2>
            </div>
            <ShieldCheck size={24} />
          </div>

          <div className="resolution-meta">
            <div>
              <span>Resolved by</span>
              <strong>{officerName}</strong>
            </div>

            <div>
              <span>Submitted on</span>
              <strong>{formatDate(resolutionDate)}</strong>
            </div>
          </div>

          <div className="resolution-remarks">
            <span>Officer's Resolution Remarks</span>
            <p>{resolutionRemarks || "No resolution remarks provided."}</p>
          </div>

          <div className="resolution-photo-heading">
            <ImageIcon size={18} />
            <strong>After-resolution photograph</strong>
          </div>

          {resolutionPhotoError ? (
            <p className="media-error">{resolutionPhotoError}</p>
          ) : !resolutionPhotoUrl ? (
            <p className="no-updates">Loading resolution photograph...</p>
          ) : (
            <img
              className="incident-media resolution-photo"
              src={resolutionPhotoUrl}
              alt="Officer uploaded resolution evidence"
            />
          )}

          {isPendingConfirmation && (
            <p className="resolution-help">
              Compare this photograph with your original report evidence.
              You can confirm the work or reopen the incident if the problem
              remains unresolved.
            </p>
          )}
        </section>
      )}

      {/* CITIZEN CONFIRMATION AND FEEDBACK */}
      {isPendingConfirmation && (
        <section className="details-card citizen-feedback-card">
          <div className="section-heading">
            <div>
              <span className="details-section-label">YOUR FEEDBACK</span>
              <h2>Was the Issue Resolved?</h2>
            </div>
            <Star size={23} />
          </div>

          {feedbackMessage && (
            <div className="feedback-success">
              <CheckCircle2 size={19} />
              {feedbackMessage}
            </div>
          )}

          {feedbackError && (
            <div className="feedback-error">
              <AlertTriangle size={19} />
              {feedbackError}
            </div>
          )}

          <form onSubmit={handleFeedbackSubmit}>
            <div className="resolution-choice">
              <button
                type="button"
                className={`choice-button ${isResolved ? "selected" : ""}`}
                onClick={() => {
                  setIsResolved(true);
                  setFeedbackError("");
                }}
              >
                <CheckCircle2 size={19} />
                Yes, resolved
              </button>

              <button
                type="button"
                className={`choice-button ${!isResolved ? "selected unresolved" : ""}`}
                onClick={() => {
                  setIsResolved(false);
                  setFeedbackError("");
                }}
              >
                <AlertTriangle size={19} />
                No, not resolved
              </button>
            </div>

            {isResolved ? (
              <>
                <div className="rating-section">
                  <label>Rate the resolution *</label>
                  <div className="rating-stars">
                    {[1, 2, 3, 4, 5].map((value) => (
                      <button
                        type="button"
                        key={value}
                        className={`star-button ${value <= (selectedRating || rating) ? "active" : ""}`}
                        onMouseEnter={() => setSelectedRating(value)}
                        onMouseLeave={() => setSelectedRating(0)}
                        onClick={() => setRating(value)}
                        aria-label={`Rate ${value} out of 5`}
                      >
                        <Star size={29} fill={value <= (selectedRating || rating) ? "currentColor" : "none"} />
                      </button>
                    ))}
                    <span>{rating ? `${rating}/5` : "Select a rating"}</span>
                  </div>
                </div>

                <div className="feedback-field">
                  <label htmlFor="citizen-feedback">
                    Additional comments (optional)
                  </label>
                  <textarea
                    id="citizen-feedback"
                    rows="4"
                    value={feedback}
                    onChange={(e) => setFeedback(e.target.value)}
                    placeholder="Share your experience with the resolution..."
                  />
                </div>
              </>
            ) : (
              <>
                <div className="feedback-field">
                  <label htmlFor="reopen-reason">
                    Why is the issue not resolved? *
                  </label>
                  <textarea
                    id="reopen-reason"
                    rows="4"
                    value={reopenReason}
                    onChange={(e) => setReopenReason(e.target.value)}
                    placeholder="Explain what is still wrong or what work remains..."
                    required
                  />
                </div>

                <div className="feedback-field">
                  <label htmlFor="feedback-photo">
                    Supporting photograph (optional)
                  </label>
                  <input
                    id="feedback-photo"
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={(e) =>
                      setFeedbackPhoto(e.target.files?.[0] || null)
                    }
                  />
                  <small>
                    Upload a photograph showing why the issue is still unresolved.
                  </small>
                </div>
              </>
            )}

            <button
              type="submit"
              className={`feedback-submit ${!isResolved ? "reopen-submit" : ""}`}
              disabled={submittingFeedback}
            >
              {submittingFeedback ? (
                "Submitting..."
              ) : isResolved ? (
                <>
                  <CheckCircle2 size={18} />
                  Confirm Resolution
                </>
              ) : (
                <>
                  <RotateCcw size={18} />
                  Reopen Incident
                </>
              )}
            </button>
          </form>
        </section>
      )}

      {/* ALREADY CLOSED / REOPENED NOTICE */}
      {currentStatus === "closed" && (
        <section className="details-card final-status-notice">
          <CheckCircle2 size={23} />
          <div>
            <h2>Resolution Confirmed</h2>
            <p>You confirmed that this issue was resolved. This incident is now closed.</p>
          </div>
        </section>
      )}

      {currentStatus === "reopened" && (
        <section className="details-card reopened-status-notice">
          <RotateCcw size={23} />
          <div>
            <h2>Incident Reopened</h2>
            <p>
              Your report has been reopened because the issue was not resolved.
              The responsible team has been notified.
            </p>
          </div>
        </section>
      )}

      {/* DEPARTMENT UPDATE HISTORY */}
      <section className="details-card">
        <div className="section-heading">
          <div>
            <span className="details-section-label">ACTIVITY LOG</span>
            <h2>Department Updates</h2>
          </div>
          <Clock size={22} />
        </div>

        {history.length === 0 ? (
          <p className="no-updates">
            No department updates have been recorded yet.
          </p>
        ) : (
          <div className="progress-list">
            {[...history].reverse().map((item, index) => (
              <div className="progress-item" key={item.id || index}>
                <span className="progress-dot" />

                <div className="progress-item-content">
                  <strong>{getStatusLabel(item.status)}</strong>
                  <p>{item.remarks || "Status updated."}</p>
                  <small>{formatDate(item.created_at)}</small>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <footer className="details-footer">
        Civexa · Building better communities through technology.
      </footer>
    </div>
  );
}
