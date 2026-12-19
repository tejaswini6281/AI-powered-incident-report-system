
import "./CitizenDashboard.css";
import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  LayoutDashboard,
  FilePlus2,
  ClipboardList,
  MapPin,
  CheckCircle2,
  Clock3,
  AlertCircle,
  LogOut,
  ArrowRight,
  ShieldCheck,
  Activity,
  RefreshCw,
  Bell,
  CheckCheck,
  X
} from "lucide-react";

import { apiRequest } from "../services/api";
import { useAuth } from "../context/AuthContext";

const statusSteps = [
  "reported",
  "assigned",
  "accepted",
  "in_progress",
  "resolved"
];

const statusLabels = {
  reported: "Submitted",
  assigned: "Assigned",
  accepted: "Accepted",
  in_progress: "In Progress",
  resolved: "Resolved",
  rejected: "Rejected"
};

export default function CitizenDashboard() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const [incidents, setIncidents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [lastUpdated, setLastUpdated] = useState(null);

  // Notification states
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [showNotifications, setShowNotifications] = useState(false);
  const [notificationError, setNotificationError] = useState("");
  const [notificationLoading, setNotificationLoading] = useState(false);

  // Fetch incidents
  const fetchIncidents = useCallback(async (manual = false) => {
    try {
      if (manual) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }

      setError("");

      const data = await apiRequest("/incidents/my");

      setIncidents(data.incidents || []);
      setLastUpdated(new Date());
    } catch (err) {
      setError(err.message || "Unable to load your reports.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  // Fetch notifications
  const fetchNotifications = useCallback(async () => {
    try {
      setNotificationLoading(true);
      setNotificationError("");

      const data = await apiRequest("/notifications/");

      setNotifications(data.notifications || []);
      setUnreadCount(data.unread_count || 0);
    } catch (err) {
      setNotificationError(
        err.message || "Unable to load notifications."
      );
    } finally {
      setNotificationLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchIncidents();
    fetchNotifications();

    const interval = setInterval(() => {
      fetchIncidents(true);
      fetchNotifications();
    }, 30000);

    return () => clearInterval(interval);
  }, [fetchIncidents, fetchNotifications]);

  // Mark one notification as read
  const handleNotificationClick = async (notification) => {
    if (!notification.is_read) {
      try {
        await apiRequest(
          `/notifications/${notification.id}/read`,
          { method: "PATCH" }
        );

        setNotifications((previous) =>
          previous.map((item) =>
            item.id === notification.id
              ? { ...item, is_read: true }
              : item
          )
        );

        setUnreadCount((count) => Math.max(0, count - 1));
      } catch (err) {
        setNotificationError(
          err.message || "Unable to update notification."
        );
        return;
      }
    }

    setShowNotifications(false);
  };

  // Mark all notifications as read
  const handleMarkAllRead = async () => {
    try {
      await apiRequest("/notifications/read-all", {
        method: "PATCH"
      });

      setNotifications((previous) =>
        previous.map((item) => ({
          ...item,
          is_read: true
        }))
      );

      setUnreadCount(0);
    } catch (err) {
      setNotificationError(
        err.message || "Unable to update notifications."
      );
    }
  };

  const handleLogout = () => {
    logout();
    navigate("/login");
  };

  const resolved = incidents.filter(
    (i) => i.status === "resolved"
  ).length;

  const pending = incidents.filter(
    (i) => !["resolved", "rejected"].includes(i.status)
  ).length;

  const getStatusLabel = (status) =>
    statusLabels[status] || status?.replaceAll("_", " ") || "Unknown";

  const getProgress = (status) => {
    if (status === "rejected") return -1;

    const index = statusSteps.indexOf(status);
    return index === -1 ? 0 : index;
  };

  const formatNotificationDate = (date) => {
    if (!date) return "";

    const parsedDate = new Date(date);

    if (Number.isNaN(parsedDate.getTime())) return "";

    return parsedDate.toLocaleString();
  };

  return (
    <div className="citizen-layout">

      {/* SIDEBAR */}
      <aside className="citizen-sidebar">
        <Link to="/" className="citizen-brand">
          <span className="brand-icon"><MapPin /></span>
          <span>CIVEXA</span>
        </Link>

        <p className="sidebar-label">MAIN MENU</p>

        <Link to="/citizen" className="sidebar-link active">
          <LayoutDashboard size={19} />
          Dashboard
        </Link>

        <Link to="/report" className="sidebar-link">
          <FilePlus2 size={19} />
          Report an Issue
        </Link>

        <a href="#my-reports" className="sidebar-link">
          <ClipboardList size={19} />
          My Reports
        </a>

        <div className="sidebar-bottom">
          <div className="sidebar-help">
            <ShieldCheck size={24} />
            <strong>Safer communities</strong>
            <p>Your reports help make a difference.</p>
          </div>

          <button className="sidebar-logout" onClick={handleLogout}>
            <LogOut size={18} />
            Logout
          </button>
        </div>
      </aside>

      {/* MAIN CONTENT */}
      <main className="citizen-main">

        <header className="citizen-topbar">
          <div>
            <p className="topbar-subtitle">CIVEXA / CITIZEN PORTAL</p>
            <h2>Citizen Dashboard</h2>
          </div>

          <div style={{
            display: "flex",
            alignItems: "center",
            gap: "22px"
          }}>

            {/* NOTIFICATION BELL */}
            <div style={{ position: "relative" }}>
              <button
                type="button"
                onClick={() => {
                  setShowNotifications((previous) => !previous);
                  if (!showNotifications) fetchNotifications();
                }}
                aria-label="Notifications"
                style={{
                  position: "relative",
                  border: "1px solid #e2e8f0",
                  background: "#ffffff",
                  borderRadius: "12px",
                  width: "44px",
                  height: "44px",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  cursor: "pointer",
                  color: "#334155"
                }}
              >
                <Bell size={21} />

                {unreadCount > 0 && (
                  <span style={{
                    position: "absolute",
                    top: "-6px",
                    right: "-6px",
                    minWidth: "19px",
                    height: "19px",
                    padding: "0 4px",
                    borderRadius: "20px",
                    background: "#dc2626",
                    color: "#ffffff",
                    fontSize: "11px",
                    fontWeight: "700",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center"
                  }}>
                    {unreadCount > 99 ? "99+" : unreadCount}
                  </span>
                )}
              </button>

              {/* NOTIFICATION DROPDOWN */}
              {showNotifications && (
                <div style={{
                  position: "absolute",
                  top: "54px",
                  right: 0,
                  width: "340px",
                  maxWidth: "calc(100vw - 30px)",
                  background: "#ffffff",
                  border: "1px solid #e2e8f0",
                  borderRadius: "14px",
                  boxShadow: "0 12px 35px rgba(15,23,42,0.15)",
                  zIndex: 1000,
                  overflow: "hidden"
                }}>

                  <div style={{
                    padding: "15px 16px",
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    borderBottom: "1px solid #e2e8f0"
                  }}>
                    <div>
                      <strong>Notifications</strong>
                      <p style={{
                        margin: "4px 0 0",
                        fontSize: "12px",
                        color: "#64748b"
                      }}>
                        {unreadCount} unread
                      </p>
                    </div>

                    <div style={{
                      display: "flex",
                      gap: "10px",
                      alignItems: "center"
                    }}>
                      {unreadCount > 0 && (
                        <button
                          type="button"
                          onClick={handleMarkAllRead}
                          title="Mark all as read"
                          style={{
                            border: "none",
                            background: "transparent",
                            color: "#2563eb",
                            cursor: "pointer",
                            display: "flex",
                            alignItems: "center",
                            gap: "4px",
                            fontSize: "12px"
                          }}
                        >
                          <CheckCheck size={15} />
                          Read all
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => setShowNotifications(false)}
                        aria-label="Close notifications"
                        style={{
                          border: "none",
                          background: "transparent",
                          cursor: "pointer",
                          color: "#64748b"
                        }}
                      >
                        <X size={18} />
                      </button>
                    </div>
                  </div>

                  {notificationLoading ? (
                    <p style={{
                      padding: "20px",
                      textAlign: "center",
                      color: "#64748b",
                      fontSize: "13px"
                    }}>
                      Loading notifications...
                    </p>
                  ) : notificationError ? (
                    <p style={{
                      padding: "18px",
                      color: "#dc2626",
                      fontSize: "13px"
                    }}>
                      {notificationError}
                    </p>
                  ) : notifications.length === 0 ? (
                    <div style={{
                      padding: "28px 15px",
                      textAlign: "center",
                      color: "#64748b"
                    }}>
                      <Bell size={28} />
                      <p style={{ marginBottom: 0 }}>
                        No notifications yet.
                      </p>
                    </div>
                  ) : (
                    <div style={{
                      maxHeight: "350px",
                      overflowY: "auto"
                    }}>
                      {notifications.map((notification) => (
                        <button
                          type="button"
                          key={notification.id}
                          onClick={() =>
                            handleNotificationClick(notification)
                          }
                          style={{
                            width: "100%",
                            textAlign: "left",
                            padding: "14px 16px",
                            border: "none",
                            borderBottom: "1px solid #f1f5f9",
                            background: notification.is_read
                              ? "#ffffff"
                              : "#eff6ff",
                            cursor: "pointer",
                            display: "flex",
                            gap: "11px",
                            alignItems: "flex-start"
                          }}
                        >
                          <span style={{
                            width: "9px",
                            height: "9px",
                            borderRadius: "50%",
                            background: notification.is_read
                              ? "#cbd5e1"
                              : "#2563eb",
                            flexShrink: 0,
                            marginTop: "5px"
                          }} />

                          <span style={{ flex: 1 }}>
                            <span style={{
                              display: "block",
                              fontSize: "13px",
                              color: "#334155",
                              lineHeight: "1.5"
                            }}>
                              {notification.message}
                            </span>

                            <span style={{
                              display: "block",
                              fontSize: "11px",
                              color: "#94a3b8",
                              marginTop: "6px"
                            }}>
                              {formatNotificationDate(
                                notification.created_at
                              )}
                            </span>
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="citizen-profile">
              <div className="profile-avatar">
                {user?.name?.charAt(0)?.toUpperCase() || "U"}
              </div>

              <div>
                <strong>{user?.name || "Citizen"}</strong>
                <span>Citizen Account</span>
              </div>
            </div>
          </div>
        </header>

        {/* WELCOME */}
        <section className="citizen-welcome">
          <div className="welcome-content">
            <span className="welcome-tag">
              <Activity size={15} /> COMMUNITY ACTION PORTAL
            </span>

            <h1>Welcome back, {user?.name || "Citizen"}!</h1>

            <p>
              Together, we can build cleaner, safer and better
              communities. Report an issue and help create change.
            </p>

            <Link to="/report" className="welcome-button">
              Report an Issue <ArrowRight size={18} />
            </Link>
          </div>

          <div className="welcome-decoration">
            <ShieldCheck size={112} strokeWidth={1.2} />
          </div>
        </section>

        {/* STATISTICS */}
        <section className="citizen-stats">

          <div className="citizen-stat-card">
            <div className="stat-icon purple">
              <ClipboardList />
            </div>
            <div>
              <p>Total Reports</p>
              <h2>{incidents.length}</h2>
              <span>Issues submitted</span>
            </div>
          </div>

          <div className="citizen-stat-card">
            <div className="stat-icon green">
              <CheckCircle2 />
            </div>
            <div>
              <p>Resolved</p>
              <h2>{resolved}</h2>
              <span>Successfully completed</span>
            </div>
          </div>

          <div className="citizen-stat-card">
            <div className="stat-icon orange">
              <Clock3 />
            </div>
            <div>
              <p>Pending</p>
              <h2>{pending}</h2>
              <span>Awaiting completion</span>
            </div>
          </div>

        </section>

        {/* REPORTS */}
        <section className="citizen-reports" id="my-reports">

          <div className="reports-heading">
            <div>
              <h2>My Reports</h2>
              <p>Track and manage your submitted incidents.</p>
            </div>

            <div style={{
              display: "flex",
              gap: "10px",
              flexWrap: "wrap"
            }}>
              <button
                type="button"
                className="new-report-button"
                onClick={() => fetchIncidents(true)}
                disabled={refreshing}
              >
                <RefreshCw
                  size={17}
                  className={refreshing ? "refresh-spinning" : ""}
                />
                {refreshing ? "Refreshing..." : "Refresh"}
              </button>

              <Link to="/report" className="new-report-button">
                <FilePlus2 size={17} />
                New Report
              </Link>
            </div>
          </div>

          {lastUpdated && (
            <p style={{
              fontSize: "12px",
              color: "#64748b",
              marginTop: "10px"
            }}>
              Last updated: {lastUpdated.toLocaleTimeString()}
            </p>
          )}

          {loading && (
            <div className="empty-reports">
              <p>Loading your reports...</p>
            </div>
          )}

          {error && (
            <div className="dashboard-error">
              <AlertCircle size={18} /> {error}
            </div>
          )}

          {!loading && !error && incidents.length === 0 && (
            <div className="empty-reports">
              <div className="empty-icon">
                <ClipboardList size={36} />
              </div>

              <h3>No reports yet</h3>

              <p>
                You haven't submitted any incidents.
                Start by reporting an issue in your community.
              </p>

              <Link to="/report" className="empty-report-button">
                Submit Your First Report <ArrowRight size={17} />
              </Link>
            </div>
          )}

          {!loading && incidents.length > 0 && (
            <div className="citizen-incident-list">

              {incidents.map((incident) => {
                const progress = getProgress(incident.status);
                const isRejected = incident.status === "rejected";

                return (
                  <article
                    className="citizen-incident-card"
                    key={incident.id}
                  >
                    <div className="incident-card-top">
                      <div>
                        <span className="incident-category">
                          {incident.category}
                        </span>

                        <h3>{incident.title}</h3>
                      </div>

                      <span className={`incident-status ${incident.status}`}>
                        {getStatusLabel(incident.status)}
                      </span>
                    </div>

                    <p>{incident.description}</p>

                    <div className="incident-details">
                      <span>
                        <AlertCircle size={15} />
                        {incident.priority} priority
                      </span>

                      <span>
                        <MapPin size={15} />
                        {incident.department_name || "Not assigned"}
                      </span>
                    </div>

                    {/* STATUS PROGRESS */}
                    <div style={{
                      marginTop: "22px",
                      padding: "16px",
                      background: "#f8fafc",
                      borderRadius: "10px"
                    }}>
                      <strong style={{
                        fontSize: "14px",
                        display: "block",
                        marginBottom: "16px"
                      }}>
                        Report Progress
                      </strong>

                      {isRejected ? (
                        <div style={{
                          display: "flex",
                          alignItems: "center",
                          gap: "8px",
                          color: "#dc2626"
                        }}>
                          <AlertCircle size={19} />
                          <strong>This report has been rejected.</strong>
                        </div>
                      ) : (
                        <div style={{
                          display: "flex",
                          alignItems: "flex-start",
                          width: "100%"
                        }}>
                          {statusSteps.map((step, index) => {
                            const completed = index <= progress;
                            const current = index === progress;

                            return (
                              <div
                                key={step}
                                style={{
                                  flex: 1,
                                  minWidth: 0,
                                  textAlign: "center",
                                  position: "relative"
                                }}
                              >
                                <div style={{
                                  height: "5px",
                                  background: index === 0
                                    ? "transparent"
                                    : index <= progress
                                      ? "#16a34a"
                                      : "#dbe2ea",
                                  position: "absolute",
                                  width: "100%",
                                  top: "10px",
                                  right: "50%",
                                  zIndex: 0
                                }} />

                                <div style={{
                                  width: "24px",
                                  height: "24px",
                                  borderRadius: "50%",
                                  margin: "0 auto 8px",
                                  display: "flex",
                                  alignItems: "center",
                                  justifyContent: "center",
                                  position: "relative",
                                  zIndex: 1,
                                  background: completed ? "#16a34a" : "#dbe2ea",
                                  color: "#ffffff",
                                  border: current
                                    ? "3px solid #bbf7d0"
                                    : "none",
                                  boxSizing: "border-box"
                                }}>
                                  {completed && <CheckCircle2 size={15} />}
                                </div>

                                <span style={{
                                  fontSize: "10px",
                                  display: "block",
                                  color: completed ? "#166534" : "#64748b",
                                  fontWeight: current ? "700" : "400",
                                  wordBreak: "break-word"
                                }}>
                                  {statusLabels[step]}
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      )}

                      {!isRejected && (
                        <p style={{
                          fontSize: "12px",
                          color: "#64748b",
                          margin: "14px 0 0"
                        }}>
                          Current status: <strong>
                            {getStatusLabel(incident.status)}
                          </strong>
                        </p>
                      )}
                    </div>

                    <Link
                      to={`/citizen/reports/${incident.id}`}
                      className="incident-view-link"
                    >
                      View report <ArrowRight size={15} />
                    </Link>

                  </article>
                );
              })}

            </div>
          )}

        </section>

        <footer className="citizen-footer">
          <span>© 2026 Civexa</span>
          <span>Building better communities through technology.</span>
        </footer>

      </main>
    </div>
  );
}
