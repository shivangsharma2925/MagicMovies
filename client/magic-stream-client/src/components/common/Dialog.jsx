import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faXmark } from "@fortawesome/free-solid-svg-icons";
// The dialog owns its styles, so it looks right on any page that uses it.
import "../../styling/Dialog.css";

const FOCUSABLE =
  'button:not([disabled]), [href], input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * The app's single modal component. Every modal (search, watchlists, reviews, account,
 * AI finder…) is built on it so they all look and behave the same.
 *
 * Accessible modal shell: rendered in a portal, traps focus, closes on Escape or backdrop
 * click (via onRequestClose, so the caller can guard unsaved changes), locks page scroll
 * and returns focus to the element that opened it.
 *
 * Props
 *  - title          required, used as the accessible name (can be hidden with hideTitle)
 *  - subtitle       optional line under the title
 *  - media          optional element left of the title (poster, icon…)
 *  - header         optional custom header content that replaces the title block
 *                   (e.g. the search input); the title is still announced to screen readers
 *  - hideTitle      keep the title for screen readers only
 *  - footer         optional action row
 *  - size           "sm" | "md" | "lg" | "xl"
 *  - placement      "center" | "top" (top suits search-style dialogs)
 *  - tone           "default" | "danger" (red border for destructive dialogs)
 *  - busy           true while saving: Escape, backdrop and the close button are ignored
 *  - initialFocusRef element to focus on open (defaults to the first focusable element)
 *  - className / bodyClassName extra classes for the panel / body
 */
export default function Dialog({
  title,
  subtitle,
  media,
  header,
  hideTitle = false,
  onRequestClose,
  children,
  footer,
  size = "md",
  placement = "center",
  tone = "default",
  busy = false,
  initialFocusRef,
  className = "",
  bodyClassName = "",
}) {
  const panelRef = useRef(null);
  const titleId = useId();
  // Remember who opened the dialog. Read during the first render, because a child with
  // autoFocus moves focus into the dialog before the effect below runs.
  const [opener] = useState(() => document.activeElement);
  console.log(hideTitle);
  useEffect(() => {
    // Remove the overflow of the parent so that scrolling does not scroll the parent
    const panel = panelRef.current;
    const { overflow } = document.body.style;
    document.body.style.overflow = "hidden";

    // Focus the requested element, or the first control inside the dialog, unless a child
    // already took focus (autoFocus).
    const t = setTimeout(() => {
      if (initialFocusRef?.current) {
        initialFocusRef.current.focus();
      } else if (!panelRef.current?.contains(document.activeElement)) {
        panelRef.current?.querySelector(FOCUSABLE)?.focus();
      }
    }, 0);

    return () => {
      clearTimeout(t);
      document.body.style.overflow = overflow;
      // return the focus to the parent element again which has triggered the event.
      // why in setTimeOut? because cleanup function can run when element is still being removed or in process of removing, so time out defer the execution and till that time element is removed from the DOM.
      setTimeout(() => {
        if (
          !panel?.isConnected &&
          opener?.isConnected &&
          typeof opener.focus === "function"
        ) {
          opener.focus();
        }
      }, 0);
    };
    // Runs once per open: the dialog mounts when opened and unmounts when closed.
  }, [initialFocusRef, opener]);

  const requestClose = () => {
    if (!busy) onRequestClose?.();
  };

  const handleKeyDown = (e) => {
    // pressing esc key closes the modal
    if (e.key === "Escape") {
      e.stopPropagation();
      requestClose();
      return;
    }
    if (e.key !== "Tab") return;

    //n.offsetParent is used to check whether a focusable element is currently rendered in the layout. offsetParent returns the nearest positioned ancestor used for layout. It is usually null for elements that are hidden because display: none or whose hidden ancestor uses display: none.
    const nodes = [...panelRef.current.querySelectorAll(FOCUSABLE)].filter(
      (n) => n.offsetParent !== null,
    );

    // It is the tab key loop so that presisng tab keeps on looping the modals focusable elements and not focus the elements of the currentTarget(parent)
    if (nodes.length === 0) return;
    const first = nodes[0];
    const last = nodes[nodes.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  };

  const titleNode = (
    <h2 id={titleId} className={`dlg-title ${hideTitle ? "dlg-sr-only" : ""}`}>
      {title}
    </h2>
  );

  return createPortal(
    <div
      className={`dlg-backdrop dlg-at-${placement}`}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) requestClose(); //currentTarget = gives the parent event which has triggered the current event
      }}
    >
      <div
        ref={panelRef}
        className={`dlg dlg-${size} dlg-tone-${tone} ${className}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-busy={busy || undefined}
        onKeyDown={handleKeyDown}
      >
        <div className={`dlg-head ${header ? "dlg-head-custom" : ""}`}>
          {media}
          {header ? (
            <>
              {titleNode}
              <div className="dlg-head-content">{header}</div>
            </>
          ) : (
            <div className="dlg-titles">
              {titleNode}
              {subtitle && <div className="dlg-subtitle">{subtitle}</div>}
            </div>
          )}
          <button
            type="button"
            className="dlg-close"
            onClick={requestClose}
            disabled={busy}
            aria-label="Close"
          >
            <FontAwesomeIcon icon={faXmark} />
          </button>
        </div>
        <div className={`dlg-body ${bodyClassName}`}>{children}</div>
        {footer && <div className="dlg-foot">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}
