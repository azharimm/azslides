export type Lang = "en" | "id";

const en = {
  "nav.home": "Home",
  "nav.templates": "Templates",
  "nav.signIn": "Sign in",
  "nav.create": "Create presentation",
  "nav.dashboard": "Dashboard",
  "nav.settings": "Settings",
  "nav.signOut": "Sign out",
  "lang.ui": "Interface language",
  "lang.deck": "Presentation language",
  "lang.en": "English",
  "lang.id": "Bahasa Indonesia",

  "landing.eyebrow": "Open source · PPTX you own",
  "landing.title": "From notes to a deck you can actually deliver",
  "landing.subtitle":
    "Paste your notes or a topic. AzSlides builds the outline, writes the slides with your chosen AI provider, and exports a native editable PPTX. No screenshot slides.",
  "landing.ctaCreate": "Create your first presentation",
  "landing.ctaTemplates": "See the five templates",
  "landing.note":
    "One free AI presentation per account, then bring your own API key. Editing and PPTX export stay free.",
  "landing.howTitle": "How it works",
  "landing.step1Title": "Paste notes or a topic",
  "landing.step1Body":
    "Up to 12,000 characters. Pick audience, slide count (5-10), language, and a template.",
  "landing.step2Title": "Review the outline",
  "landing.step2Body": "Titles and goals per slide. Edit or reorder before anything is generated.",
  "landing.step3Title": "Edit, present, export PPTX",
  "landing.step3Body":
    "Tune each slide, revise one slide with AI, present in the browser, or download the editable PPTX.",
  "landing.templatesTitle": "Five templates, every layout",
  "landing.templatesBody":
    "Minimal, Technical, Editorial, Lesson, and Pitch. The same file opens in PowerPoint, Google Slides, or LibreOffice with text, code, diagrams, and speaker notes intact.",
  "landing.costTitle": "Free to use. Honest about what AI costs.",
  "landing.costBody":
    "Your first AI presentation is on us. After that, AI actions use your own provider key and your provider bills you. Manual editing, presenting, and PPTX export never cost a credit.",
  "landing.keyTitle": "Your key is used for your job, then forgotten",
  "landing.keyBody":
    "Your API key stays active only for your signed-in session. It is forgotten on sign-out, after 12 hours idle, when a job is cancelled, or the moment you press Forget key.",
  "landing.faqTitle": "Questions",
  "landing.faqKeyQ": "How long does my API key stay active?",
  "landing.faqKeyA":
    "For your signed-in browser session, up to 12 hours of inactivity. Sign out or press Forget key and it is gone immediately.",
  "landing.faqPptxQ": "Is the PPTX really editable?",
  "landing.faqPptxA":
    "Yes. Titles, bullets, code, diagram boxes, and speaker notes are native PowerPoint elements. Install Plus Jakarta Sans and JetBrains Mono for the closest match to the preview.",
  "landing.faqProvidersQ": "Which AI providers work?",
  "landing.faqProvidersA":
    "OpenAI, Anthropic, Google, DeepSeek, Workers AI, and any OpenAI-compatible endpoint with your own base URL and model name.",

  "templates.title": "Five templates",
  "templates.subtitle":
    "Every template renders every layout: cover, bullets, two columns, code, diagram, quote, and closing.",
  "templates.use": "Use this template",

  "auth.title": "Sign in or create your account",
  "auth.body":
    "One account for everything. We use Google sign-in only — no password to remember or reset.",
  "auth.policy":
    "By continuing you agree to the terms and privacy policy. Your notes are used only for the jobs you run.",
  "auth.google": "Continue with Google",
  "auth.redirecting": "Redirecting to Google…",
  "auth.cancelled": "Sign-in cancelled. You can try again whenever you like.",
  "auth.error": "Could not sign you in. Please try again.",
  "auth.blocked": "This account is blocked. Contact the site owner if you think this is a mistake.",
  "auth.created": "Account created. Welcome to AzSlides.",
  "auth.devLogin": "Dev login (local only)",
  "auth.backHome": "Back to home",

  "onboarding.stepOf": "Step {n} of 3",
  "onboarding.skip": "Skip for now",
  "onboarding.back": "Back",
  "onboarding.next": "Continue",
  "onboarding.finish": "Finish and go to dashboard",
  "onboarding.langTitle": "Pick your languages",
  "onboarding.langBody":
    "Interface language controls the app. Presentation language controls your slides, outline, and speaker notes. They can differ.",
  "onboarding.providerTitle": "AI runs on your own key after the free deck",
  "onboarding.providerBody":
    "You get one free AI presentation. After that, connect OpenAI, Anthropic, Google, DeepSeek, Workers AI, or an OpenAI-compatible endpoint in Settings. Your key is forgotten when your session ends.",
  "onboarding.readyTitle": "You are ready",
  "onboarding.readyBody":
    "Create a presentation from a topic or your notes, review the outline, then present or export an editable PPTX.",
  "onboarding.save": "Save and continue",

  "settings.account": "Account",
  "settings.privacy": "Privacy & data",
  "settings.googleAccount": "Google account",
  "settings.connected": "Connected",
  "settings.devAccount": "Dev account (local)",
  "settings.languageHelp":
    "Interface language changes the app only. Presentation language applies to new decks and AI output.",
  "settings.save": "Save settings",
  "settings.saved": "Saved.",
  "settings.signOutEverywhere": "Sign out everywhere",
  "settings.signOutEverywhereBody": "Ends this session on every device and forgets your API key.",
  "settings.signInPrompt": "Sign in to manage your account, language settings, and data.",
  "settings.retentionTitle": "What we keep, and for how long",
  "settings.retentionBody":
    "Decks stay in your account until you delete them. Failed-job artifacts are cleaned within 24 hours. Diagnostic metadata without your content is kept at most 7 days.",
  "settings.deleteTitle": "Delete account",
  "settings.deleteBody":
    "This deletes your decks and sessions permanently. Type {word} to confirm.",
  "settings.deletePlaceholder": "Type {word}",
  "settings.deleteButton": "Delete account",
  "settings.deleteWarning": "This cannot be undone.",
  "settings.cancel": "Cancel",

  "dashboard.title": "Dashboard",
  "dashboard.phaseNote":
    "Your decks will live here. The dashboard arrives in Phase 4; authentication and settings are ready now.",
  "dashboard.signedAs": "Signed in as {email}",

  "common.loading": "Loading…",
  "common.save": "Save",
  "common.retry": "Try again",

  "provider.title": "LLM provider",
  "provider.saved": "Saved",
  "provider.notSet": "Not set",
  "provider.active": "Active",
  "provider.test": "Test key",
  "provider.activate": "Activate key",
  "provider.forget": "Forget key now",
  "provider.forgetTitle": "Forget this API key?",
  "provider.forgetBody":
    "The key is deleted from this session immediately. Any running AI job tied to it will fail and ask for a new key.",
  "provider.cancel": "Cancel",
  "provider.keyLabel": "API key",
  "provider.modelLabel": "Model",
  "provider.modelOptional": "Leave empty for the tested default model",
  "provider.baseUrlLabel": "Base URL",
  "provider.accountLabel": "Cloudflare account ID",
  "provider.testing": "Testing…",
  "provider.saving": "Activating…",
  "provider.testOk": "Key works.",
  "provider.keyNote":
    "Active for this signed-in session, forgotten on sign-out, after 12 hours idle, when a job is cancelled, or when you press Forget key.",
  "provider.err.rejected": "The provider rejected this key. Check it and try again.",
  "provider.err.billing": "Provider billing or quota problem. Check your provider account.",
  "provider.err.model": "Model unavailable or not supported by this provider.",
  "provider.err.rate": "Rate limited. Wait a moment and try again.",
  "provider.err.timeout": "The provider timed out. Try again.",
  "provider.err.expired": "Key forgotten or expired. Add it again.",
  "provider.err.invalid": "The provider reply could not be read. Try again.",
  "provider.err.config": "Settings incomplete: model, base URL, or account ID is missing.",
  "usage.title": "Usage & free credit",
  "usage.credit": "Free AI credit",
  "usage.available": "Available (1 free presentation)",
  "usage.reserved": "Reserved by a running job",
  "usage.used": "Used",
  "usage.daily": "Free generations today",
  "usage.spent": "{spent} / {cap}",
  "usage.note": "Manual editing and PPTX export are always free and never use credit.",

  "preview.title": "Deck preview & PPTX export (Phase 2 harness)",
  "preview.body":
    "Pick a template and slide. This is the Phase 2 test bench: preview parity and native editable PPTX export from the same structured deck.",
  "preview.download": "Download PPTX",
  "preview.generating": "Preparing…",
  "preview.failed": "Export failed. Your deck is unchanged; please try again.",
  "preview.overflowCount": "{n} slide(s) overflow the slide area",
  "preview.note":
    "Generated locally in your browser. Text, code, diagrams, and speaker notes stay editable. Install Plus Jakarta Sans and JetBrains Mono for the closest font match.",
  "preview.prev": "Previous",
  "preview.next": "Next",
};

export type StringKey = keyof typeof en;

const id: Record<StringKey, string> = {
  "nav.home": "Beranda",
  "nav.templates": "Template",
  "nav.signIn": "Masuk",
  "nav.create": "Buat presentasi",
  "nav.dashboard": "Dasbor",
  "nav.settings": "Pengaturan",
  "nav.signOut": "Keluar",
  "lang.ui": "Bahasa antarmuka",
  "lang.deck": "Bahasa presentasi",
  "lang.en": "English",
  "lang.id": "Bahasa Indonesia",

  "landing.eyebrow": "Open source · PPTX milikmu sendiri",
  "landing.title": "Dari catatan menjadi deck yang benar-benar siap dibawakan",
  "landing.subtitle":
    "Tempel catatan atau topikmu. AzSlides menyusun kerangkanya, menulis slide dengan provider AI pilihanmu, dan mengekspor PPTX native yang bisa diedit penuh. Bukan slide berisi screenshot.",
  "landing.ctaCreate": "Buat presentasi pertamamu",
  "landing.ctaTemplates": "Lihat lima template",
  "landing.note":
    "Satu presentasi AI gratis per akun, setelah itu pakai API key sendiri. Mengedit dan mengekspor PPTX tetap gratis.",
  "landing.howTitle": "Cara kerjanya",
  "landing.step1Title": "Tempel catatan atau topik",
  "landing.step1Body":
    "Maksimal 12.000 karakter. Pilih audiens, jumlah slide (5-10), bahasa, dan template.",
  "landing.step2Title": "Tinjau kerangkanya",
  "landing.step2Body": "Judul dan tujuan tiap slide. Edit atau susun ulang sebelum apa pun dibuat.",
  "landing.step3Title": "Edit, presentasikan, ekspor PPTX",
  "landing.step3Body":
    "Sempurnakan tiap slide, revisi satu slide dengan AI, presentasikan di browser, atau unduh PPTX yang bisa diedit.",
  "landing.templatesTitle": "Lima template, semua layout",
  "landing.templatesBody":
    "Minimal, Technical, Editorial, Lesson, dan Pitch. File yang sama terbuka di PowerPoint, Google Slides, atau LibreOffice dengan teks, kode, diagram, dan catatan pembicara utuh.",
  "landing.costTitle": "Gratis dipakai. Jujur soal biaya AI.",
  "landing.costBody":
    "Presentasi AI pertamamu gratis dari kami. Setelah itu, tindakan AI memakai key providermu dan ditagihkan oleh providermu. Mengedit manual, presentasi, dan ekspor PPTX tidak pernah memakan kredit.",
  "landing.keyTitle": "Key kamu dipakai untuk pekerjaanmu, lalu dilupakan",
  "landing.keyBody":
    "API key kamu aktif hanya selama sesi masuk. Key dilupakan saat keluar, setelah 12 jam tidak aktif, saat pekerjaan dibatalkan, atau begitu kamu menekan Lupakan key.",
  "landing.faqTitle": "Pertanyaan",
  "landing.faqKeyQ": "Berapa lama API key saya aktif?",
  "landing.faqKeyA":
    "Selama sesi browser kamu masuk, maksimal 12 jam tidak aktif. Keluar atau tekan Lupakan key dan key langsung hilang.",
  "landing.faqPptxQ": "Apakah PPTX-nya benar-benar bisa diedit?",
  "landing.faqPptxA":
    "Bisa. Judul, bullet, kode, kotak diagram, dan catatan pembicara adalah elemen PowerPoint native. Pasang Plus Jakarta Sans dan JetBrains Mono agar hasilnya paling mirip preview.",
  "landing.faqProvidersQ": "Provider AI apa saja yang didukung?",
  "landing.faqProvidersA":
    "OpenAI, Anthropic, Google, DeepSeek, Workers AI, dan endpoint OpenAI-compatible mana pun dengan base URL dan nama model milikmu sendiri.",

  "templates.title": "Lima template",
  "templates.subtitle":
    "Setiap template merender semua layout: cover, bullet, dua kolom, kode, diagram, kutipan, dan penutup.",
  "templates.use": "Pakai template ini",

  "auth.title": "Masuk atau buat akunmu",
  "auth.body":
    "Satu akun untuk semuanya. Kami hanya memakai masuk dengan Google — tidak ada password yang perlu diingat atau direset.",
  "auth.policy":
    "Dengan melanjutkan kamu menyetujui syarat dan kebijakan privasi. Catatanmu hanya dipakai untuk pekerjaan yang kamu jalankan.",
  "auth.google": "Lanjutkan dengan Google",
  "auth.redirecting": "Mengalihkan ke Google…",
  "auth.cancelled": "Masuk dibatalkan. Kamu bisa mencoba lagi kapan saja.",
  "auth.error": "Tidak bisa masuk. Silakan coba lagi.",
  "auth.blocked": "Akun ini diblokir. Hubungi pemilik situs jika menurutmu ini keliru.",
  "auth.created": "Akun dibuat. Selamat datang di AzSlides.",
  "auth.devLogin": "Masuk dev (lokal saja)",
  "auth.backHome": "Kembali ke beranda",

  "onboarding.stepOf": "Langkah {n} dari 3",
  "onboarding.skip": "Lewati dulu",
  "onboarding.back": "Kembali",
  "onboarding.next": "Lanjutkan",
  "onboarding.finish": "Selesai, ke dasbor",
  "onboarding.langTitle": "Pilih bahasamu",
  "onboarding.langBody":
    "Bahasa antarmuka mengatur aplikasi. Bahasa presentasi mengatur slide, kerangka, dan catatan pembicaramu. Keduanya boleh berbeda.",
  "onboarding.providerTitle": "AI berjalan dengan key milikmu setelah deck gratis",
  "onboarding.providerBody":
    "Kamu mendapat satu presentasi AI gratis. Setelah itu hubungkan OpenAI, Anthropic, Google, DeepSeek, Workers AI, atau endpoint OpenAI-compatible di Pengaturan. Key kamu dilupakan saat sesi berakhir.",
  "onboarding.readyTitle": "Kamu siap",
  "onboarding.readyBody":
    "Buat presentasi dari topik atau catatanmu, tinjau kerangkanya, lalu presentasikan atau ekspor PPTX yang bisa diedit.",
  "onboarding.save": "Simpan dan lanjutkan",

  "settings.account": "Akun",
  "settings.privacy": "Privasi & data",
  "settings.googleAccount": "Akun Google",
  "settings.connected": "Terhubung",
  "settings.devAccount": "Akun dev (lokal)",
  "settings.languageHelp":
    "Bahasa antarmuka hanya mengubah aplikasi. Bahasa presentasi berlaku untuk deck baru dan keluaran AI.",
  "settings.save": "Simpan pengaturan",
  "settings.saved": "Tersimpan.",
  "settings.signOutEverywhere": "Keluar di semua perangkat",
  "settings.signOutEverywhereBody":
    "Mengakhiri sesi ini di semua perangkat dan melupakan API key kamu.",
  "settings.signInPrompt": "Masuk untuk mengelola akun, bahasa, dan datamu.",
  "settings.retentionTitle": "Apa yang kami simpan, dan berapa lama",
  "settings.retentionBody":
    "Deck tetap di akunmu sampai kamu menghapusnya. Artefak pekerjaan gagal dibersihkan dalam 24 jam. Metadata diagnostik tanpa isimu disimpan maksimal 7 hari.",
  "settings.deleteTitle": "Hapus akun",
  "settings.deleteBody":
    "Ini menghapus deck dan sesimu secara permanen. Ketik {word} untuk konfirmasi.",
  "settings.deletePlaceholder": "Ketik {word}",
  "settings.deleteButton": "Hapus akun",
  "settings.deleteWarning": "Ini tidak bisa dibatalkan.",
  "settings.cancel": "Batal",

  "dashboard.title": "Dasbor",
  "dashboard.phaseNote":
    "Deck kamu akan tinggal di sini. Dasbor hadir di Phase 4; autentikasi dan pengaturan sudah siap sekarang.",
  "dashboard.signedAs": "Masuk sebagai {email}",

  "common.loading": "Memuat…",
  "common.save": "Simpan",
  "common.retry": "Coba lagi",

  "provider.title": "Provider LLM",
  "provider.saved": "Tersimpan",
  "provider.notSet": "Belum diatur",
  "provider.active": "Aktif",
  "provider.test": "Tes key",
  "provider.activate": "Aktifkan key",
  "provider.forget": "Lupakan key sekarang",
  "provider.forgetTitle": "Lupakan API key ini?",
  "provider.forgetBody":
    "Key dihapus dari sesi ini seketika. Pekerjaan AI yang sedang berjalan dengan key ini akan gagal dan meminta key baru.",
  "provider.cancel": "Batal",
  "provider.keyLabel": "API key",
  "provider.modelLabel": "Model",
  "provider.modelOptional": "Kosongkan untuk memakai model default yang teruji",
  "provider.baseUrlLabel": "Base URL",
  "provider.accountLabel": "Account ID Cloudflare",
  "provider.testing": "Mengetes…",
  "provider.saving": "Mengaktifkan…",
  "provider.testOk": "Key berfungsi.",
  "provider.keyNote":
    "Aktif selama sesi masuk ini, dilupakan saat keluar, setelah 12 jam tidak aktif, saat pekerjaan dibatalkan, atau saat kamu menekan Lupakan key.",
  "provider.err.rejected": "Provider menolak key ini. Periksa kembali lalu coba lagi.",
  "provider.err.billing": "Masalah billing atau kuota di provider. Periksa akun providermu.",
  "provider.err.model": "Model tidak tersedia atau tidak didukung provider ini.",
  "provider.err.rate": "Kena batas kecepatan. Tunggu sebentar lalu coba lagi.",
  "provider.err.timeout": "Provider kehabisan waktu. Coba lagi.",
  "provider.err.expired": "Key dilupakan atau kedaluwarsa. Masukkan lagi.",
  "provider.err.invalid": "Balasan provider tidak bisa dibaca. Coba lagi.",
  "provider.err.config": "Pengaturan belum lengkap: model, base URL, atau account ID kosong.",
  "usage.title": "Pemakaian & kredit gratis",
  "usage.credit": "Kredit AI gratis",
  "usage.available": "Tersedia (1 presentasi gratis)",
  "usage.reserved": "Direservasi pekerjaan yang berjalan",
  "usage.used": "Terpakai",
  "usage.daily": "Generasi gratis hari ini",
  "usage.spent": "{spent} / {cap}",
  "usage.note": "Mengedit manual dan mengekspor PPTX selalu gratis dan tidak memakai kredit.",

  "preview.title": "Preview deck & ekspor PPTX (harness Phase 2)",
  "preview.body":
    "Pilih template dan slide. Ini bangku uji Phase 2: paritas preview dan ekspor PPTX native yang bisa diedit dari deck terstruktur yang sama.",
  "preview.download": "Unduh PPTX",
  "preview.generating": "Menyiapkan…",
  "preview.failed": "Ekspor gagal. Deck kamu tidak berubah; silakan coba lagi.",
  "preview.overflowCount": "{n} slide meluber dari area slide",
  "preview.note":
    "Dibuat lokal di browser kamu. Teks, kode, diagram, dan catatan pembicara tetap bisa diedit. Pasang Plus Jakarta Sans dan JetBrains Mono agar font paling mirip.",
  "preview.prev": "Sebelumnya",
  "preview.next": "Berikutnya",
};

export const STRINGS: Record<Lang, Record<StringKey, string>> = { en, id };

export function t(lang: Lang, key: StringKey, vars?: Record<string, string | number>): string {
  let out = STRINGS[lang][key] ?? STRINGS.en[key] ?? key;
  if (vars) {
    for (const [k, v] of Object.entries(vars)) out = out.replaceAll(`{${k}}`, String(v));
  }
  return out;
}

export function detectLang(): Lang {
  const saved =
    typeof localStorage !== "undefined" ? localStorage.getItem("azslides_ui_lang") : null;
  if (saved === "en" || saved === "id") return saved;
  const nav = typeof navigator !== "undefined" ? navigator.language : "";
  return nav.toLowerCase().startsWith("id") ? "id" : "en";
}
