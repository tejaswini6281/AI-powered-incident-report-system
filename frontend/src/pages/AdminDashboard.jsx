
import "./AdminDashboard.css";
import { useEffect, useRef, useState } from "react";
import { apiRequest, default as API_BASE_URL } from "../services/api";
import { useAuth } from "../context/AuthContext";

export default function AdminDashboard() {
  const { user, logout } = useAuth();

  const [incidents, setIncidents] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [wards, setWards] = useState([]);
  const [areaManagement, setAreaManagement] = useState([]);

  const [loading, setLoading] = useState(true);
  const [areaLoading, setAreaLoading] = useState(false);
  const [error, setError] = useState("");
  const [areaError, setAreaError] = useState("");

  const [expandedWards, setExpandedWards] = useState([]);
  const [areaSearch, setAreaSearch] = useState("");
  const [departmentSearch, setDepartmentSearch] = useState({});

  const [accountability, setAccountability] = useState([]);
  const [accountabilityLoading, setAccountabilityLoading] = useState(false);
  const [accountabilityError, setAccountabilityError] = useState("");
  const [accountabilityFilter, setAccountabilityFilter] = useState("all");

  const [evidenceImages, setEvidenceImages] = useState({});

  // ADMIN REVIEW STATES
  const [reviewInputs, setReviewInputs] = useState({});
  const [reviewHistories, setReviewHistories] = useState({});
  const [reviewSaving, setReviewSaving] = useState({});
  const [reviewErrors, setReviewErrors] = useState({});

  const evidenceUrlsRef = useRef([]);

  const [officer, setOfficer] = useState({
    name: "",
    email: "",
    password: "",
    department_id: "",
    ward_id: "",
  });

  const [registering, setRegistering] = useState(false);

  // CLEAN UP AUTHENTICATED IMAGE URLS
  const clearEvidenceImages = () => {
    evidenceUrlsRef.current.forEach((url) => URL.revokeObjectURL(url));
    evidenceUrlsRef.current = [];
    setEvidenceImages({});
  };

  useEffect(() => {
    return () => {
      evidenceUrlsRef.current.forEach((url) => URL.revokeObjectURL(url));
    };
  }, []);

  // FETCH PROTECTED IMAGE USING JWT
  const fetchEvidenceImage = async (endpoint) => {
    const token = localStorage.getItem("civexa_token");

    if (!token) {
      throw new Error("Authentication token not found.");
    }

    const response = await fetch(`${API_BASE_URL}${endpoint}`, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${token}`,
      },
    });

    if (!response.ok) {
      throw new Error("Unable to load evidence image.");
    }

    const blob = await response.blob();
    const imageUrl = URL.createObjectURL(blob);

    evidenceUrlsRef.current.push(imageUrl);

    return imageUrl;
  };

  // LOAD DASHBOARD DATA
  const loadData = async () => {
    try {
      setError("");

      const [incidentData, departmentData, wardData] =
        await Promise.all([
          apiRequest("/assignments/incidents"),
          apiRequest("/departments/"),
          apiRequest("/officers/wards"),
        ]);

      setIncidents(incidentData.incidents || []);
      setDepartments(departmentData.departments || []);
      setWards(wardData.wards || []);
    } catch (err) {
      setError(err.message || "Unable to load dashboard data.");
    } finally {
      setLoading(false);
    }
  };

  // LOAD AREA MANAGEMENT
  const loadAreaManagement = async () => {
    try {
      setAreaLoading(true);
      setAreaError("");

      const data = await apiRequest("/officers/area-management");
      setAreaManagement(data.areas || []);
    } catch (err) {
      setAreaError(
        err.message || "Unable to load area-wise department details."
      );
    } finally {
      setAreaLoading(false);
    }
  };

  // LOAD ACCOUNTABILITY RECORDS, PHOTOS AND ADMIN REVIEW HISTORY
  const loadAccountability = async () => {
    try {
      setAccountabilityLoading(true);
      setAccountabilityError("");

      clearEvidenceImages();

      const data = await apiRequest("/admin/accountability");
      const records = data.records || [];

      setAccountability(records);

      // LOAD ADMIN REVIEW HISTORIES
      const historyResults = await Promise.all(
        records.map(async (record) => {
          try {
            const result = await apiRequest(
              `/admin/${record.incident_id}/reviews`
            );

            return {
              incidentId: record.incident_id,
              reviews: result.reviews || [],
            };
          } catch (err) {
            console.warn(
              `Review history unavailable for incident ${record.incident_id}`,
              err.message
            );

            return {
              incidentId: record.incident_id,
              reviews: [],
            };
          }
        })
      );

      const historyMap = {};

      historyResults.forEach((item) => {
        historyMap[item.incidentId] = item.reviews;
      });

      setReviewHistories(historyMap);

      // LOAD OFFICER AND CITIZEN EVIDENCE PHOTOS
      const imageResults = await Promise.all(
        records.map(async (record) => {
          const images = {
            resolution: null,
            feedback: null,
          };

          if (record.resolution_photo) {
            try {
              images.resolution = await fetchEvidenceImage(
                `/officers/admin/incidents/${record.incident_id}/resolution-photo`
              );
            } catch (err) {
              console.warn(
                `Resolution image unavailable for incident ${record.incident_id}`,
                err.message
              );
            }
          }

          if (record.evidence_photo) {
            try {
              images.feedback = await fetchEvidenceImage(
                `/officers/admin/incidents/${record.incident_id}/feedback-photo`
              );
            } catch (err) {
              console.warn(
                `Citizen evidence unavailable for incident ${record.incident_id}`,
                err.message
              );
            }
          }

          return {
            incidentId: record.incident_id,
            ...images,
          };
        })
      );

      const imageMap = {};

      imageResults.forEach((item) => {
        imageMap[item.incidentId] = {
          resolution: item.resolution,
          feedback: item.feedback,
        };
      });

      setEvidenceImages(imageMap);
    } catch (err) {
      setAccountabilityError(
        err.message || "Unable to load accountability records."
      );
    } finally {
      setAccountabilityLoading(false);
    }
  };

  // LOAD REVIEW HISTORY FOR ONE INCIDENT
  const loadReviewHistory = async (incidentId) => {
    try {
      const data = await apiRequest(
        `/admin/${incidentId}/reviews`
      );

      setReviewHistories((previous) => ({
        ...previous,
        [incidentId]: data.reviews || [],
      }));

      setReviewErrors((previous) => ({
        ...previous,
        [incidentId]: "",
      }));
    } catch (err) {
      setReviewErrors((previous) => ({
        ...previous,
        [incidentId]: err.message,
      }));
    }
  };

  // UPDATE REVIEW FORM
  const handleReviewChange = (incidentId, field, value) => {
    setReviewInputs((previous) => ({
      ...previous,
      [incidentId]: {
        ...previous[incidentId],
        [field]: value,
      },
    }));
  };

  // SAVE ADMIN REVIEW
  const submitAdminReview = async (incidentId) => {
    const review = reviewInputs[incidentId] || {};

    if (!review.decision) {
      alert("Please select an admin review decision.");
      return;
    }

    if (!review.remarks?.trim()) {
      alert("Please enter review remarks.");
      return;
    }

    try {
      setReviewSaving((previous) => ({
        ...previous,
        [incidentId]: true,
      }));

      setReviewErrors((previous) => ({
        ...previous,
        [incidentId]: "",
      }));

      await apiRequest(`/admin/${incidentId}/reviews`, {
        method: "POST",
        body: JSON.stringify({
          decision: review.decision,
          remarks: review.remarks.trim(),
        }),
      });

      alert("Admin review saved successfully.");

      setReviewInputs((previous) => ({
        ...previous,
        [incidentId]: {
          decision: "",
          remarks: "",
        },
      }));

      await loadReviewHistory(incidentId);
    } catch (err) {
      setReviewErrors((previous) => ({
        ...previous,
        [incidentId]: err.message,
      }));
    } finally {
      setReviewSaving((previous) => ({
        ...previous,
        [incidentId]: false,
      }));
    }
  };

  // EXPAND / COLLAPSE WARDS
  const toggleWard = (wardId) => {
    setExpandedWards((previous) =>
      previous.includes(wardId)
        ? previous.filter((id) => id !== wardId)
        : [...previous, wardId]
    );
  };

  // INCIDENT ASSIGNMENT
  const assignIncident = async (incidentId, departmentId) => {
    if (!departmentId) return;

    try {
      await apiRequest("/assignments/", {
        method: "POST",
        body: JSON.stringify({
          incident_id: incidentId,
          department_id: Number(departmentId),
        }),
      });

      await loadData();
      alert("Incident assigned successfully!");
    } catch (err) {
      alert(err.message);
    }
  };

  // OFFICER FORM
  const handleOfficerChange = (e) => {
    setOfficer({
      ...officer,
      [e.target.name]: e.target.value,
    });
  };

  // REGISTER OFFICER
  const registerOfficer = async (e) => {
    e.preventDefault();

    if (
      !officer.name.trim() ||
      !officer.email.trim() ||
      !officer.password ||
      !officer.department_id ||
      !officer.ward_id
    ) {
      alert("Please fill in all officer details.");
      return;
    }

    if (officer.password.length < 8) {
      alert("Password must contain at least 8 characters.");
      return;
    }

    try {
      setRegistering(true);

      await apiRequest("/officers/register", {
        method: "POST",
        body: JSON.stringify({
          name: officer.name.trim(),
          email: officer.email.trim(),
          password: officer.password,
          department_id: Number(officer.department_id),
          ward_id: Number(officer.ward_id),
        }),
      });

      alert("Department officer registered successfully!");

      setOfficer({
        name: "",
        email: "",
        password: "",
        department_id: "",
        ward_id: "",
      });

      await loadAreaManagement();
    } catch (err) {
      alert(err.message);
    } finally {
      setRegistering(false);
    }
  };

  // AREA SEARCH
  const filteredAreas = areaManagement.filter((area) =>
    area.ward_name
      ?.toLowerCase()
      .includes(areaSearch.trim().toLowerCase())
  );

  // DEPARTMENT SEARCH FOR EACH AREA
  const getFilteredDepartments = (area) => {
    const search = (departmentSearch[area.ward_id] || "")
      .trim()
      .toLowerCase();

    if (!search) return area.departments || [];

    return (area.departments || []).filter((dept) =>
      dept.department_name?.toLowerCase().includes(search)
    );
  };

  // ACCOUNTABILITY FILTER
  const filteredAccountability = accountability.filter((record) => {
    if (accountabilityFilter === "all") return true;

    if (accountabilityFilter === "closed") {
      return ["closed", "resolved"].includes(record.status);
    }

    return record.status === accountabilityFilter;
  });

  useEffect(() => {
    loadData();
    loadAreaManagement();
    loadAccountability();
  }, []);

  return (
    <div className="dashboard">

      <header className="dashboard-header">
        <h1>CIVEXA ADMIN</h1>

        <div>
          <span>{user?.name}</span>
          <button onClick={logout}>Logout</button>
        </div>
      </header>

      <main className="dashboard-content">

        <h2>Admin Dashboard</h2>

        <p>
          Manage government departments, register officers
          and assign reported incidents.
        </p>

        {/* DASHBOARD STATISTICS */}

        <div className="dashboard-stats">

          <div className="stat-card">
            <h3>{incidents.length}</h3>
            <p>Total Incidents</p>
          </div>

          <div className="stat-card">
            <h3>
              {incidents.filter(i => i.status === "reported").length}
            </h3>
            <p>Unassigned</p>
          </div>

          <div className="stat-card">
            <h3>
              {incidents.filter(i => i.status === "resolved").length}
            </h3>
            <p>Resolved</p>
          </div>

          <div className="stat-card">
            <h3>{departments.length}</h3>
            <p>Government Departments</p>
          </div>

        </div>

        {/* REGISTER OFFICER */}

        <section className="incident-card">

          <h2>Register Department Officer</h2>

          <p>
            Create officer accounts with a specific department
            and geographical ward.
          </p>

          <form onSubmit={registerOfficer}>

            <div>
              <label>Officer Name</label>
              <input
                type="text"
                name="name"
                placeholder="Enter officer name"
                value={officer.name}
                onChange={handleOfficerChange}
                required
              />
            </div>

            <div>
              <label>Officer Email</label>
              <input
                type="email"
                name="email"
                placeholder="Enter officer email"
                value={officer.email}
                onChange={handleOfficerChange}
                required
              />
            </div>

            <div>
              <label>Login Password</label>
              <input
                type="password"
                name="password"
                placeholder="Minimum 8 characters"
                value={officer.password}
                onChange={handleOfficerChange}
                minLength={8}
                required
              />
            </div>

            <div>
              <label>Government Department</label>
              <select
                name="department_id"
                value={officer.department_id}
                onChange={handleOfficerChange}
                required
              >
                <option value="">Select Department</option>

                {departments.map(dept => (
                  <option key={dept.id} value={dept.id}>
                    {dept.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label>Assigned Ward / Area</label>
              <select
                name="ward_id"
                value={officer.ward_id}
                onChange={handleOfficerChange}
                required
              >
                <option value="">Select Ward</option>

                {wards.map(ward => (
                  <option key={ward.id} value={ward.id}>
                    {ward.name}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="submit"
              disabled={registering || wards.length === 0}
            >
              {registering ? "Registering..." : "Register Officer"}
            </button>

          </form>

        </section>

        {/* AREA-WISE DEPARTMENT MANAGEMENT */}

        <section className="incident-card">

          <div style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            flexWrap: "wrap",
            gap: "12px"
          }}>
            <div>
              <h2>Area-wise Department Management</h2>
              <p>
                View registered departments and their officers
                according to geographical wards.
              </p>
            </div>

            <button
              onClick={loadAreaManagement}
              disabled={areaLoading}
            >
              {areaLoading ? "Refreshing..." : "Refresh Areas"}
            </button>
          </div>

          {areaError && (
            <p className="error-message">{areaError}</p>
          )}

          <div style={{ marginTop: "20px" }}>

            <label
              htmlFor="areaSearch"
              style={{ display: "block", marginBottom: "8px" }}
            >
              Search Area / Ward
            </label>

            <input
              id="areaSearch"
              type="text"
              placeholder="Search by ward name..."
              value={areaSearch}
              onChange={(e) => setAreaSearch(e.target.value)}
              style={{
                width: "100%",
                padding: "12px",
                border: "1px solid #cbd5e1",
                borderRadius: "8px",
                boxSizing: "border-box"
              }}
            />

            <p style={{ fontSize: "13px", color: "#64748b" }}>
              Showing {filteredAreas.length} of {areaManagement.length} areas
            </p>

          </div>

          {areaLoading && areaManagement.length === 0 && (
            <p>Loading area management...</p>
          )}

          {!areaLoading && !areaError && areaManagement.length === 0 && (
            <p>No active wards found.</p>
          )}

          {!areaLoading && areaManagement.length > 0 &&
            filteredAreas.length === 0 && (
              <p>No areas match your search.</p>
            )}

          <div style={{
            display: "flex",
            flexDirection: "column",
            gap: "14px",
            marginTop: "20px"
          }}>

            {filteredAreas.map((area) => {

              const isExpanded = expandedWards.includes(area.ward_id);
              const areaDepartments = area.departments || [];

              const officerCount = areaDepartments.reduce(
                (total, dept) =>
                  total + (dept.officers || []).length,
                0
              );

              const filteredDepartments = getFilteredDepartments(area);

              return (
                <div
                  key={area.ward_id}
                  style={{
                    border: "1px solid #d5dce5",
                    borderRadius: "10px",
                    overflow: "hidden"
                  }}
                >

                  <button
                    type="button"
                    onClick={() => toggleWard(area.ward_id)}
                    style={{
                      width: "100%",
                      padding: "16px",
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      gap: "12px",
                      textAlign: "left",
                      border: "none",
                      cursor: "pointer",
                      background: isExpanded ? "#eef3fa" : "#f7f9fc",
                      color: "#202b3c"
                    }}
                  >
                    <div>
                      <strong style={{ fontSize: "16px" }}>
                        {area.ward_name}
                      </strong>

                      <p style={{
                        margin: "5px 0 0",
                        fontSize: "13px"
                      }}>
                        {areaDepartments.length} departments
                        {" · "}
                        {officerCount} registered officers
                      </p>
                    </div>

                    <span style={{ fontSize: "20px" }}>
                      {isExpanded ? "−" : "+"}
                    </span>
                  </button>

                  {isExpanded && (
                    <div style={{ padding: "16px" }}>

                      <label
                        style={{
                          display: "block",
                          marginBottom: "8px"
                        }}
                      >
                        Search Department in {area.ward_name}
                      </label>

                      <input
                        type="text"
                        placeholder="Search department name..."
                        value={departmentSearch[area.ward_id] || ""}
                        onChange={(e) =>
                          setDepartmentSearch((previous) => ({
                            ...previous,
                            [area.ward_id]: e.target.value
                          }))
                        }
                        style={{
                          width: "100%",
                          padding: "11px",
                          border: "1px solid #cbd5e1",
                          borderRadius: "8px",
                          marginBottom: "15px",
                          boxSizing: "border-box"
                        }}
                      />

                      {areaDepartments.length === 0 ? (

                        <p>
                          No departments have registered officers
                          in this ward yet.
                        </p>

                      ) : filteredDepartments.length === 0 ? (

                        <p>No departments match your search.</p>

                      ) : (

                        <div style={{
                          display: "flex",
                          flexDirection: "column",
                          gap: "12px"
                        }}>

                          {filteredDepartments.map((dept) => (

                            <div
                              key={dept.department_id}
                              style={{
                                padding: "14px",
                                borderRadius: "8px",
                                background: "#f5f7fa",
                                border: "1px solid #e0e5eb"
                              }}
                            >

                              <h3 style={{ marginTop: 0 }}>
                                {dept.department_name}
                              </h3>

                              {(!dept.officers || dept.officers.length === 0) ? (

                                <p>No officers registered.</p>

                              ) : (

                                dept.officers.map((person) => (

                                  <div
                                    key={person.officer_id}
                                    style={{
                                      padding: "10px",
                                      marginTop: "8px",
                                      background: "#ffffff",
                                      borderRadius: "6px"
                                    }}
                                  >
                                    <strong>
                                      {person.officer_name}
                                    </strong>

                                    <p style={{
                                      margin: "4px 0 0",
                                      fontSize: "13px",
                                      color: "#64748b"
                                    }}>
                                      {person.officer_email}
                                    </p>

                                  </div>

                                ))

                              )}

                            </div>

                          ))}

                        </div>

                      )}

                    </div>
                  )}

                </div>
              );
            })}

          </div>

        </section>

        {/* INCIDENT ACCOUNTABILITY */}

        <section className="incident-card">

          <h2>Incident Accountability</h2>

          <p>
            Monitor officer resolution evidence, citizen confirmations,
            feedback and reopened incidents.
          </p>

          <button
            type="button"
            onClick={loadAccountability}
            disabled={accountabilityLoading}
          >
            {accountabilityLoading ? "Refreshing..." : "Refresh Records"}
          </button>

          {accountabilityError && (
            <p className="error-message">{accountabilityError}</p>
          )}

          <div className="dashboard-stats">

            <div className="stat-card">
              <h3>
                {accountability.filter(
                  r => r.status === "resolved_pending_confirmation"
                ).length}
              </h3>
              <p>Awaiting Confirmation</p>
            </div>

            <div className="stat-card">
              <h3>
                {accountability.filter(
                  r => ["resolved", "closed"].includes(r.status)
                ).length}
              </h3>
              <p>Citizen Confirmed / Closed</p>
            </div>

            <div className="stat-card">
              <h3>
                {accountability.filter(r => r.status === "reopened").length}
              </h3>
              <p>Reopened</p>
            </div>

          </div>

          <label>Filter Records</label>

          <select
            value={accountabilityFilter}
            onChange={e => setAccountabilityFilter(e.target.value)}
          >
            <option value="all">All Records</option>
            <option value="resolved_pending_confirmation">
              Awaiting Confirmation
            </option>
            <option value="closed">Confirmed / Closed</option>
            <option value="reopened">Reopened</option>
          </select>

          {accountabilityLoading && (
            <p>Loading accountability records and evidence...</p>
          )}

          {!accountabilityLoading && accountability.length === 0 && (
            <p>No accountability records available yet.</p>
          )}

          {!accountabilityLoading && filteredAccountability.map(record => {
            const images = evidenceImages[record.incident_id] || {};
            const reviewHistory = reviewHistories[record.incident_id] || [];

            return (
              <div
                className="incident-card"
                key={record.incident_id}
                style={{ marginTop: "18px" }}
              >

                <h3>
                  #{record.incident_id} – {record.title}
                </h3>

                <p>
                  <strong>Citizen:</strong>{" "}
                  {record.citizen_name || "Unavailable"}
                </p>

                <p>
                  <strong>Category:</strong> {record.category}
                </p>

                <p>
                  <strong>Priority:</strong> {record.priority}
                </p>

                <p>
                  <strong>Status:</strong> {record.status}
                </p>

                <hr />

                {/* OFFICER RESOLUTION */}

                <h4>Officer Resolution</h4>

                <p>
                  <strong>Officer:</strong>{" "}
                  {record.officer_name || "Unavailable"}
                </p>

                <p>
                  <strong>Resolution remarks:</strong>{" "}
                  {record.resolution_remarks || "No remarks provided"}
                </p>

                <p>
                  <strong>Resolution submitted:</strong>{" "}
                  {record.resolution_date
                    ? new Date(record.resolution_date).toLocaleString()
                    : "Not available"}
                </p>

                {record.resolution_photo ? (
                  <div style={{ marginTop: "12px" }}>
                    <p><strong>Officer Resolution Photo</strong></p>

                    {images.resolution ? (
                      <img
                        src={images.resolution}
                        alt={`Resolution evidence for incident ${record.incident_id}`}
                        style={{
                          width: "100%",
                          maxWidth: "420px",
                          maxHeight: "320px",
                          objectFit: "contain",
                          borderRadius: "10px",
                          border: "1px solid #d5dce5",
                          background: "#f8fafc"
                        }}
                      />
                    ) : (
                      <p>Resolution photo could not be loaded.</p>
                    )}
                  </div>
                ) : (
                  <p>No officer resolution photo recorded.</p>
                )}

                <hr />

                {/* CITIZEN FEEDBACK */}

                <h4>Citizen Feedback</h4>

                <p>
                  <strong>Rating:</strong>{" "}
                  {record.rating ?? "Not submitted"}
                </p>

                <p>
                  <strong>Feedback:</strong>{" "}
                  {record.citizen_feedback || "No feedback"}
                </p>

                <p>
                  <strong>Reopen reason:</strong>{" "}
                  {record.reopen_reason || "Not applicable"}
                </p>

                <p>
                  <strong>Citizen marked resolved:</strong>{" "}
                  {record.is_resolved == null
                    ? "Not submitted"
                    : record.is_resolved
                      ? "Yes"
                      : "No"}
                </p>

                <p>
                  <strong>Feedback submitted:</strong>{" "}
                  {record.feedback_date
                    ? new Date(record.feedback_date).toLocaleString()
                    : "Not available"}
                </p>

                {record.evidence_photo ? (
                  <div style={{ marginTop: "12px" }}>
                    <p><strong>Citizen-Uploaded Evidence</strong></p>

                    {images.feedback ? (
                      <img
                        src={images.feedback}
                        alt={`Citizen evidence for incident ${record.incident_id}`}
                        style={{
                          width: "100%",
                          maxWidth: "420px",
                          maxHeight: "320px",
                          objectFit: "contain",
                          borderRadius: "10px",
                          border: "1px solid #d5dce5",
                          background: "#f8fafc"
                        }}
                      />
                    ) : (
                      <p>Citizen evidence photo could not be loaded.</p>
                    )}
                  </div>
                ) : (
                  <p>No citizen evidence uploaded.</p>
                )}

                <hr />

                {/* ADMIN REVIEW FORM */}

                <h4>Admin Review and Decision</h4>

                <p>
                  Review the officer's resolution and citizen feedback.
                  Record an administrative decision for this incident.
                </p>

                <label
                  htmlFor={`review-decision-${record.incident_id}`}
                  style={{ display: "block", marginBottom: "8px" }}
                >
                  Review Decision
                </label>

                <select
                  id={`review-decision-${record.incident_id}`}
                  value={reviewInputs[record.incident_id]?.decision || ""}
                  onChange={(e) =>
                    handleReviewChange(
                      record.incident_id,
                      "decision",
                      e.target.value
                    )
                  }
                  style={{
                    width: "100%",
                    padding: "11px",
                    border: "1px solid #cbd5e1",
                    borderRadius: "8px",
                    marginBottom: "14px",
                    boxSizing: "border-box"
                  }}
                >
                  <option value="">Select Review Decision</option>
                  <option value="verified">Evidence Verified</option>
                  <option value="follow_up_required">
                    Follow-up Required
                  </option>
                  <option value="further_investigation">
                    Further Investigation
                  </option>
                </select>

                <label
                  htmlFor={`review-remarks-${record.incident_id}`}
                  style={{ display: "block", marginBottom: "8px" }}
                >
                  Admin Review Remarks
                </label>

                <textarea
                  id={`review-remarks-${record.incident_id}`}
                  rows={4}
                  placeholder="Enter your review remarks..."
                  value={reviewInputs[record.incident_id]?.remarks || ""}
                  onChange={(e) =>
                    handleReviewChange(
                      record.incident_id,
                      "remarks",
                      e.target.value
                    )
                  }
                  style={{
                    width: "100%",
                    padding: "12px",
                    border: "1px solid #cbd5e1",
                    borderRadius: "8px",
                    marginBottom: "12px",
                    boxSizing: "border-box",
                    resize: "vertical"
                  }}
                />

                {reviewErrors[record.incident_id] && (
                  <p className="error-message">
                    {reviewErrors[record.incident_id]}
                  </p>
                )}

                <button
                  type="button"
                  disabled={!!reviewSaving[record.incident_id]}
                  onClick={() => submitAdminReview(record.incident_id)}
                >
                  {reviewSaving[record.incident_id]
                    ? "Saving Review..."
                    : "Submit Admin Review"}
                </button>

                <hr />

                {/* PREVIOUS ADMIN REVIEW HISTORY */}

                <h4>Previous Admin Reviews</h4>

                {reviewHistory.length === 0 ? (
                  <p>No previous admin reviews.</p>
                ) : (
                  <div style={{
                    display: "flex",
                    flexDirection: "column",
                    gap: "12px"
                  }}>
                    {reviewHistory.map((review) => (
                      <div
                        key={review.id}
                        style={{
                          padding: "14px",
                          marginTop: "4px",
                          border: "1px solid #d5dce5",
                          borderRadius: "8px",
                          background: "#f8fafc"
                        }}
                      >
                        <p>
                          <strong>Decision:</strong>{" "}
                          {review.decision.replace(/_/g, " ")}
                        </p>

                        <p>
                          <strong>Admin:</strong>{" "}
                          {review.admin_name || "Administrator"}
                        </p>

                        <p>
                          <strong>Remarks:</strong>{" "}
                          {review.remarks}
                        </p>

                        <p>
                          <strong>Date:</strong>{" "}
                          {review.created_at
                            ? new Date(review.created_at).toLocaleString()
                            : "Unavailable"}
                        </p>
                      </div>
                    ))}
                  </div>
                )}

              </div>
            );
          })}

        </section>

        {/* REPORTED INCIDENTS */}

        <h2>Reported Incidents</h2>

        {loading && <p>Loading incidents...</p>}

        {error && (
          <p className="error-message">{error}</p>
        )}

        {!loading && incidents.length === 0 && (
          <p>No incidents have been reported yet.</p>
        )}

        {incidents.map(incident => (

          <div className="incident-card" key={incident.id}>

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
              <strong>Status:</strong> {incident.status}
            </p>

            <p>
              <strong>Ward:</strong> {incident.ward_name || "Not available"}
            </p>

            <p>
              <strong>Department:</strong>{" "}
              {incident.department_name || "Not assigned"}
            </p>

            {!incident.department_name && (

              <select
                defaultValue=""
                onChange={e =>
                  assignIncident(incident.id, e.target.value)
                }
              >
                <option value="" disabled>
                  Select Department
                </option>

                {departments.map(dept => (
                  <option key={dept.id} value={dept.id}>
                    {dept.name}
                  </option>
                ))}

              </select>

            )}

          </div>

        ))}

      </main>
    </div>
  );
}
