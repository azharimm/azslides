import type { TemplateId } from "@azslides/shared";
import type { PreviewSlide } from "./components/SlidePreview.tsx";

export const TEMPLATE_NAMES: Record<TemplateId, { en: string; id: string; blurbKey: string }> = {
  minimal: { en: "Minimal", id: "Minimal", blurbKey: "minimal" },
  technical: { en: "Technical", id: "Technical", blurbKey: "technical" },
  editorial: { en: "Editorial", id: "Editorial", blurbKey: "editorial" },
  lesson: { en: "Lesson", id: "Kelas", blurbKey: "lesson" },
  pitch: { en: "Pitch", id: "Pitch", blurbKey: "pitch" },
};

export const TEMPLATE_ORDER: TemplateId[] = [
  "minimal",
  "technical",
  "editorial",
  "lesson",
  "pitch",
];

/** Static showcase slides (from the design mockup example decks). */
export const SHOWCASE: Record<TemplateId, { cover: PreviewSlide; body: PreviewSlide }> = {
  minimal: {
    cover: {
      ly: "cover",
      kick: "Workshop · Beginners",
      t: "Git Branching, Gently",
      sub: "Make a branch, break nothing, merge with confidence.",
    },
    body: {
      ly: "bullets",
      kick: "Why branch?",
      t: "A safe place to try things",
      items: [
        "Your main line stays working.",
        "Each idea gets its own space.",
        "Throwing a branch away is cheap.",
      ],
    },
  },
  technical: {
    cover: {
      ly: "cover",
      kick: "Sesi komunitas · 15 menit",
      t: "Dasar Autentikasi Web",
      sub: "Dari form login sampai sesi yang aman.",
    },
    body: {
      ly: "code",
      kick: "Praktik",
      t: "Jangan simpan password mentah",
      code: "// simpan hash, bukan password\nconst hash = await hashPassword(input.password)\nawait users.update(userId, { passwordHash: hash })",
    },
  },
  editorial: {
    cover: {
      ly: "cover",
      kick: "Community session · 15 min",
      t: "Web Authentication Basics",
      sub: "From the login form to a safe session.",
    },
    body: {
      ly: "quote",
      kick: "Checklist",
      t: "Before you ship",
      quote:
        "Slow hashes, limited login attempts, and expiring reset tokens: three things to check before you ship.",
    },
  },
  lesson: {
    cover: {
      ly: "cover",
      kick: "Lesson 4 · Intro to programming",
      t: "Recursion with a Stack of Plates",
      sub: "One small problem at a time, until we hit the base case.",
    },
    body: {
      ly: "diagram",
      kick: "Trace it",
      t: "What the call stack does",
      nodes: ["countDown(2)", "countDown(1)", "countDown(0)"],
      edges: ["calls", "calls"],
      cap: "Each call waits for the one it started.",
    },
  },
  pitch: {
    cover: {
      ly: "cover",
      kick: "Demo day",
      t: "Ship the deck people remember",
      sub: "Notes in, story out — then export a PPTX anyone can edit.",
    },
    body: {
      ly: "two",
      kick: "Compare",
      t: "Merge or rebase?",
      cols: [
        { h: "Merge", items: ["Keeps full history", "Adds a merge commit"] },
        { h: "Rebase", items: ["Linear history", "Rewrites your commits"] },
      ],
    },
  },
};
