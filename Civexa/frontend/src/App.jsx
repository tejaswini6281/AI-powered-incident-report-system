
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

import "./App.css";
import heroImage from "./assets/hero.png";

function App() {
  const features = [
    {
      icon: <Camera />,
      title: "Easy Incident Reporting",
      description: "Report accidents, potholes, garbage and other issues with photos and GPS location."
    },
    {
      icon: <BrainCircuit />,
      title: "AI-Powered Analysis",
      description: "Automatically analyze incident images and identify the appropriate issue category."
    },
    {
      icon: <Building2 />,
      title: "Smart Department Routing",
      description: "Connect every report with the appropriate department for faster action."
    },
    {
      icon: <Map />,
      title: "Live Incident Tracking",
      description: "Monitor reported incidents and follow their progress through resolution."
    }
  ];

  return (
    <div className="civexa">

      {/* NAVIGATION */}
      <header className="navbar">
        <a href="#home" className="brand">
          <MapPin size={25} />
          <span>Civexa</span>
        </a>

        <nav className="nav-links">
          <a className="active" href="#home">Home</a>
          <a href="#features">Map</a>
          <a href="#report">Report Issue</a>
          <a href="#about">About</a>
        </nav>

        <div className="nav-right">
          <Globe size={19} />
          <span>EN</span>
          <a href="#login" className="sign-in">Sign In</a>
        </div>

        <button className="mobile-menu" aria-label="Open menu">
          <Menu />
        </button>
      </header>

      {/* HERO SECTION */}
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
            <a href="#report" className="report-btn">
              Report an Issue <ArrowRight size={18} />
            </a>

            <a href="#features" className="map-btn">
              View Map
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

      {/* FEATURES */}
      <section className="features-section" id="features">
        <div className="feature-grid">
          {features.map((feature, index) => (
            <article className="feature-card" key={index}>
              <div className="feature-icon">{feature.icon}</div>
              <h3>{feature.title}</h3>
              <p>{feature.description}</p>
              <a href="#report">
                Explore more <ArrowRight size={15} />
              </a>
            </article>
          ))}
        </div>
      </section>

      {/* FOOTER */}
      <footer className="footer">
        <a href="#home" className="brand">
          <MapPin />
          <span>Civexa</span>
        </a>

        <p>Building better communities through technology.</p>
        <span>© 2026 Civexa. All rights reserved.</span>
      </footer>

      {/* FLOATING ACTIONS */}
      <div className="floating-actions">
        <a href="#about" aria-label="Contact support">
          <MessageCircle />
        </a>
        <a href="#report" aria-label="Report an incident">
          <Plus />
        </a>
      </div>

    </div>
  );
}

export default App;
