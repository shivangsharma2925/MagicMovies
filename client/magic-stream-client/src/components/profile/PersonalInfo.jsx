import { useCallback, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import {
  faCamera,
  faCircleCheck,
  faLock,
  faPen,
  faTrashCan,
} from "@fortawesome/free-solid-svg-icons";
import UseAuth from "../../hook/UseAuth";
import {
  apiError,
  useDeleteAvatar,
  useUpdateProfile,
  useUploadAvatar,
} from "../../hook/UseProfile";
import { formatDate, fullName, memberFor } from "../../utils/profileUtils";
import Toast from "../review/Toast";
import Avatar from "./Avatar";
import AvatarCropDialog from "./AvatarCropDialog";

const MAX_SOURCE_BYTES = 5 * 1024 * 1024; // the cropped upload is far smaller

function Row({ label, children, action }) {
  return (
    <div className="pf-row-field">
      <div className="pf-field-label">{label}</div>
      <div className="pf-field-value">{children}</div>
      {action && <div className="pf-field-action">{action}</div>}
    </div>
  );
}

export default function PersonalInfo() {
  const { auth } = UseAuth();
  const [toast, setToast] = useState("");
  const clearToast = useCallback(() => setToast(""), []);

  // avatar
  const fileRef = useRef(null);
  const [cropFile, setCropFile] = useState(null);
  const [avatarError, setAvatarError] = useState("");
  const upload = useUploadAvatar();
  const removeAvatar = useDeleteAvatar();

  // name
  const [editingName, setEditingName] = useState(false);
  const [first, setFirst] = useState("");
  const [last, setLast] = useState("");
  const [nameError, setNameError] = useState("");
  const updateProfile = useUpdateProfile();

  const pickFile = (e) => {
    const f = e.target.files?.[0];
    e.target.value = ""; // allow re-picking the same file
    if (!f) return;
    if (!/^image\/(jpeg|png|webp)$/.test(f.type)) {
      setAvatarError("Please choose a JPEG, PNG or WebP image.");
      return;
    }
    if (f.size > MAX_SOURCE_BYTES) {
      setAvatarError("That image is over 5 MB. Please choose a smaller one.");
      return;
    }
    setAvatarError("");
    setCropFile(f);
  };

  const saveAvatar = async (blob) => {
    try {
      await upload.mutateAsync(blob);
      setCropFile(null);
      setToast("📸 Profile photo updated");
    } catch (err) {
      setCropFile(null);
      setAvatarError(
        apiError(err, "Couldn't upload your photo. Please try again."),
      );
    }
  };

  const deleteAvatar = async () => {
    try {
      await removeAvatar.mutateAsync();
      setToast("Profile photo removed");
    } catch (err) {
      setAvatarError(apiError(err, "Couldn't remove your photo."));
    }
  };

  const startEditName = () => {
    setFirst(auth?.first_name ?? "");
    setLast(auth?.last_name ?? "");
    setNameError("");
    setEditingName(true);
  };

  const saveName = async (e) => {
    e.preventDefault();
    const f = first.trim();
    const l = last.trim();
    if (f.length < 2 || l.length < 2) {
      setNameError("First and last name need at least 2 characters.");
      return;
    }
    try {
      await updateProfile.mutateAsync({ first_name: f, last_name: l });
      setEditingName(false);
      setToast("✅ Name updated");
    } catch (err) {
      setNameError(apiError(err, "Couldn't update your name."));
    }
  };

  return (
    <div className="pf-page">
      <header className="pf-page-head">
        <h2>Personal information</h2>
        <p>Manage how you appear on Magic Stream.</p>
      </header>

      <div className="pf-panel pf-fields">
        <Row
          label="Profile picture"
          action={
            <div className="pf-actions">
              <button
                type="button"
                className="pf-btn pf-btn-ghost"
                onClick={() => fileRef.current?.click()}
                disabled={upload.isPending}
              >
                <FontAwesomeIcon icon={faCamera} />{" "}
                {auth?.avatar_id ? "Change" : "Upload"}
              </button>
              {auth?.avatar_id && (
                <button
                  type="button"
                  className="pf-btn pf-btn-danger-ghost"
                  onClick={deleteAvatar}
                  disabled={removeAvatar.isPending}
                >
                  <FontAwesomeIcon icon={faTrashCan} /> Remove
                </button>
              )}
            </div>
          }
        >
          <div className="pf-avatar-row">
            <Avatar user={auth} size={64} />
            <span className="pf-muted pf-small">
              JPEG, PNG or WebP. You can crop it before saving.
            </span>
          </div>
          {avatarError && (
            <div className="pf-inline-error" role="alert">
              {avatarError}
            </div>
          )}
          <input
            ref={fileRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            hidden
            onChange={pickFile}
          />
        </Row>

        <Row
          label="Full name"
          action={
            !editingName && (
              <button
                type="button"
                className="pf-btn pf-btn-ghost"
                onClick={startEditName}
              >
                <FontAwesomeIcon icon={faPen} /> Edit
              </button>
            )
          }
        >
          {editingName ? (
            <form className="pf-name-form" onSubmit={saveName} noValidate>
              <div className="pf-input-pair">
                <label className="pf-input-wrap">
                  <span>First name</span>
                  <input
                    className="pf-input"
                    value={first}
                    onChange={(e) => setFirst(e.target.value)}
                    maxLength={100}
                    autoComplete="given-name"
                    autoFocus
                  />
                </label>
                <label className="pf-input-wrap">
                  <span>Last name</span>
                  <input
                    className="pf-input"
                    value={last}
                    onChange={(e) => setLast(e.target.value)}
                    maxLength={100}
                    autoComplete="family-name"
                  />
                </label>
              </div>
              {nameError && (
                <div className="pf-inline-error" role="alert">
                  {nameError}
                </div>
              )}
              <div className="pf-actions">
                <button
                  type="submit"
                  className="pf-btn pf-btn-primary"
                  disabled={updateProfile.isPending}
                >
                  {updateProfile.isPending ? "Saving…" : "Save"}
                </button>
                <button
                  type="button"
                  className="pf-btn pf-btn-ghost"
                  onClick={() => setEditingName(false)}
                >
                  Cancel
                </button>
              </div>
              <p className="pf-muted pf-small">
                Your reviews show your first name and last initial.
              </p>
            </form>
          ) : (
            <span className="pf-strong">{fullName(auth)}</span>
          )}
        </Row>

        <Row label="Email">
          <span className="pf-strong">{auth?.email}</span>
          <span className="pf-chip pf-chip-ok">
            <FontAwesomeIcon icon={faCircleCheck} /> Verified
          </span>
          <div className="pf-muted pf-small">
            Your sign-in email can't be changed.
          </div>
        </Row>

        <Row
          label="Password"
          action={
            <Link
              to="/profile/security#password"
              className="pf-btn pf-btn-ghost"
            >
              <FontAwesomeIcon icon={faLock} /> Change password
            </Link>
          }
        >
          <span
            className="pf-strong pf-password-dots"
            aria-label="Password hidden"
          >
            ••••••••••
          </span>
        </Row>

        <Row label="Account created">
          <span className="pf-strong">
            {formatDate(auth?.created_at, { dateStyle: "long" })}
          </span>
          {memberFor(auth?.created_at) && (
            <div className="pf-muted pf-small">
              Member for {memberFor(auth?.created_at)}
            </div>
          )}
        </Row>
      </div>

      {cropFile && (
        <AvatarCropDialog
          file={cropFile}
          saving={upload.isPending}
          onCancel={() => setCropFile(null)}
          onConfirm={saveAvatar}
        />
      )}
      <Toast message={toast} onDone={clearToast} />
    </div>
  );
}
