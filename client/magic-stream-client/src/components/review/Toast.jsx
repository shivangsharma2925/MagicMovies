import { useEffect } from "react";
import { createPortal } from "react-dom";

/** Small auto-dismissing confirmation shown after a review is posted, edited or deleted. */
export default function Toast({ message, onDone, duration = 3200 }) {
  useEffect(() => {
    if (!message) return undefined;
    const t = setTimeout(onDone, duration);
    return () => clearTimeout(t);
  }, [message, onDone, duration]);

  if (!message) return null;

  return createPortal(
    <div className="rv-toast" role="status" aria-live="polite">
      {message}
    </div>,
    document.body,
  );
}
