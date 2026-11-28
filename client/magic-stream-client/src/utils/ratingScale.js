// The 1-5 community rating scale. Names match the editorial ranking names so both
// ratings speak the same language on the movie page.
export const RATING_SCALE = [
  {
    value: 5,
    label: "Excellent",
    emoji: "🤩",
    blurb: "Loved it, a must-watch",
    color: "var(--tone-mint)",
  },
  {
    value: 4,
    label: "Good",
    emoji: "😊",
    blurb: "Really enjoyed it",
    color: "var(--tone-green)",
  },
  {
    value: 3,
    label: "Okay",
    emoji: "😐",
    blurb: "It was fine",
    color: "var(--tone-gold)",
  },
  {
    value: 2,
    label: "Bad",
    emoji: "😕",
    blurb: "Didn't work for me",
    color: "var(--tone-orange)",
  },
  {
    value: 1,
    label: "Terrible",
    emoji: "😖",
    blurb: "Wish I could unwatch it",
    color: "var(--tone-red)",
  },
];

export const REVIEW_MAX_LENGTH = 2000;

export const ratingInfo = (value) =>
  RATING_SCALE.find((r) => r.value === Math.round(value)) ?? null;

// Editorial rankings come from the admin flow by name (e.g. "Excellent").
export const rankingInfoByName = (name) =>
  RATING_SCALE.find(
    (r) => r.label.toLowerCase() === String(name ?? "").toLowerCase(),
  ) ?? null;

//This formats a number into a human-readable format with thousands separators.
// Eg:) 1000 --> 1,000
//      25000	--> 25,000
//      1500000 --> 1,500,000
//      99 -->	99
export const formatCount = (n) => new Intl.NumberFormat().format(n ?? 0);

const rtf = new Intl.RelativeTimeFormat(undefined, { numeric: "auto" });
const UNITS = [
  ["year", 365 * 24 * 3600],
  ["month", 30 * 24 * 3600],
  ["week", 7 * 24 * 3600],
  ["day", 24 * 3600],
  ["hour", 3600],
  ["minute", 60],
];

export const timeAgo = (iso) => {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const seconds = (date.getTime() - Date.now()) / 1000;
  for (const [unit, size] of UNITS) {
    if (Math.abs(seconds) >= size)
      return rtf.format(Math.round(seconds / size), unit);
  }
  return "just now";
};

// Confirmation messages after a review is posted, edited or deleted.
export const REVIEW_TOASTS = {
  created: "🎉 Thanks! Your review is live.",
  saved: "✅ Your review was updated.",
  deleted: "🗑️ Your review was deleted.",
};
