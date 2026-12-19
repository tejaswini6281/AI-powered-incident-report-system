
import {
  MapPin,
  Globe,
  Menu,
  ArrowRight,
  Camera,
  BrainCircuit,
  Building2,
  ShieldCheck,
  Map,
  MessageCircle,
  Plus,
  CheckCircle2
} from "lucide-react";

import {
  Routes,
  Route,
  Link,
  Navigate
} from "react-router-dom";

import { useAuth } from "./context/AuthContext";
import IncidentDetails from "./pages/IncidentDetails";
import Login from "./pages/Login";
import Register from "./pages/Register";
import CitizenDashboard from "./pages/CitizenDashboard";
import AdminDashboard from "./pages/AdminDashboard";
import OfficerDashboard from "./pages/OfficerDashboard";
import ReportIncident from "./pages/ReportIncident";

import "./App.css";
import "./pages/IncidentDetails.css";
import heroImage from "./assets/hero.jpeg";


function PrivateRoute({ children, role }) {
  const { user } = useAuth();

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  if (role && user.role !== role) {
    return <Navigate to="/login" replace />;
  }

  return children;
}


function LandingPage() {
  const features = [
    {
      icon: <Camera />,
      title: "Easy Incident Reporting",
      description: "Report accidents, potholes, garbage and other issues with photos and GPS location."
    },
    {
      icon: <BrainCircuit />,
      title: "AI-Powered Analysis",
      description: "Analyze incident details and identify the appropriate issue category."
    },
    {
      icon: <Building2 />,
      title: "Smart Department Routing",
      description: "Connect every report with the appropriate government department."
    },
    {
      icon: <Map />,
      title: "Live Incident Tracking",
      description: "Monitor reported incidents and follow their progress through resolution."
    }
  ];

  return (
    <div className="civexa">

      <header className="navbar">
        <a href="#home" className="brand">
          <MapPin size={25} />
          <span>Civexa</span>
        </a>

        <nav className="nav-links">
          <a className="active" href="#home">Home</a>
          <a href="#features">Features</a>
          <a href="#about">About</a>
        </nav>

        <div className="nav-right">
          <Globe size={19} />
          <span>EN</span>
          <Link to="/login" className="sign-in">Sign In</Link>
          <Link to="/register" className="sign-in">Register</Link>
        </div>

        <button className="mobile-menu" aria-label="Open menu">
          <Menu />
        </button>
      </header>

      <section className="hero" id="home">
        <div className="hero-content">
          <div className="hero-badge">
            <ShieldCheck size={16} />
            SMARTER COMMUNITIES, BETTER TOMORROW
          </div>

          <h1>
            Empowering Citizens to Build
            <span className="green-text"> Better </span>
            <span className="teal-text">Communities</span>
          </h1>

          <div className="hero-buttons">
            <Link to="/login" className="report-btn">
              Report an Issue <ArrowRight size={18} />
            </Link>

            <a href="#features" className="map-btn">
              Explore Features
            </a>
          </div>

          <div className="hero-note">
            <CheckCircle2 size={17} />
            Your voice matters. Every report makes a difference.
          </div>
        </div>

        <div className="hero-image-wrapper">
          <img
            src={heroImage}
            alt="Modern city street and urban community"
            className="hero-image"
          />
          <div className="image-caption">
            <MapPin size={17} />
            Building safer communities together
          </div>
        </div>
      </section>

      <section className="features-section" id="features">
        <div className="feature-grid">
          {features.map((feature, index) => (
            <article className="feature-card" key={index}>
              <div className="feature-icon">{feature.icon}</div>
              <h3>{feature.title}</h3>
              <p>{feature.description}</p>
              <Link to="/login">
                Explore more <ArrowRight size={15} />
              </Link>
            </article>
          ))}
        </div>
      </section>

      <footer className="footer" id="about">
        <a href="#home" className="brand">
          <MapPin />
          <span>Civexa</span>
        </a>

        <p>Building better communities through technology.</p>
        <span>© 2026 Civexa. All rights reserved.</span>
      </footer>

      <div className="floating-actions">
        <a href="#about" aria-label="Contact support">
          <MessageCircle />
        </a>
        <Link to="/login" aria-label="Report an incident">
          <Plus />
        </Link>
      </div>

    </div>
  );
}


function App() {
  return (
    <Routes>
      <Route path="/" element={<LandingPage />} />

      <Route path="/login" element={<Login />} />
      <Route path="/register" element={<Register />} />

      <Route
        path="/citizen"
        element={
          <PrivateRoute role="citizen">
            <CitizenDashboard />
          </PrivateRoute>
        }
      />
      <Route
  path="/citizen/reports/:incidentId"
  element={
    <PrivateRoute role="citizen">
      <IncidentDetails />
    </PrivateRoute>
  }
/>
      <Route
        path="/report"
        element={
          <PrivateRoute role="citizen">
            <ReportIncident />
          </PrivateRoute>
        }
      />

      <Route
        path="/admin"
        element={
          <PrivateRoute role="admin">
            <AdminDashboard />
          </PrivateRoute>
        }
      />

      <Route
        path="/officer"
        element={
          <PrivateRoute role="officer">
            <OfficerDashboard />
          </PrivateRoute>
        }
      />

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export default App;
