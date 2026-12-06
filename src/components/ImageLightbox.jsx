import { useEffect } from "react";
import ModalPortal from "../ModalPortal";

export default function ImageLightbox({ src, alt = "Ảnh minh chứng", onClose }) {
  useEffect(() => {
    function handleKeyDown(event) {
      if (event.key === "Escape") onClose();
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  return (
    <ModalPortal>
      <div
        className="modal-anh"
        role="dialog"
        aria-modal="true"
        aria-label={alt}
        onClick={onClose}
      >
        <img
          src={src}
          alt={alt}
          onClick={(event) => event.stopPropagation()}
        />
        <button
          className="modal-close"
          type="button"
          aria-label="Đóng ảnh"
          onClick={onClose}
        >
          ✖
        </button>
      </div>
    </ModalPortal>
  );
}
