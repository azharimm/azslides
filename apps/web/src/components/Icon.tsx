import {
  ArrowLeft,
  ArrowRight,
  BadgeCheck,
  Ban,
  BookOpen,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  CircleCheck,
  Clock,
  Database,
  Download,
  FileCode2,
  FileDown,
  FileText,
  FolderOpen,
  Gauge,
  GripVertical,
  HardDrive,
  Hourglass,
  Info,
  KeyRound,
  Languages,
  LayoutGrid,
  LayoutTemplate,
  ListOrdered,
  LoaderCircle,
  Lock,
  type LucideIcon,
  Maximize,
  MonitorPlay,
  Moon,
  NotebookPen,
  OctagonX,
  Package,
  Plus,
  Presentation,
  Send,
  Server,
  Settings,
  ShieldCheck,
  Sparkles,
  SquarePen,
  Sun,
  SunMoon,
  Timer,
  WandSparkles,
} from "lucide-react";

/** Design icon names (azslides-design core.js AZ.ic sprite ids) -> Lucide.
 * Sizes follow design .ic: default 18, sm 15, lg 22 (also set via CSS class). */
const ICONS = {
  sun: Sun,
  moon: Moon,
  "sun-moon": SunMoon,
  plus: Plus,
  "layout-grid": LayoutGrid,
  "layout-template": LayoutTemplate,
  "key-round": KeyRound,
  gauge: Gauge,
  settings: Settings,
  server: Server,
  sparkles: Sparkles,
  hourglass: Hourglass,
  "circle-check": CircleCheck,
  "badge-check": BadgeCheck,
  clock: Clock,
  "notebook-pen": NotebookPen,
  "list-ordered": ListOrdered,
  "wand-sparkles": WandSparkles,
  "square-pen": SquarePen,
  "monitor-play": MonitorPlay,
  presentation: Presentation,
  "grip-vertical": GripVertical,
  "chevron-left": ChevronLeft,
  "chevron-right": ChevronRight,
  "chevron-down": ChevronDown,
  maximize: Maximize,
  lock: Lock,
  database: Database,
  timer: Timer,
  send: Send,
  info: Info,
  ban: Ban,
  check: Check,
  "circle-alert": CircleAlert,
  "octagon-x": OctagonX,
  "arrow-left": ArrowLeft,
  "arrow-right": ArrowRight,
  "folder-open": FolderOpen,
  "file-code-2": FileCode2,
  package: Package,
  "file-text": FileText,
  languages: Languages,
  download: Download,
  "book-open": BookOpen,
  "file-down": FileDown,
  "shield-check": ShieldCheck,
  "hard-drive": HardDrive,
  "loader-circle": LoaderCircle,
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
