// Small helpers shared by the profile pages.

export const initialsOf = (user) =>
  `${user?.first_name?.[0] ?? ""}${user?.last_name?.[0] ?? ""}`.toUpperCase() ||
  "?";

export const fullName = (user) =>
  [user?.first_name, user?.last_name].filter(Boolean).join(" ");

export const formatDate = (
  iso,
  opts = { year: "numeric", month: "short", day: "numeric" },
) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) || d.getFullYear() < 2000
    ? "—"
    : d.toLocaleDateString(undefined, opts);
};

export const formatDateTime = (iso) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) || d.getFullYear() < 2000
    ? "—"
    : d.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
};

// "Member for 2 years" / "3 months" / "5 days"
export const memberFor = (iso) => {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime()) || d.getFullYear() < 2000) return "";
  const days = Math.max(0, Math.floor((Date.now() - d.getTime()) / 86400000));
  if (days >= 365) {
    const y = Math.floor(days / 365);
    return `${y} year${y > 1 ? "s" : ""}`;
  }
  if (days >= 30) {
    const m = Math.floor(days / 30);
    return `${m} month${m > 1 ? "s" : ""}`;
  }
  return days <= 1 ? "1 day" : `${days} days`;
};

// Rough, readable device name from a user agent: "Chrome on Windows".
export const describeDevice = (ua = "") => {
  const browser = /Edg\//.test(ua)
    ? "Edge"
    : /OPR\//.test(ua)
      ? "Opera"
      : /Firefox\//.test(ua)
        ? "Firefox"
        : /Chrome\//.test(ua)
          ? "Chrome"
          : /Safari\//.test(ua)
            ? "Safari"
            : "Browser";
  const os = /Windows/.test(ua)
    ? "Windows"
    : /iPhone|iPad|iPod/.test(ua)
      ? "iOS"
      : /Android/.test(ua)
        ? "Android"
        : /Mac OS X|Macintosh/.test(ua)
          ? "macOS"
          : /Linux/.test(ua)
            ? "Linux"
            : "Unknown OS";
  const mobile = /Mobile|iPhone|Android/.test(ua);
  return { label: `${browser} on ${os}`, mobile };
};

export const LANGUAGES = [
  { value: "en", label: "English" },
  { value: "hi", label: "हिन्दी (Hindi)" },
];

// Must match the home page rows (Carousel.jsx) and the server's allowed values.
export const RANKING_CATEGORIES = [
  { value: "Excellent", label: "🏆 Excellent" },
  { value: "Good", label: "👍 Good Picks" },
  { value: "Okay", label: "🎭 Okay Watches" },
  { value: "newRelease", label: "✨ Recently Added" },
];
