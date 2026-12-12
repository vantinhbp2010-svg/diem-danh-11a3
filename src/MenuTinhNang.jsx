import { useEffect, useRef } from "react";
import { AnimatePresence, motion } from "framer-motion";
import ModalPortal from "./ModalPortal";

const MENU_ITEMS = [
  { id: "news", icon: "📰", label: "Bản tin" },
  { id: "caidat", icon: "⚙️", label: "Cài đặt" },
];

export default function MenuTinhNang({
  isOpen,
  setIsOpen,
  onSelect,
  active = false,
}) {
  const triggerRef = useRef(null);
  const firstItemRef = useRef(null);

  function closeMenu() {
    setIsOpen(false);
    triggerRef.current?.focus();
  }

  useEffect(() => {
    if (!isOpen) return undefined;

    function handleKeyDown(event) {
      if (event.key === "Escape") {
        setIsOpen(false);
        triggerRef.current?.focus();
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    firstItemRef.current?.focus();
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, setIsOpen]);

  function chonTinhNang(id) {
    onSelect(id);
    setIsOpen(false);
    triggerRef.current?.focus();
  }

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        className={`menu-tinh-nang-trigger${active || isOpen ? " active" : ""}`}
        aria-haspopup="dialog"
        aria-expanded={isOpen}
        onClick={() => setIsOpen(true)}
      >
        ☰ Menu
      </button>
      <ModalPortal>
        <AnimatePresence>
          {isOpen && (
            <motion.div
              className="menu-tinh-nang-backdrop"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={(event) => {
                if (event.target === event.currentTarget) closeMenu();
              }}
            >
              <motion.section
                className="menu-tinh-nang-dialog"
                role="dialog"
                aria-modal="true"
                aria-labelledby="menu-tinh-nang-title"
                initial={{ opacity: 0, y: 24 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 24 }}
                transition={{ duration: 0.18 }}
              >
                <div className="menu-tinh-nang-heading">
                  <h2 id="menu-tinh-nang-title">Tính năng</h2>
                  <button
                    type="button"
                    className="menu-tinh-nang-close"
                    aria-label="Đóng menu"
                    onClick={closeMenu}
                  >
                    ×
                  </button>
                </div>
                <div className="menu-tinh-nang-items">
                  {MENU_ITEMS.map((item, index) => (
                    <button
                      key={item.id}
                      ref={index === 0 ? firstItemRef : undefined}
                      type="button"
                      className="menu-tinh-nang-item"
                      onClick={() => chonTinhNang(item.id)}
                    >
                      <span aria-hidden="true">{item.icon}</span>
                      <span>{item.label}</span>
                    </button>
                  ))}
                </div>
              </motion.section>
            </motion.div>
          )}
        </AnimatePresence>
      </ModalPortal>
    </>
  );
}
