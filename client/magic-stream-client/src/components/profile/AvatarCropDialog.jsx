import { useEffect, useRef, useState } from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import {
  faMagnifyingGlassMinus,
  faMagnifyingGlassPlus,
} from "@fortawesome/free-solid-svg-icons";
import Dialog from "../common/Dialog";

const VIEW = 260; // crop circle size on screen (px)
const OUT = 320; // uploaded image size (px)

const clamp = (v, min, max) => Math.min(max, Math.max(min, v));

/**
 * Drag to position and zoom an image inside a circle, then export a square JPEG.
 * Arrow keys pan, + / - zoom.
 */
export default function AvatarCropDialog({
  file,
  onCancel,
  onConfirm,
  saving,
}) {
  const [src, setSrc] = useState(null); //src is the image data that the browser can display.
  const [img, setImg] = useState(null); //img is the actual HTML image element after it has loaded.
  const [zoom, setZoom] = useState(1); //Current zoom level
  const [pos, setPos] = useState({ x: 0, y: 0 }); //Image's X and Y position
  const drag = useRef(null);

  // Read the chosen file as a data URL (no object URL to revoke, safe under StrictMode).
  useEffect(() => {
    let cancelled = false;
    const reader = new FileReader(); //FileReader is a browser API that allows us to read files selected through an HTML file input.When a user selects an image, JavaScript receives a File object. We cannot directly use that File object as an image URL. So we use FileReader.
    reader.readAsDataURL(file); //This converts the file into a Base64 Data URL.
    reader.onload = () => {
      if (!cancelled) setSrc(reader.result);
    };
    return () => {
      cancelled = true; //Mark the operation as cancelled.
      reader.abort();
    };
  }, [file]);

  //base represents the minimum scaling needed to cover the crop area.
  const base = img
    ? Math.max(VIEW / img.naturalWidth, VIEW / img.naturalHeight)
    : 1;
  const scale = base * zoom;
  const w = img ? img.naturalWidth * scale : VIEW;
  const h = img ? img.naturalHeight * scale : VIEW;

  // Keep the circle fully covered by the image.
  const fit = (p, ww = w, hh = h) => ({
    x: clamp(p.x, VIEW - ww, 0),
    y: clamp(p.y, VIEW - hh, 0),
  });

  const onLoad = (e) => {
    const el = e.currentTarget;
    const s = Math.max(VIEW / el.naturalWidth, VIEW / el.naturalHeight);
    setImg(el);
    setPos({
      x: (VIEW - el.naturalWidth * s) / 2,
      y: (VIEW - el.naturalHeight * s) / 2,
    });
  };

  const changeZoom = (next) => {
    if (!img) return;
    const z = clamp(next, 1, 4);
    const ns = base * z;
    // zoom around the centre of the circle
    const cx = (VIEW / 2 - pos.x) / scale;
    const cy = (VIEW / 2 - pos.y) / scale;
    const nw = img.naturalWidth * ns;
    const nh = img.naturalHeight * ns;
    setZoom(z);
    setPos(fit({ x: VIEW / 2 - cx * ns, y: VIEW / 2 - cy * ns }, nw, nh));
  };

  const onPointerDown = (e) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { x: e.clientX - pos.x, y: e.clientY - pos.y };
  };
  const onPointerMove = (e) => {
    if (!drag.current) return;
    setPos(
      fit({ x: e.clientX - drag.current.x, y: e.clientY - drag.current.y }),
    );
  };
  const onPointerUp = () => {
    drag.current = null;
  };

  const onKeyDown = (e) => {
    const step = e.shiftKey ? 20 : 6;
    const moves = {
      ArrowLeft: [step, 0],
      ArrowRight: [-step, 0],
      ArrowUp: [0, step],
      ArrowDown: [0, -step],
    };
    if (moves[e.key]) {
      e.preventDefault();
      setPos((p) =>
        fit({ x: p.x + moves[e.key][0], y: p.y + moves[e.key][1] }),
      );
    } else if (e.key === "+" || e.key === "=") {
      changeZoom(zoom + 0.1);
    } else if (e.key === "-") {
      changeZoom(zoom - 0.1);
    }
  };

  const confirm = () => {
    const canvas = document.createElement("canvas");
    canvas.width = OUT;
    canvas.height = OUT;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#ffffff"; // transparent PNGs get a white background
    ctx.fillRect(0, 0, OUT, OUT);
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(
      img,
      -pos.x / scale,
      -pos.y / scale,
      VIEW / scale,
      VIEW / scale,
      0,
      0,
      OUT,
      OUT,
    );
    canvas.toBlob((blob) => blob && onConfirm(blob), "image/jpeg", 0.9);
  };

  return (
    <Dialog
      title="Position your photo"
      subtitle="Drag to move, use the slider to zoom"
      onRequestClose={() => !saving && onCancel()}
      footer={
        <>
          <div className="dlg-spacer" />
          <button
            type="button"
            className="dlg-btn dlg-btn-ghost"
            onClick={onCancel}
            disabled={saving}
          >
            Cancel
          </button>
          <button
            type="button"
            className="dlg-btn dlg-btn-primary"
            onClick={confirm}
            disabled={!img || saving}
          >
            {saving ? "Saving…" : "Save photo"}
          </button>
        </>
      }
    >
      <div className="pf-crop">
        <div
          className="pf-crop-stage"
          style={{ width: VIEW, height: VIEW }}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          onKeyDown={onKeyDown}
          tabIndex={0}
          role="application"
          aria-label="Photo position. Use arrow keys to move and plus or minus to zoom."
        >
          {src && (
            <img
              src={src}
              alt=""
              draggable={false}
              onLoad={onLoad}
              style={{
                width: w,
                height: h,
                transform: `translate(${pos.x}px, ${pos.y}px)`,
              }}
            />
          )}
          <span className="pf-crop-ring" aria-hidden="true" />
        </div>

        <label className="pf-crop-zoom">
          <FontAwesomeIcon icon={faMagnifyingGlassMinus} />
          <input
            type="range"
            min="1"
            max="4"
            step="0.01"
            value={zoom}
            onChange={(e) => changeZoom(Number(e.target.value))}
            aria-label="Zoom"
          />
          <FontAwesomeIcon icon={faMagnifyingGlassPlus} />
        </label>
      </div>
    </Dialog>
  );
}
