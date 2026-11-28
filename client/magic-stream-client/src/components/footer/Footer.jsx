import { Link } from "react-router-dom";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faClapperboard } from "@fortawesome/free-solid-svg-icons";
import "../../styling/Chrome.css";

// Items without `to` have no page yet: they render as plain text marked "coming soon".
const SECTIONS = [
  {
    title: "Explore",
    links: [
      { label: "Home", to: "/" },
      { label: "Discover Movies" },
      { label: "Recommendations", to: "/recommended" },
      { label: "Genres" },
    ],
  },
  {
    title: "Your Library",
    links: [
      { label: "Watchlist", to: "/watchlist" },
      { label: "Watched Movies", to: "/profile/movies/watched" },
      { label: "My Reviews", to: "/profile/movies/reviews" },
      { label: "Profile", to: "/profile" },
    ],
  },
  {
    title: "Information",
    links: [{ label: "About Us" }, { label: "Contact" }],
  },
  {
    title: "Legal",
    links: [{ label: "Privacy Policy" }, { label: "Terms of Service" }],
  },
];

const LEGAL = SECTIONS.find((s) => s.title === "Legal").links;

function FooterLink({ label, to }) {
  if (to) {
    return (
      <Link to={to} className="ft-link">
        {label}
      </Link>
    );
  }
  return (
    <span className="ft-link ft-link-soon" title="Coming soon" aria-disabled="true">
      {label}
    </span>
  );
}

/**
 * Site footer. `compact` (used on login/register pages) shows only the copyright
 * and legal links.
 */
export default function Footer({ compact = false }) {
  const year = new Date().getFullYear();

  if (compact) {
    return (
      <footer className="ft ft-compact">
        <span>© {year} Magic Stream</span>
        <nav aria-label="Legal" className="ft-compact-links">
          {LEGAL.map((l) => (
            <FooterLink key={l.label} {...l} />
          ))}
        </nav>
      </footer>
    );
  }

  return (
    <footer className="ft">
      <div className="ft-inner">
        <div className="ft-brand">
          <Link to="/" className="ft-brand-name">
            <FontAwesomeIcon icon={faClapperboard} />
            Magic Stream
          </Link>
          <p className="ft-tagline">
            Discover movies, explore recommendations, and keep track of your movie journey.
          </p>
        </div>

        <div className="ft-grid">
          {SECTIONS.map((section) => (
            <nav key={section.title} className="ft-col" aria-label={section.title}>
              <h2 className="ft-heading">{section.title}</h2>
              <ul>
                {section.links.map((l) => (
                  <li key={l.label}>
                    <FooterLink {...l} />
                  </li>
                ))}
              </ul>
            </nav>
          ))}
        </div>

        <div className="ft-bottom">© {year} Magic Stream</div>
      </div>
    </footer>
  );
}
