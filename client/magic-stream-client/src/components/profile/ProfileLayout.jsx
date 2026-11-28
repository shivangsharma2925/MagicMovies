import {
  Link,
  NavLink,
  Outlet,
  useLocation,
  useNavigate,
} from "react-router-dom";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import {
  faArrowLeft,
  faArrowRightFromBracket,
  faChevronRight,
  faCircleCheck,
  faClapperboard,
  faGear,
  faShieldHalved,
  faTableCellsLarge,
  faUser,
} from "@fortawesome/free-solid-svg-icons";
import UseAuth from "../../hook/UseAuth";
import { useProfileOverview } from "../../hook/UseProfile";
import { formatCount } from "../../utils/ratingScale";
import { fullName } from "../../utils/profileUtils";
import PageTitle from "../../utils/PageTitle";
import Avatar from "./Avatar";
import "../../styling/Profile.css";

const NAV = [
  { to: "/profile", label: "Overview", icon: faTableCellsLarge, end: true },
  { to: "/profile/personal", label: "Personal Information", icon: faUser },
  { to: "/profile/movies", label: "My Movies", icon: faClapperboard },
  { to: "/profile/preferences", label: "Preferences", icon: faGear },
  { to: "/profile/security", label: "Security", icon: faShieldHalved },
];

/**
 * Profile shell: account card + section nav on the left, the section on the right.
 * On phones the card is the landing screen; sections open full-width with a back link.
 */
export default function ProfileLayout() {
  const { auth, logout } = UseAuth();
  const { data } = useProfileOverview();
  const { pathname } = useLocation();
  const navigate = useNavigate();

  // auth is kept current by every profile mutation, so it is the source of truth here.
  const user = auth;
  const stats = data?.stats;
  const isOverview = pathname.replace(/\/$/, "") === "/profile";

  const handleLogout = async () => {
    await logout();
    navigate("/");
  };

  const STATS = [
    { label: "Watched", value: stats?.watched, to: "/profile/movies/watched" },
    {
      label: "Watchlist",
      value: stats?.watchlist,
      to: "/profile/movies/watchlist",
    },
    { label: "Reviews", value: stats?.reviews, to: "/profile/movies/reviews" },
  ];

  return (
    <div className={`pf-shell ${isOverview ? "is-overview" : "is-sub"}`}>
      <PageTitle title="Your profile" />

      <aside className="pf-sidebar" aria-label="Profile">
        <div className="pf-card-account">
          <div className="pf-account">
            <Avatar user={user} size={76} />
            <div className="pf-account-text">
              <h1 className="pf-account-name">{fullName(user)}</h1>
              <div className="pf-account-email">{user?.email}</div>
              {user?.is_verified !== false && (
                <span className="pf-badge-verified">
                  <FontAwesomeIcon icon={faCircleCheck} /> Verified account
                </span>
              )}
            </div>
          </div>

          <div className="pf-stats">
            {STATS.map((s) => (
              <Link key={s.label} to={s.to} className="pf-stat">
                <span className="pf-stat-value">
                  {s.value === undefined ? (
                    <span className="pf-skel pf-skel-num" />
                  ) : (
                    formatCount(s.value)
                  )}
                </span>
                <span className="pf-stat-label">{s.label}</span>
              </Link>
            ))}
          </div>

          <nav className="pf-nav" aria-label="Profile sections">
            {NAV.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  `pf-nav-link${isActive ? " active" : ""}`
                }
              >
                <FontAwesomeIcon icon={item.icon} fixedWidth />
                <span>{item.label}</span>
                <FontAwesomeIcon
                  icon={faChevronRight}
                  className="pf-nav-chevron"
                />
              </NavLink>
            ))}
            <button
              type="button"
              className="pf-nav-link pf-nav-logout"
              onClick={handleLogout}
            >
              <FontAwesomeIcon icon={faArrowRightFromBracket} fixedWidth />
              <span>Logout</span>
            </button>
          </nav>
        </div>
      </aside>

      <main className="pf-main">
        {!isOverview && (
          <Link to="/profile" className="pf-back">
            <FontAwesomeIcon icon={faArrowLeft} /> Profile
          </Link>
        )}
        <Outlet />
      </main>
    </div>
  );
}
