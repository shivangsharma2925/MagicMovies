import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import {
  faCircleCheck,
  faDesktop,
  faEye,
  faEyeSlash,
  faMobileScreen,
  faRightFromBracket,
  faTriangleExclamation,
} from "@fortawesome/free-solid-svg-icons";
import UseAuth from "../../hook/UseAuth";
import {
  apiError,
  useChangePassword,
  useLogoutAll,
  useRevokeSession,
  useSessions,
} from "../../hook/UseProfile";
import { timeAgo } from "../../utils/ratingScale";
import { describeDevice, formatDateTime } from "../../utils/profileUtils";
import Toast from "../review/Toast";
import ConfirmDialog from "../common/ConfirmDialog";

// 0-4 score: length, mixed case, digits, symbols.
const strength = (pw) => {
  if (!pw) return 0;
  let s = 0;
  if (pw.length >= 8) s++;
  if (pw.length >= 12) s++;
  if (/[a-z]/.test(pw) && /[A-Z]/.test(pw)) s++;
  if (/\d/.test(pw) && /[^A-Za-z0-9]/.test(pw)) s++;
  return Math.min(4, s);
};
const STRENGTH = ["Too weak", "Weak", "Fair", "Good", "Strong"];

function PasswordField({
  id,
  label,
  value,
  onChange,
  autoComplete,
  show,
  onToggle,
}) {
  return (
    <label className="pf-input-wrap" htmlFor={id}>
      <span>{label}</span>
      <span className="pf-password">
        <input
          id={id}
          className="pf-input"
          type={show ? "text" : "password"}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          autoComplete={autoComplete}
          maxLength={72}
        />
        <button
          type="button"
          className="pf-password-toggle"
          onClick={onToggle}
          aria-label={show ? "Hide password" : "Show password"}
        >
          <FontAwesomeIcon icon={show ? faEyeSlash : faEye} />
        </button>
      </span>
    </label>
  );
}

function ChangePasswordForm({ onToast }) {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [show, setShow] = useState(false);
  const [error, setError] = useState("");
  const change = useChangePassword();

  const score = strength(next);
  const mismatch = confirm.length > 0 && confirm !== next;

  const submit = async (e) => {
    e.preventDefault();
    setError("");
    if (!current) return setError("Enter your current password.");
    if (next.length < 6)
      return setError("New password must be at least 6 characters.");
    if (next !== confirm) return setError("The new passwords don't match.");
    if (next === current)
      return setError("Choose a password you aren't using now.");
    try {
      const res = await change.mutateAsync({
        current_password: current,
        new_password: next,
      });
      setCurrent("");
      setNext("");
      setConfirm("");
      const n = res.other_sessions_revoked ?? 0;
      onToast(
        `🔒 Password changed${n ? `. Signed out of ${n} other device${n > 1 ? "s" : ""}` : ""}`,
      );
    } catch (err) {
      setError(apiError(err, "Couldn't change your password."));
    }
  };

  return (
    <form className="pf-password-form" onSubmit={submit} noValidate>
      <PasswordField
        id="pw-current"
        label="Current password"
        value={current}
        onChange={setCurrent}
        autoComplete="current-password"
        show={show}
        onToggle={() => setShow((s) => !s)}
      />
      <PasswordField
        id="pw-new"
        label="New password"
        value={next}
        onChange={setNext}
        autoComplete="new-password"
        show={show}
        onToggle={() => setShow((s) => !s)}
      />
      {next && (
        <div className="pf-strength" aria-live="polite">
          <span className="pf-strength-bar">
            {[0, 1, 2, 3].map((i) => (
              <span key={i} className={i < score ? `on s${score}` : ""} />
            ))}
          </span>
          <span className="pf-small">{STRENGTH[score]}</span>
        </div>
      )}
      <PasswordField
        id="pw-confirm"
        label="Confirm new password"
        value={confirm}
        onChange={setConfirm}
        autoComplete="new-password"
        show={show}
        onToggle={() => setShow((s) => !s)}
      />
      {mismatch && <div className="pf-inline-error">Passwords don't match</div>}
      {error && (
        <div className="pf-inline-error" role="alert">
          {error}
        </div>
      )}
      <div className="pf-actions">
        <button
          type="submit"
          className="pf-btn pf-btn-primary"
          disabled={change.isPending}
        >
          {change.isPending ? "Updating…" : "Update password"}
        </button>
      </div>
      <p className="pf-muted pf-small">
        You'll stay signed in here; other devices will be signed out.
      </p>
    </form>
  );
}

function Sessions({ onToast }) {
  const { data: sessions = [], isLoading, isError } = useSessions();
  const revoke = useRevokeSession();
  const logoutAll = useLogoutAll();
  const { setAuth } = UseAuth();
  const navigate = useNavigate();
  const [confirmAll, setConfirmAll] = useState(false);

  const signOutAll = async () => {
    try {
      await logoutAll.mutateAsync();
    } finally {
      setConfirmAll(false);
      setAuth(null);
      navigate("/login", { replace: true });
    }
  };

  const revokeOne = async (s) => {
    try {
      const res = await revoke.mutateAsync(s.id);
      if (res.current) {
        setAuth(null);
        navigate("/login", { replace: true });
      } else {
        onToast(`Signed out ${describeDevice(s.user_agent).label}`);
      }
    } catch (err) {
      onToast(apiError(err, "Couldn't sign out that device."));
    }
  };

  return (
    <>
      {isLoading ? (
        <div className="pf-skel" style={{ height: 120, borderRadius: 12 }} />
      ) : isError ? (
        <p className="pf-muted">We couldn't load your devices.</p>
      ) : (
        <ul className="pf-sessions">
          {sessions.map((s) => {
            const d = describeDevice(s.user_agent);
            return (
              <li key={s.id} className="pf-session">
                <span className="pf-session-icon" aria-hidden="true">
                  <FontAwesomeIcon
                    icon={d.mobile ? faMobileScreen : faDesktop}
                  />
                </span>
                <div className="pf-session-text">
                  <div className="pf-strong">
                    {d.label}
                    {s.current && (
                      <span className="pf-chip pf-chip-ok">This device</span>
                    )}
                  </div>
                  <div className="pf-muted pf-small">
                    {s.ip || "Unknown IP"} · Active {timeAgo(s.last_used_at)} ·
                    Signed in {formatDateTime(s.created_at)}
                  </div>
                </div>
                {!s.current && (
                  <button
                    type="button"
                    className="pf-btn pf-btn-sm pf-btn-ghost"
                    onClick={() => revokeOne(s)}
                    disabled={revoke.isPending}
                  >
                    Sign out
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}

      <div className="pf-actions">
        <button
          type="button"
          className="pf-btn pf-btn-danger-ghost"
          onClick={() => setConfirmAll(true)}
        >
          <FontAwesomeIcon icon={faRightFromBracket} /> Log out of all devices
        </button>
      </div>

      {confirmAll && (
        <ConfirmDialog
          title="Log out everywhere?"
          message="You'll be signed out on every device, including this one, and will need to sign in again."
          confirmLabel="Log out everywhere"
          busyLabel="Logging out…"
          busy={logoutAll.isPending}
          onConfirm={signOutAll}
          onCancel={() => setConfirmAll(false)}
        />
      )}
    </>
  );
}

export default function Security() {
  const { auth } = UseAuth();
  const { hash } = useLocation();
  const passwordRef = useRef(null);
  const [toast, setToast] = useState("");
  const clearToast = useCallback(() => setToast(""), []);

  // /profile/security#password (from Personal information) jumps to the form.
  useEffect(() => {
    if (hash === "#password") {
      passwordRef.current?.scrollIntoView({
        behavior: "smooth",
        block: "start",
      });
      passwordRef.current
        ?.querySelector("input")
        ?.focus({ preventScroll: true });
    }
  }, [hash]);

  return (
    <div className="pf-page">
      <header className="pf-page-head">
        <h2>Security</h2>
        <p>Keep your account safe.</p>
      </header>

      <section className="pf-panel">
        <div className="pf-panel-head">
          <h3>Account status</h3>
        </div>
        <div className="pf-status-grid">
          <div className="pf-status">
            <span className="pf-status-label">Email verification</span>
            {auth?.is_verified !== false ? (
              <span className="pf-chip pf-chip-ok">
                <FontAwesomeIcon icon={faCircleCheck} /> Verified
              </span>
            ) : (
              <span className="pf-chip pf-chip-warn">Not verified</span>
            )}
            <span className="pf-muted pf-small overflow-wrap-anywhere">{auth?.email}</span>
          </div>
          <div className="pf-status">
            <span className="pf-status-label">Current sign-in</span>
            <span className="pf-strong">
              {auth?.last_login_at ? formatDateTime(auth.last_login_at) : "—"}
            </span>
          </div>
          <div className="pf-status">
            <span className="pf-status-label">Previous sign-in</span>
            <span className="pf-strong">
              {auth?.previous_login_at
                ? formatDateTime(auth.previous_login_at)
                : "—"}
            </span>
            <span className="pf-muted pf-small">
              Don't recognise it? Change your password.
            </span>
          </div>
        </div>
      </section>

      <section className="pf-panel" id="password" ref={passwordRef}>
        <div className="pf-panel-head">
          <h3>Change password</h3>
        </div>
        <ChangePasswordForm onToast={setToast} />
      </section>

      <section className="pf-panel">
        <div className="pf-panel-head">
          <h3>Where you're signed in</h3>
        </div>
        <Sessions onToast={setToast} />
      </section>

      <section className="pf-panel pf-danger-zone">
        <div className="pf-panel-head">
          <h3>
            <FontAwesomeIcon icon={faTriangleExclamation} /> Delete account
          </h3>
        </div>
        <p className="pf-muted">
          Permanently delete your account, watchlists, watch history, reviews
          and profile photo. This can't be undone.
        </p>
        <div className="pf-actions">
          <Link to="/account/delete" className="pf-btn pf-btn-danger">
            Delete my account
          </Link>
        </div>
      </section>

      <Toast message={toast} onDone={clearToast} />
    </div>
  );
}
