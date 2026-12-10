import {
  BadgeCheck,
  CircleCheck,
  Clock,
  Gauge,
  Hourglass,
  KeyRound,
  LayoutGrid,
  type LucideIcon,
  Moon,
  Plus,
  Server,
  Settings,
  Sparkles,
  Sun,
  SunMoon,
} from "lucide-react";

/** Design icon names (azslides-design core.js AZ.ic sprite ids) -> Lucide.
 * Sizes follow design .ic: default 18, sm 15, lg 22 (also set via CSS class). */
const ICONS = {
  sun: Sun,
  moon: Moon,
  "sun-moon": SunMoon,
  plus: Plus,
  "layout-grid": LayoutGrid,
  "key-round": KeyRound,
  gauge: Gauge,
  settings: Settings,
  server: Server,
  sparkles: Sparkles,
  hourglass: Hourglass,
  "circle-check": CircleCheck,
  "badge-check": BadgeCheck,
  clock: Clock,
} satisfies Record<string, LucideIcon>;

export type IconName = keyof typeof ICONS;

export function Icon({
  name,
  size = "md",
  className,
}: {
  name: IconName;
  size?: "sm" | "md" | "lg";
  className?: string;
}) {
  const Cmp = ICONS[name];
  const px = size === "sm" ? 15 : size === "lg" ? 22 : 18;
  return (
    <Cmp
      size={px}
      className={`ic ${size === "md" ? "" : size} ${className ?? ""}`.trim()}
      aria-hidden="true"
    />
  );
}
