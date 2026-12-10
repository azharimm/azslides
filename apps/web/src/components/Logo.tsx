import { useId } from "react";

/** Brand mark from azslides-design (core.js AZ.logo): violet gradient tile,
 * two stacked slides, amber spark. Gradient id is unique per instance. */
export function LogoMark({ className }: { className?: string }) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  const gid = `azlg${uid}`;
  return (
    <svg
      className={`logo-mark${className ? ` ${className}` : ""}`}
      viewBox="0 0 64 64"
      fill="none"
      role="img"
      aria-label="AzSlides"
    >
      <defs>
        <linearGradient id={gid} x1="6" y1="4" x2="58" y2="60" gradientUnits="userSpaceOnUse">
          <stop offset="0" stop-color="#8B5CF6" />
          <stop offset="1" stop-color="#5B21B6" />
        </linearGradient>
      </defs>
      <rect x="4" y="4" width="56" height="56" rx="14" fill={`url(#${gid})`} />
      <rect
        x="4.75"
        y="4.75"
        width="54.5"
        height="54.5"
        rx="13.25"
        stroke="#fff"
        strokeOpacity="0.22"
        strokeWidth="1.5"
      />
      <rect x="19" y="15" width="33" height="21" rx="4" fill="#fff" fillOpacity="0.38" />
      <rect x="12" y="23" width="37" height="25" rx="4.5" fill="#fff" />
      <rect x="17.5" y="29.5" width="17" height="4" rx="2" fill="#7C3AED" />
      <rect x="17.5" y="37" width="25" height="3.2" rx="1.6" fill="#C4B5FD" />
      <path
        d="M50.5 9.5c.5 2.6 1.4 3.5 4 4-2.6.5-3.5 1.4-4 4-.5-2.6-1.4-3.5-4-4 2.6-.5 3.5-1.4 4-4Z"
        fill="#FDE68A"
      />
    </svg>
  );
}

/** Wordmark lockup: mark + "Az" ink / "Slides" violet (design .brand-lock/.wm). */
export function Wordmark() {
  return (
    <span className="brand-lock">
      <LogoMark />
      <span className="wm">
        Az<b>Slides</b>
      </span>
    </span>
  );
}
