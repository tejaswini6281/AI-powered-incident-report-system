
import "./AdminDashboard.css";
import { useEffect, useState } from "react";
import { apiRequest } from "../services/api";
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

  const [officer, setOfficer] = useState({
    name: "",
    email: "",
    password: "",
    department_id: "",
    ward_id: "",
  });

  const [registering, setRegistering] = useState(false);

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

  useEffect(() => {
    loadData();
    loadAreaManagement();
  }, []);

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

        {/* REGISTER OFFICER - FIRST */}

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

          {/* AREA SEARCH */}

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

                  {/* WARD HEADER */}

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

                  {/* WARD DETAILS */}

                  {isExpanded && (
                    <div style={{ padding: "16px" }}>

                      {/* DEPARTMENT SEARCH */}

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
