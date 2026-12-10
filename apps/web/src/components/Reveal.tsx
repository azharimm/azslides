import { type CSSProperties, type ReactNode, useEffect, useRef, useState } from "react";

/**
 * Scroll-reveal wrapper (design .rv): fades/rises into view once, honoring
 * prefers-reduced-motion (CSS forces .rv visible under reduced motion, and the
 * observer reveals immediately when reduced motion is preferred).
 * Applied across landing sections in the P2 rebuild.
 */
export function Reveal({
  children,
  delay = 0,
  className,
  style,
}: {
  children: ReactNode;
  /** transition delay in ms (design --d) */
  delay?: number;
  className?: string;
  style?: CSSProperties;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [inView, setInView] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ||
      !("IntersectionObserver" in window)
    ) {
      setInView(true);
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        for (const en of entries) {
          if (en.isIntersecting) {
            setInView(true);
            io.unobserve(en.target);
          }
        }
      },
      { rootMargin: "0px 0px -6% 0px", threshold: 0.06 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  return (
    <div
      ref={ref}
      className={`rv${inView ? " in" : ""}${className ? ` ${className}` : ""}`}
      style={{ "--d": `${delay}ms`, ...style } as CSSProperties}
    >
      {children}
    </div>
  );
}
