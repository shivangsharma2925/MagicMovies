import { Link } from "react-router-dom";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faArrowLeft } from "@fortawesome/free-solid-svg-icons";
import logo from "../../assets/logo.png";
import ThemeToggle from "../../utils/ThemeToggle";
import "../../styling/Chrome.css";

/**
 * Slim header for login, register, verify-email and reset-password: just the brand, a
 * theme toggle and a way back. No search, genres or account menu, so nothing pulls
 * people away while they finish the form.
 */
export default function AuthHeader() {
  return (
    <header className="auth-header">
      <Link to="/" className="auth-header-brand" aria-label="Magic Stream home">
        <img src={logo} alt="" className="auth-header-logo" />
        <span>Magic Stream</span>
      </Link>

      <div className="auth-header-right">
        <Link to="/" className="auth-header-back">
          <FontAwesomeIcon icon={faArrowLeft} />
          <span>Browse movies</span>
        </Link>
        <ThemeToggle className="auth-header-icon" />
      </div>
    </header>
  );
}
