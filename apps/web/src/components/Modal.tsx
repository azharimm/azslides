import { useEffect } from "react";
import { Icon, type IconName } from "./Icon.tsx";

/** Design modal (azslides-design components.css `.scrim` / `.modal`).
 * Mounted while open; Escape and backdrop click close it. */
export function Modal({
  onClose,
  icon,
  iconClass,
  title,
  subtitle,
  children,
  footer,
  wide = false,
  sticky = false,
  showClose = false,
  closeLabel = "Close",
}: {
  onClose: () => void;
  icon?: IconName;
  iconClass?: string;
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  children?: React.ReactNode;
  footer?: React.ReactNode;
  wide?: boolean;
  sticky?: boolean;
  showClose?: boolean;
  closeLabel?: string;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !sticky) onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose, sticky]);

  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: backdrop click is a pointer convenience; Escape is handled globally
    <div
      className="scrim open"
      role="dialog"
      aria-modal="true"
      onClick={(e) => {
        if (e.target === e.currentTarget && !sticky) onClose();
      }}
    >
      <div className={`modal${wide ? " wide" : ""}`}>
        <div className="m-hd">
          {icon ? (
            <div className={`m-ico${iconClass ? ` ${iconClass}` : ""}`}>
              <Icon name={icon} />
            </div>
          ) : null}
          <div>
            <h3>{title}</h3>
            {subtitle ? <p className="small muted">{subtitle}</p> : null}
          </div>
          {showClose && !sticky ? (
            <button
              type="button"
              className="btn icon ghost x"
              aria-label={closeLabel}
              onClick={onClose}
            >
              <Icon name="x" />
            </button>
          ) : null}
        </div>
        {children ? <div className="m-bd">{children}</div> : null}
        {footer ? <div className="m-ft">{footer}</div> : null}
      </div>
    </div>
  );
}
