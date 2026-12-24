
import "./OfficerDashboard.css";
import { useEffect, useState } from "react";
import { apiRequest } from "../services/api";
import { useAuth } from "../context/AuthContext";

export default function OfficerDashboard() {
  const { user, logout } = useAuth();

  const [incidents, setIncidents] = useState([]);
  const [officerInfo, setOfficerInfo] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [showNotifications, setShowNotifications] = useState(false);

  // Resolution form state
  const [resolutionIncidentId, setResolutionIncidentId] = useState(null);
  const [resolutionPhoto, setResolutionPhoto] = useState(null);
  const [resolutionRemarks, setResolutionRemarks] = useState("");
  const [resolutionSubmitting, setResolutionSubmitting] = useState(false);
  const [resolutionError, setResolutionError] = useState("");

  // Categories where photo is optional and remarks are mandatory
  const requiresRemarksOnly = (category) => {
    const normalized = (category || "")
      .toLowerCase()
      .trim()
      .replace(/[_-]/g, " ");

    return [
      "physical abuse",
      "violence",
      "domestic violence",
      "harassment",
    ].includes(normalized);
  };

  const loadIncidents = async () => {
    try {
      setLoading(true);
      setError("");

      const data = await apiRequest("/officer/incidents/");

      setOfficerInfo(data.officer || null);
      setIncidents(data.incidents || []);
    } catch (err) {
      setError(err.message || "Unable to load incidents.");
    } finally {
      setLoading(false);
    }
  };

  const loadNotifications = async () => {
    try {
      const data = await apiRequest("/notifications/");

      setNotifications(data.notifications || []);
      setUnreadCount(data.unread_count || 0);
    } catch (err) {
      console.error("Unable to load notifications:", err);
    }
  };

  useEffect(() => {
    loadIncidents();
    loadNotifications();

    const interval = setInterval(() => {
      loadNotifications();
    }, 30000);

    return () => clearInterval(interval);
  }, []);

  const markAsRead = async (notificationId) => {
    try {
      await apiRequest(`/notifications/${notificationId}/read`, {
        method: "PATCH",
      });

      await loadNotifications();
    } catch (err) {
      alert(err.message || "Unable to update notification.");
    }
  };

  const markAllAsRead = async () => {
    try {
      await apiRequest("/notifications/read-all", {
        method: "PATCH",
      });

      await loadNotifications();
    } catch (err) {
      alert(err.message || "Unable to update notifications.");
    }
  };

  // Accept Incident and Start Work
  const updateStatus = async (incidentId, status) => {
    const remarks = window.prompt("Enter work progress remarks:");

    if (remarks === null) return;

    if (!remarks.trim()) {
      alert("Please enter remarks.");
      return;
    }

    try {
      await apiRequest(`/officer/incidents/${incidentId}/status`, {
        method: "PATCH",
        body: JSON.stringify({ status, remarks }),
      });

      alert("Incident status updated successfully!");

      await loadIncidents();
      await loadNotifications();
    } catch (err) {
      alert(err.message || "Unable to update incident status.");
    }
  };

  // Open resolution form
  const openResolutionForm = (incidentId) => {
    setResolutionIncidentId(incidentId);
    setResolutionPhoto(null);
    setResolutionRemarks("");
    setResolutionError("");
  };

  // Close resolution form
  const closeResolutionForm = () => {
    if (resolutionSubmitting) return;

    setResolutionIncidentId(null);
    setResolutionPhoto(null);
    setResolutionRemarks("");
    setResolutionError("");
  };

  // Submit resolution evidence
  const submitResolution = async (event, incidentId) => {
    event.preventDefault();
    setResolutionError("");

    const incident = incidents.find(
      (item) => item.id === incidentId
    );

    const remarksOnly = requiresRemarksOnly(incident?.category);

    // Sensitive-category incidents require remarks.
    if (remarksOnly && !resolutionRemarks.trim()) {
      setResolutionError(
        "Remarks are mandatory for this incident category."
      );
      return;
    }

    // All other incidents require a resolution photo.
    if (!remarksOnly && !resolutionPhoto) {
      setResolutionError("Please upload a resolution photo.");
      return;
    }

    // Validate photo if one has been selected.
    if (resolutionPhoto) {
      const allowedExtensions = ["jpg", "jpeg", "png", "webp"];

      const extension = resolutionPhoto.name
        .split(".")
        .pop()
        .toLowerCase();

      if (!allowedExtensions.includes(extension)) {
        setResolutionError(
          "Only JPG, JPEG, PNG and WEBP images are allowed."
        );
        return;
      }
    }

    try {
      setResolutionSubmitting(true);

      const formData = new FormData();

      if (resolutionPhoto) {
        formData.append("resolution_photo", resolutionPhoto);
      }

      if (resolutionRemarks.trim()) {
        formData.append("remarks", resolutionRemarks.trim());
      }

      const response = await apiRequest(
        `/officer/incidents/${incidentId}/resolve`,
        {
          method: "POST",
          body: formData,
        }
      );

      alert(
        response.message ||
          "Resolution submitted successfully. Waiting for citizen confirmation."
      );

      setResolutionIncidentId(null);
      setResolutionPhoto(null);
      setResolutionRemarks("");

      await loadIncidents();
      await loadNotifications();
    } catch (err) {
      setResolutionError(
        err.message || "Unable to submit resolution."
      );
    } finally {
      setResolutionSubmitting(false);
    }
  };

  // Dashboard statistics
  const assignedCount = incidents.filter(
    (i) => i.status === "assigned"
  ).length;

  const acceptedCount = incidents.filter(
    (i) => i.status === "accepted"
  ).length;

  const progressCount = incidents.filter(
    (i) => i.status === "in_progress"
  ).length;

  const resolvedCount = incidents.filter(
    (i) =>
      [
        "resolved_pending_confirmation",
        "resolved",
        "closed",
      ].includes(i.status)
  ).length;

  return (
    <div className="officer-page">

      {/* Header */}
      <header className="officer-header">
        <h1>CIVEXA OFFICER</h1>

        <div className="officer-user">

          {/* Notifications */}
          <div className="officer-notification-wrapper">
            <button
              className="officer-notification-btn"
              onClick={() => setShowNotifications(!showNotifications)}
              aria-label="Notifications"
            >
              ðŸ””

              {unreadCount > 0 && (
                <span className="officer-notification-count">
                  {unreadCount > 99 ? "99+" : unreadCount}
                </span>
              )}
            </button>

            {showNotifications && (
              <div className="officer-notification-dropdown">

                <div className="officer-notification-heading">
                  <h3>Notifications</h3>

                  {unreadCount > 0 && (
                    <button onClick={markAllAsRead}>
                      Mark all as read
                    </button>
                  )}
                </div>

                {notifications.length === 0 ? (
                  <p className="officer-no-notifications">
                    No notifications yet.
                  </p>
                ) : (
                  <div className="officer-notification-list">
                    {notifications.map((notification) => (
                      <div
                        key={notification.id}
                        className={`officer-notification-item ${
                          !notification.is_read ? "unread" : ""
                        }`}
                      >
                        <p>{notification.message}</p>

                        <div className="officer-notification-footer">
                          <small>
                            {notification.created_at
                              ? new Date(
                                  notification.created_at
                                ).toLocaleString()
                              : ""}
                          </small>

                          {!notification.is_read && (
                            <button
                              onClick={() =>
                                markAsRead(notification.id)
                              }
                            >
                              Mark as read
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          <span>{user?.name}</span>

          <button onClick={logout}>
            Logout
          </button>
        </div>
      </header>

      <main className="officer-content">

        <h2>Government Department Dashboard</h2>

        <p className="officer-subtitle">
          Manage incidents assigned specifically to your department and ward.
        </p>

        {/* Jurisdiction */}
        <div className="officer-incident-card">
          <h3>Your Geographical Jurisdiction</h3>

          <p>
            <strong>Assigned Ward:</strong>{" "}
            {officerInfo?.ward_name || "Loading ward..."}
          </p>

          <p>
            <strong>Assigned Department:</strong>{" "}
            {officerInfo?.department_name || "Loading department..."}
          </p>

          <p>
            You can access incidents reported within your assigned ward
            and belonging to your department.
          </p>
        </div>

        <button
          className="officer-refresh"
          onClick={loadIncidents}
          disabled={loading}
        >
          {loading ? "Refreshing..." : "Refresh Incidents"}

        </button>

        {/* Statistics */}
        <div className="officer-stats">

          <div className="officer-stat-card">
            <h3>{incidents.length}</h3>
            <p>Total Incidents</p>
          </div>

          <div className="officer-stat-card">
            <h3>{assignedCount}</h3>
            <p>New Assignments</p>
          </div>

          <div className="officer-stat-card">
            <h3>{acceptedCount + progressCount}</h3>
            <p>Active Work</p>
          </div>

          <div className="officer-stat-card">
            <h3>{resolvedCount}</h3>
            <p>Resolved / Awaiting Confirmation</p>
          </div>

        </div>

        <h2 className="officer-section-title">
          Incidents in Your Ward
        </h2>

        {loading && <p>Loading incidents...</p>}

        {error && (
          <p className="officer-error">{error}</p>
        )}

        {!loading && !error && incidents.length === 0 && (
          <div className="officer-empty">
            No incidents have been assigned to your ward and department yet.
          </div>
        )}

        {/* Incident List */}
        <div className="officer-incident-list">

          {incidents.map((incident) => {
            const remarksOnly = requiresRemarksOnly(incident.category);

            return (
              <div
                className="officer-incident-card"
                key={incident.id}
              >
                <h3>{incident.title}</h3>

                <p>{incident.description}</p>

                <p>
                  <strong>Report ID:</strong> #{incident.id}
                </p>

                <p>
                  <strong>Citizen:</strong> {incident.citizen_name}
                </p>

                <p>
                  <strong>Category:</strong> {incident.category}
                </p>

                <p>
                  <strong>Priority:</strong> {incident.priority}
                </p>

                <p>
                  <strong>Ward:</strong> {incident.ward_name}
                </p>

                <p>
                  <strong>Status:</strong>{" "}
                  <span className="officer-status">
                    {incident.status?.replaceAll("_", " ")}
                  </span>
                </p>

                <p>
                  <strong>Department:</strong> {incident.department_name}
                </p>

                {/* Incident Actions */}
                <div className="officer-card-action">

                  {incident.status === "assigned" && (
                    <button
                      onClick={() =>
                        updateStatus(incident.id, "accepted")
                      }
                    >
                      Accept Incident
                    </button>
                  )}

                  {incident.status === "accepted" && (
                    <button
                      onClick={() =>
                        updateStatus(incident.id, "in_progress")
                      }
                    >
                      Start Work
                    </button>
                  )}

                  {incident.status === "in_progress" && (
                    <button
                      onClick={() =>
                        openResolutionForm(incident.id)
                      }
                    >
                      Mark Resolved
                    </button>
                  )}

                  {incident.status === "resolved_pending_confirmation" && (
                    <p>
                      Resolution evidence submitted. Awaiting citizen
                      confirmation.
                    </p>
                  )}

                  {incident.status === "closed" && (
                    <p>
                      Citizen confirmed the resolution. Incident closed.
                    </p>
                  )}

                  {incident.status === "reopened" && (
                    <p>
                      Citizen reopened this incident. Further action is required.
                    </p>
                  )}

                  {incident.status === "resolved" && (
                    <p>Incident resolved.</p>
                  )}

                </div>

                {/* Resolution Form */}
                {resolutionIncidentId === incident.id && (
                  <form
                    className="officer-resolution-form"
                    onSubmit={(event) =>
                      submitResolution(event, incident.id)
                    }
                  >
                    <h3>Submit Resolution Evidence</h3>


                    <label htmlFor={`resolution-photo-${incident.id}`}>
                      Resolution Photo{" "}
                      {remarksOnly ? "(Optional)" : "*"}
                    </label>

                    <input
                      id={`resolution-photo-${incident.id}`}
                      type="file"
                      accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
                      required={!remarksOnly}
                      onChange={(event) =>
                        setResolutionPhoto(
                          event.target.files?.[0] || null
                        )
                      }
                    />

                    {resolutionPhoto && (
                      <p className="officer-selected-file">
                        Selected: {resolutionPhoto.name}
                      </p>
                    )}

                    <label htmlFor={`resolution-remarks-${incident.id}`}>
                      Resolution Remarks{" "}
                      {remarksOnly ? "*" : ""}
                    </label>

                    <textarea
                      id={`resolution-remarks-${incident.id}`}
                      value={resolutionRemarks}
                      onChange={(event) =>
                        setResolutionRemarks(event.target.value)
                      }
                      placeholder={
                        remarksOnly
                          ? "Describe the action taken to address this incident..."
                          : "Add details about the completed work ..."
                      }
                      rows={4}
                      required={remarksOnly}
                    />

                    {resolutionError && (
                      <p className="officer-resolution-error">
                        {resolutionError}
                      </p>
                    )}

                    <div className="officer-resolution-actions">

                      <button
                        type="submit"
                        disabled={resolutionSubmitting}
                      >
                        {resolutionSubmitting
                          ? "Uploading Evidence..."
                          : "Submit Resolution"}
                      </button>

                      <button
                        type="button"
                        onClick={closeResolutionForm}
                        disabled={resolutionSubmitting}
                      >
                        Cancel
                      </button>

                    </div>
                  </form>
                )}

              </div>
            );
          })}

        </div>
      </main>
    </div>
  );
}
