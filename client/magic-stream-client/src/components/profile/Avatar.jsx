import { useState } from "react";
import { avatarUrl } from "../../hook/UseProfile";
import { initialsOf } from "../../utils/profileUtils";

/** Profile picture, falling back to initials on a gradient if there is none (or it fails to load). */
export default function Avatar({ user, size = 48, className = "" }) {
  const src = avatarUrl(user?.avatar_id);
  const [failedSrc, setFailedSrc] = useState(null);
  const showImage = src && failedSrc !== src;

  return (
    <span
      className={`pf-avatar ${className}`}
      style={{ width: size, height: size, fontSize: Math.round(size * 0.38) }}
      aria-hidden="true"
    >
      {showImage ? (
        <img src={src} alt="" onError={() => setFailedSrc(src)} />
      ) : (
        initialsOf(user)
      )}
    </span>
  );
}
