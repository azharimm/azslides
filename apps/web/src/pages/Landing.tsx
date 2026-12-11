import type { CoreTemplateId } from "@azslides/shared";
import { type CSSProperties, useEffect, useMemo, useRef, useState } from "react";
import { scrollToLandingSection } from "../components/Chrome.tsx";
import { Icon, type IconName } from "../components/Icon.tsx";
import { LogoMark } from "../components/Logo.tsx";
import { SlidePreview } from "../components/SlidePreview.tsx";
import {
  AUTH_EN_SLIDES,
  AUTH_ID_SLIDES,
  AUTH_OUTLINE,
  CORE_TEMPLATE_ORDER,
  EXAMPLES,
  HERO_DECK,
  TEMPLATE_NAMES,
} from "../examples.ts";
import { bi } from "../i18n.ts";
import { useSession } from "../session.tsx";

const HERO_CYCLE = 15000;
const HERO_NOTES =
  "Sesi komunitas 15 menit: autentikasi web\n- beda autentikasi & otorisasi\n- alur login: browser → server → sesi\n- jangan simpan password mentah\n  (kasih contoh kode)\n- sesi vs token, netral saja\n- kesalahan umum + checklist rilis";

/** Hero stage label + icon for a timeline position (design landing.js ST). */
function heroStage(t: number, lang: "en" | "id"): { icon: IconName; label: string } {
  const L = (en: string, id: string) => bi(lang, en, id);
  if (t < 3600) return { icon: "notebook-pen", label: L("Topic or notes", "Topik atau catatan") };
  if (t < 4800) return { icon: "loader-circle", label: L("Creating outline", "Membuat kerangka") };
  if (t < 7600) return { icon: "list-ordered", label: L("Review outline", "Tinjau kerangka") };
  if (t < 9400) return { icon: "loader-circle", label: L("Writing content", "Menulis isi") };
  if (t < 10400)
    return { icon: "loader-circle", label: L("Preparing preview", "Menyiapkan preview") };
  return { icon: "circle-check", label: L("Done", "Selesai") };
}

/** Deterministic hero timeline (?t=ms&freeze=1 for stills, reduced motion safe). */
function useHeroClock(): number {
  const params = useMemo(() => new URLSearchParams(window.location.search), []);
  const freeze = params.has("freeze");
  const start0 = params.get("t") ? Number(params.get("t")) : 0;
  const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
  const [t, setT] = useState(() => (freeze || reduced ? start0 || 14000 : start0));

  useEffect(() => {
    if (freeze || reduced) return;
    let raf = 0;
    const start = performance.now() - start0;
    const loop = (now: number) => {
      setT((now - start) % HERO_CYCLE);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [freeze, reduced, start0]);

  return t;
}

/** Landing hero studio: typing → outline → generate → deck (design landing.js). */
function Hero({ lang }: { lang: "en" | "id" }) {
  const L = (en: string, id: string) => bi(lang, en, id);
  const t = useHeroClock();
  const stage = heroStage(t, lang);
  const typed = Math.min(HERO_NOTES.length, Math.floor((t / 3300) * HERO_NOTES.length));
  const notes = HERO_NOTES.slice(0, typed);
  const showOutline = t >= 4800 && t < 7600;
  const showGen = (t >= 3600 && t < 4800) || (t >= 7600 && t < 10400);
  const showDeck = t >= 10400;
  const genPct =
    t < 4800 ? Math.round(((t - 3600) / 1200) * 100) : Math.round(((t - 7600) / 2800) * 100);
  const artRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const art = artRef.current;
    if (!art) return;
    if (
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ||
      !window.matchMedia?.("(pointer: fine)").matches
    )
      return;
    const floats = Array.from(art.querySelectorAll<HTMLElement>(".float"));
    const move = (e: MouseEvent) => {
      const r = art.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width - 0.5;
      const y = (e.clientY - r.top) / r.height - 0.5;
      floats.forEach((f, i) => {
        f.style.translate = `${x * (10 + i * 6)}px ${y * (10 + i * 6)}px`;
      });
    };
    const leave = () => {
      floats.forEach((f) => {
        f.style.translate = "";
      });
    };
    art.addEventListener("mousemove", move);
    art.addEventListener("mouseleave", leave);
    return () => {
      art.removeEventListener("mousemove", move);
      art.removeEventListener("mouseleave", leave);
    };
  }, []);

  return (
    <section className="hero">
      <div className="hero-bg" aria-hidden="true">
        <div className="glow g1" />
        <div className="glow g2" />
        <div className="dots" />
      </div>
      <div className="wrap hero-in">
        <div className="hero-copy">
          <span className="eyebrow rv in">
            <Icon name="sparkles" size="sm" />
            {L("Open source · PPTX you own", "Open source · PPTX milikmu sendiri")}
          </span>
          <h1 className="h1 rv in" style={{ "--d": ".08s" } as CSSProperties}>
            {L(
              "From notes to a deck you can actually deliver,",
              "Dari catatan menjadi deck yang benar-benar siap dibawakan,",
            )}{" "}
            <em>{L("with files you own.", "dengan file yang tetap milikmu.")}</em>
          </h1>
          <p className="lead rv in" style={{ "--d": ".18s" } as CSSProperties}>
            {L(
              "An open-source web app that turns a topic or notes into an editable PowerPoint you can take anywhere. One free AI-generated deck, then bring your own model API key. Manual editing, presenting and downloads stay free.",
              "Aplikasi web open source yang mengubah topik atau catatan menjadi PowerPoint yang bisa diedit dan bisa kamu bawa ke mana saja. Satu deck AI gratis, lalu pakai API key model milikmu sendiri. Edit manual, presentasi, dan unduhan tetap gratis.",
            )}
          </p>
          <div className="cta rv in" style={{ "--d": ".28s" } as CSSProperties}>
            <a className="btn primary lg" href="/auth">
              <Icon name="sparkles" />
              {L("Create presentation", "Buat presentasi")}
            </a>
            <button
              type="button"
              className="btn lg"
              onClick={() => {
                if (window.location.hash) {
                  window.history.replaceState(
                    null,
                    "",
                    window.location.pathname + window.location.search,
                  );
                }
                scrollToLandingSection("examples");
              }}
            >
              <Icon name="presentation" />
              {L("See example decks", "Lihat contoh deck")}
            </button>
          </div>
          <ul className="policy rv in" style={{ "--d": ".38s" } as CSSProperties}>
            <li>
              <span className="pi spark">
                <Icon name="sparkles" size="sm" />
              </span>
              <span>
                <b>{L("1 free AI presentation", "1 presentasi AI gratis")}</b>
                <small>
                  {L("Outline + slides, once per account", "Kerangka + slide, sekali per akun")}
                </small>
              </span>
            </li>
            <li>
              <span className="pi">
                <Icon name="key-round" size="sm" />
              </span>
              <span>
                <b>{L("Use your own API key", "Gunakan API key sendiri")}</b>
                <small>
                  {L(
                    "AI usage is billed by your chosen provider.",
                    "Biaya AI ditagihkan oleh penyedia pilihanmu.",
                  )}
                </small>
              </span>
            </li>
            <li>
              <span className="pi ok">
                <Icon name="circle-check" size="sm" />
              </span>
              <span>
                <b>{L("Always free", "Selalu gratis")}</b>
                <small>
                  {L("Edit, present and PPTX download", "Edit, presentasi, dan unduh PPTX")}
                </small>
              </span>
            </li>
          </ul>
        </div>

        <div className="hero-art rv in" id="heroArt" aria-hidden="true" ref={artRef}>
          <div className="studio">
            <div className="st-bar">
              <i />
              <i />
              <i />
              <span className="mono">azslides.app/new</span>
              <span className="st-stage">
                <Icon
                  name={stage.icon}
                  className={stage.icon === "loader-circle" ? "spin sm" : "sm"}
                />
                {stage.label}
              </span>
            </div>
            <div className="st-body">
              <div className="st-left">
                <div className="st-lbl">
                  <Icon name="notebook-pen" size="sm" />
                  <span>{L("Your notes", "Catatanmu")}</span>
                </div>
                <pre className="st-notes mono">
                  {notes}
                  {t < 3800 ? <span className="caret" /> : null}
                </pre>
                <div className="st-chips">
                  <span className="badge lang">ID</span>
                  <span className="st-chip">
                    {L("Presentation language", "Bahasa presentasi")}: <b>Bahasa Indonesia</b>
                  </span>
                </div>
                <div className="st-chips">
                  <span className="st-chip">
                    <Icon name="layout-template" size="sm" /> Technical
                  </span>
                  <span className="st-chip">
                    <Icon name="list-ordered" size="sm" /> 8 {L("slides", "slide")}
                  </span>
                </div>
              </div>
              <div className="st-right">
                <div className={`st-outline${showOutline ? "" : " hide"}`}>
                  {AUTH_OUTLINE.id.map(([title, goal], i) => (
                    <div key={title} className={`ol-i${t >= 4900 + i * 260 ? " on" : ""}`}>
                      <span className="n">{String(i + 1).padStart(2, "0")}</span>
                      <div>
                        <b>{title}</b>
                        <small>{goal}</small>
                      </div>
                      <Icon name="grip-vertical" className="gv" />
                    </div>
                  ))}
                </div>
                <div className={`st-gen${showGen ? "" : " hide"}`}>
                  <div className="orb">
                    <span />
                    <span />
                    <span />
                  </div>
                  <div>
                    <b>{stage.label}…</b>
                    <div className="bar shine">
                      <i style={{ "--p": `${genPct}%` } as CSSProperties} />
                    </div>
                  </div>
                </div>
                <div className={`st-deck${showDeck ? "" : " hide"}`}>
                  <div className={`big${t >= 10500 ? " on" : ""}`}>
                    <SlidePreview frame slide={HERO_DECK[3]} theme="technical" n={4} total={8} />
                  </div>
                  <div className="row">
                    {HERO_DECK.map((s, i) => (
                      <SlidePreview
                        key={s.t}
                        frame
                        slide={s}
                        theme="technical"
                        n={i + 1}
                        total={8}
                        className={t >= 10700 + i * 170 ? "on" : ""}
                      />
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>
          <div className="float f-src">
            <div className="ft">
              <Icon name="file-code-2" size="sm" />
              <span className="mono">deck.pptx</span>
            </div>
            <pre className="mono">
              <span className="c">#</span> 8 slides · editable title, content, notes
            </pre>
          </div>
          <div className="float f-pdf">
            <Icon name="file-down" size="lg" />
            <span>
              <b>PPTX</b>
              <small>{L("8 slides · ready", "8 slide · siap")}</small>
            </span>
          </div>
          <div className="float f-key">
            <Icon name="shield-check" size="sm" />
            <span>
              {L("Key kept for your signed-in session", "Key tersimpan selama sesi login")}
            </span>
          </div>
        </div>
      </div>
    </section>
  );
}

/** Interactive Examples stage (design landing.js): tab per template. */
function ExamplesStage({ lang }: { lang: "en" | "id" }) {
  const L = (en: string, id: string) => bi(lang, en, id);
  const [ex, setEx] = useState<CoreTemplateId>("minimal");
  const [ei, setEi] = useState(0);
  const data = EXAMPLES[ex];
  const total = data.slides.length;
  const slide = data.slides[ei] ?? data.slides[0];

  return (
    <div className="ex rv in">
      <div className="ex-tabs seg" role="tablist">
        {CORE_TEMPLATE_ORDER.map((id) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={ex === id}
            className={ex === id ? "on" : ""}
            onClick={() => {
              setEx(id);
              setEi(0);
            }}
          >
            {TEMPLATE_NAMES[id][lang]}
          </button>
        ))}
      </div>
      <div className="ex-stage">
        <div className="ex-main" key={`${ex}-${ei}`}>
          <SlidePreview frame slide={slide} theme={ex} n={ei + 1} total={total} />
        </div>
        <div className="ex-side">
          <div className="ex-meta">
            <div>
              <span className="tiny muted">{L("Example deck", "Contoh deck")}</span>
              <h3>{data.title}</h3>
            </div>
            <span className="badge lang" title={L("Presentation language", "Bahasa presentasi")}>
              {data.lang.toUpperCase()}
            </span>
          </div>
          <div className="ex-thumbs">
            {data.slides.map((s, i) => (
              <button
                // biome-ignore lint/suspicious/noArrayIndexKey: thumbnail strip is position-based
                key={`${ex}-${i}`}
                type="button"
                className={i === ei ? "on" : ""}
                aria-label={`${L("Slide", "Slide")} ${i + 1}`}
                onClick={() => setEi(i)}
              >
                <SlidePreview
                  frame
                  slide={s}
                  theme={ex}
                  n={i + 1}
                  total={total}
                  className="thumb-in"
                  style={{ "--td": `${i * 0.05}s` } as CSSProperties}
                />
              </button>
            ))}
          </div>
          <div className="ex-nav">
            <button
              className="btn icon"
              type="button"
              aria-label={L("Previous slide", "Slide sebelumnya")}
              onClick={() => setEi((v) => (v - 1 + total) % total)}
            >
              <Icon name="chevron-left" />
            </button>
            <span className="mono small">
              {ei + 1} / {total}
            </span>
            <button
              className="btn icon"
              type="button"
              aria-label={L("Next slide", "Slide berikutnya")}
              onClick={() => setEi((v) => (v + 1) % total)}
            >
              <Icon name="chevron-right" />
            </button>
            <a className="btn" id="exOpen" href={`/present?example=${ex}`}>
              <Icon name="maximize" size="sm" />
              {L("Open full screen", "Buka layar penuh")}
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}

export function LandingPage() {
  const { lang } = useSession();
  const L = (en: string, id: string) => bi(lang, en, id);

  const [dUi, setDUi] = useState<"en" | "id">(lang);
  const [dDeck, setDDeck] = useState<"en" | "id">("id");
  const ldU = (en: string, id: string) => (dUi === "id" ? id : en);
  const ldSlide = (dDeck === "id" ? AUTH_ID_SLIDES : AUTH_EN_SLIDES)[1];

  const howSteps: { icon: IconName; title: string; body: string }[] = [
    {
      icon: "notebook-pen",
      title: L("Topic or notes", "Topik atau catatan"),
      body: L(
        "Paste notes or type a topic. Pick audience, goal, 5–10 slides, presentation language and a template.",
        "Tempel catatan atau ketik topik. Pilih audiens, tujuan, 5–10 slide, bahasa presentasi, dan template.",
      ),
    },
    {
      icon: "list-ordered",
      title: L("Editable outline", "Kerangka yang bisa diedit"),
      body: L(
        "Review each slide's title and goal. Edit and reorder freely — no AI needed.",
        "Tinjau judul dan tujuan tiap slide. Edit dan susun ulang sesukamu — tanpa AI.",
      ),
    },
    {
      icon: "wand-sparkles",
      title: L("Generate slides", "Buat slide"),
      body: L(
        "Content is generated as structured data, validated, then rendered into your template.",
        "Isi dibuat sebagai data terstruktur, divalidasi, lalu dirender ke template pilihanmu.",
      ),
    },
    {
      icon: "square-pen",
      title: L("Edit per slide", "Edit per slide"),
      body: L(
        "Fix titles, text, code, simple diagrams and speaker notes. Ask AI to revise one slide and compare before applying.",
        "Perbaiki judul, teks, kode, diagram sederhana, dan catatan pembicara. Minta AI merevisi satu slide dan bandingkan sebelum diterapkan.",
      ),
    },
    {
      icon: "monitor-play",
      title: L("Present or download", "Presentasikan atau unduh"),
      body: L(
        "Present in the browser, or download a fully editable PowerPoint you can keep and open anywhere.",
        "Presentasikan di browser, atau unduh PowerPoint yang sepenuhnya bisa diedit dan bisa kamu buka di mana saja.",
      ),
    },
  ];

  const faqs: [string, string][] = [
    [
      L("What counts as one generation?", "Apa yang dihitung sebagai satu generasi?"),
      L(
        "One job that turns your approved input into a deck: one outline and one content generation, until there's a result that passes validation and can be previewed. It isn't one API call. Editing the outline by hand never uses AI quota.",
        "Satu pekerjaan yang mengubah input yang kamu setujui menjadi deck: satu pembuatan kerangka dan satu pembuatan isi, sampai ada hasil yang lolos validasi dan bisa dipreview. Bukan satu panggilan API. Mengedit kerangka secara manual tidak memakai kuota AI.",
      ),
    ],
    [
      L("What if generation fails?", "Bagaimana kalau pembuatan gagal?"),
      L(
        "Your presentation could not be created. Your free credit has not been used. — that's what you'll see. Your input is kept, and retrying continues the same job.",
        "“Presentasi belum berhasil dibuat. Jatah gratismu belum terpakai.” — itu yang akan kamu lihat. Inputmu disimpan, dan mencoba lagi melanjutkan pekerjaan yang sama.",
      ),
    ],
    [
      L(
        "Will switching the interface to Indonesian translate my deck?",
        "Apakah mengganti antarmuka ke English menerjemahkan deck-ku?",
      ),
      L(
        "No. Each deck keeps its own presentation language. To get a deck in the other language, duplicate your input and create a new deck with your own key.",
        "Tidak. Setiap deck menyimpan bahasa presentasinya sendiri. Untuk deck dalam bahasa lain, duplikat inputmu dan buat deck baru dengan key sendiri.",
      ),
    ],
    [
      L("Is the content always correct?", "Apakah isinya selalu benar?"),
      L(
        "No promises there. Review facts, numbers, quotes and code examples before you present. AzSlides doesn't browse the web and won't invent statistics or sources as verified facts.",
        "Tidak ada janji soal itu. Tinjau fakta, angka, kutipan, dan contoh kode sebelum presentasi. AzSlides tidak melakukan browsing dan tidak akan mengarang statistik atau sumber sebagai fakta terverifikasi.",
      ),
    ],
    [
      L(
        "Can I upload a PDF or export to PowerPoint?",
        "Bisakah aku unggah PDF atau ekspor ke PowerPoint?",
      ),
      L(
        "Not in this version. You start from text or a topic, and export a fully editable PowerPoint (.pptx) right in your browser.",
        "Belum di versi ini. Kamu mulai dari teks atau topik, lalu ekspor PowerPoint (.pptx) yang sepenuhnya bisa diedit langsung di browser.",
      ),
    ],
    [
      L("How long does my API key stay active?", "Berapa lama API key-ku tetap aktif?"),
      L(
        "For your signed-in session, so long editing sessions are fine. It's forgotten when you sign out, after 12 hours of inactivity, or right away when you press “Forget key now” in AI provider settings. It lives in an encrypted server cache, never in our database, your browser's localStorage or logs.",
        "Selama sesi login-mu, jadi sesi edit yang panjang pun aman. Key dilupakan saat kamu keluar, setelah 12 jam tidak aktif, atau langsung saat kamu menekan “Lupakan key sekarang” di pengaturan provider AI. Key ada di cache server terenkripsi, tidak pernah di database kami, localStorage browser, atau log.",
      ),
    ],
  ];

  return (
    <div className="landing">
      <Hero lang={lang} />

      <section className="sec" id="how">
        <div className="wrap">
          <div className="sec-hd rv in">
            <span className="eyebrow">{L("How it works", "Cara kerja")}</span>
            <h2 className="h2">
              {L(
                "From notes to a deck you can actually deliver",
                "Dari catatan ke deck yang benar-benar bisa dibawakan",
              )}
            </h2>
            <p className="muted">
              {L(
                "You don't need to learn any slide syntax. The engine runs behind the scenes and exports a PowerPoint you can edit.",
                "Kamu tidak perlu belajar sintaks slide apa pun. Mesinnya berjalan di belakang layar dan menghasilkan PowerPoint yang bisa diedit.",
              )}
            </p>
          </div>
          <ol className="flow">
            {howSteps.map((step, i) => (
              <li
                className="fl rv in"
                style={{ "--d": `${i * 0.07}s` } as CSSProperties}
                key={step.title}
              >
                <span className="fn">{i + 1}</span>
                <div className="fi">
                  <Icon name={step.icon} size="lg" />
                </div>
                <h3>{step.title}</h3>
                <p>{step.body}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="sec alt" id="examples">
        <div className="wrap">
          <div className="sec-hd rv in">
            <span className="eyebrow">
              {L("Examples · no sign-in needed", "Contoh · tanpa login")}
            </span>
            <h2 className="h2">
              {L(
                "Five templates, built for explaining things",
                "Lima template, dibuat untuk menjelaskan",
              )}
            </h2>
            <p className="muted">
              {L(
                "Every template renders covers, bullet points, code and simple diagrams at 16:9. Example content below is placeholder.",
                "Setiap template merender cover, poin, kode, dan diagram sederhana pada 16:9. Isi contoh di bawah adalah placeholder.",
              )}
            </p>
          </div>
          <ExamplesStage lang={lang} />
        </div>
      </section>

      <section className="sec" id="lang">
        <div className="wrap lang-grid">
          <div className="rv in">
            <span className="eyebrow">English · Bahasa Indonesia</span>
            <h2 className="h2">
              {L(
                "Interface language and presentation language are two separate settings",
                "Bahasa antarmuka dan bahasa presentasi adalah dua pengaturan terpisah",
              )}
            </h2>
            <p className="muted">
              {L(
                "Use the app in English and write slides in Indonesian, or the other way round. The outline, content, speaker notes and AI revisions follow the deck's language — not the interface or the language of your notes. Changing the interface never silently translates a deck.",
                "Pakai aplikasi dalam English dan tulis slide dalam Bahasa Indonesia, atau sebaliknya. Kerangka, isi, catatan pembicara, dan revisi AI mengikuti bahasa deck — bukan bahasa antarmuka atau bahasa catatanmu. Mengganti antarmuka tidak pernah menerjemahkan deck diam-diam.",
              )}
            </p>
            <div className="lang-ctl">
              <div className="field">
                <span className="label">
                  <Icon name="languages" size="sm" />
                  {L("Interface language", "Bahasa antarmuka")}
                </span>
                <div className="seg">
                  {(["en", "id"] as const).map((v) => (
                    <button
                      key={v}
                      type="button"
                      className={dUi === v ? "on" : ""}
                      onClick={() => setDUi(v)}
                    >
                      {v === "en" ? "English" : "Bahasa Indonesia"}
                    </button>
                  ))}
                </div>
              </div>
              <div className="field">
                <span className="label">
                  <Icon name="presentation" size="sm" />
                  {L("Presentation language", "Bahasa presentasi")}
                </span>
                <div className="seg">
                  {(["en", "id"] as const).map((v) => (
                    <button
                      key={v}
                      type="button"
                      className={dDeck === v ? "on" : ""}
                      onClick={() => setDDeck(v)}
                    >
                      {v === "en" ? "English" : "Bahasa Indonesia"}
                    </button>
                  ))}
                </div>
              </div>
            </div>
            <p className="tiny muted" style={{ marginTop: 12 }}>
              {L(
                "Product names, quotes, code identifiers, URLs and technical terms can stay as they are.",
                "Nama produk, kutipan, identifier kode, URL, dan istilah teknis boleh tetap apa adanya.",
              )}
            </p>
          </div>
          <div
            className="lang-demo rv in"
            style={{ "--d": ".1s" } as CSSProperties}
            aria-live="polite"
          >
            <div className="ld-ui">
              <span className="badge ok">
                <Icon name="circle-check" size="sm" />
                {ldU("Saved", "Tersimpan")}
              </span>
              <span className="badge lang">{dDeck.toUpperCase()}</span>
              <span className="small muted">
                {ldU("Presentation language", "Bahasa presentasi")}:{" "}
                <b>{dDeck === "id" ? "Bahasa Indonesia" : "English"}</b>
              </span>
              <span className="ld-acts">
                <span className="btn sm">
                  <Icon name="download" size="sm" />
                  {ldU("Export", "Ekspor")}
                </span>
                <span className="btn sm primary">
                  <Icon name="monitor-play" size="sm" />
                  {ldU("Present", "Presentasikan")}
                </span>
              </span>
            </div>
            <div className="ld-slide">
              <SlidePreview frame slide={ldSlide} theme="minimal" n={2} total={8} />
            </div>
          </div>
        </div>
      </section>

      <section className="sec alt" id="costs">
        <div className="wrap">
          <div className="sec-hd rv in">
            <span className="eyebrow">{L("Free & costs", "Gratis & biaya")}</span>
            <h2 className="h2">
              {L(
                "Free to use. Honest about what AI costs.",
                "Gratis dipakai. Jujur soal biaya AI.",
              )}
            </h2>
            <p className="muted">
              {L("Shown before you create an account.", "Ditampilkan sebelum kamu membuat akun.")}
            </p>
          </div>
          <div className="cost">
            <article className="cc rv in">
              <div className="cc-ic ok">
                <Icon name="circle-check" size="lg" />
              </div>
              <h3>{L("Always free", "Selalu gratis")}</h3>
              <ul className="tick">
                <li>{L("Opening your existing decks", "Membuka deck yang sudah ada")}</li>
                <li>
                  {L(
                    "Manual editing, reordering, speaker notes",
                    "Edit manual, susun ulang, catatan pembicara",
                  )}
                </li>
                <li>{L("Presenting in the browser", "Presentasi di browser")}</li>
                <li>{L("PowerPoint (.pptx) downloads", "Unduh PowerPoint (.pptx)")}</li>
              </ul>
            </article>
            <article className="cc feat rv in" style={{ "--d": ".08s" } as CSSProperties}>
              <div className="cc-ic spark">
                <Icon name="sparkles" size="lg" />
              </div>
              <span className="badge spark cc-tag">{L("Once per account", "Sekali per akun")}</span>
              <h3>{L("1 free AI presentation", "1 presentasi AI gratis")}</h3>
              <p className="small muted">
                {L(
                  "One full job: one outline and one content generation, until a valid deck is ready to preview.",
                  "Satu pekerjaan utuh: satu kerangka dan satu pembuatan isi, sampai deck valid siap dipreview.",
                )}
              </p>
              <ul className="tick">
                <li>{L("Up to 12,000 characters of input", "Maksimal 12.000 karakter input")}</li>
                <li>
                  {L(
                    "5–10 slides, including cover and closing",
                    "5–10 slide, termasuk cover dan penutup",
                  )}
                </li>
                <li>
                  {L(
                    "Text, code and simple diagrams — no AI images",
                    "Teks, kode, dan diagram sederhana — tanpa gambar AI",
                  )}
                </li>
                <li>
                  {L(
                    "If it fails, your free credit is not used",
                    "Jika gagal, jatah gratismu tidak terpakai",
                  )}
                </li>
              </ul>
            </article>
            <article className="cc rv in" style={{ "--d": ".16s" } as CSSProperties}>
              <div className="cc-ic">
                <Icon name="key-round" size="lg" />
              </div>
              <h3>{L("Then, your own API key", "Setelah itu, API key sendiri")}</h3>
              <p className="small muted">
                {L(
                  "AI usage is billed by your chosen provider.",
                  "Biaya AI ditagihkan oleh penyedia pilihanmu.",
                )}
              </p>
              <ul className="tick">
                <li>
                  {L(
                    "OpenAI, Anthropic, Google, DeepSeek, Workers AI (Cloudflare) or an OpenAI-compatible endpoint",
                    "OpenAI, Anthropic, Google, DeepSeek, Workers AI (Cloudflare), atau endpoint kompatibel OpenAI",
                  )}
                </li>
                <li>
                  {L(
                    "Needed for new decks, full regeneration and one-slide revisions",
                    "Dibutuhkan untuk deck baru, generate ulang, dan revisi satu slide",
                  )}
                </li>
                <li>
                  {L(
                    "Limits and cost warnings shown before every generation",
                    "Batas dan peringatan biaya tampil sebelum setiap generate",
                  )}
                </li>
                <li>
                  {L(
                    "No made-up estimates — we link the provider's official pricing",
                    "Tanpa estimasi karangan — kami tautkan harga resmi penyedia",
                  )}
                </li>
              </ul>
            </article>
          </div>
          <div className="limits rv in">
            <div className="lm">
              <Icon name="layout-grid" size="sm" />
              <span>
                <b>20</b> {L("decks per account", "deck per akun")}
              </span>
            </div>
            <div className="lm">
              <Icon name="hard-drive" size="sm" />
              <span>
                <b>100 MiB</b> {L("storage per account", "penyimpanan per akun")}
              </span>
            </div>
            <div className="lm">
              <Icon name="gauge" size="sm" />
              <span>
                {L(
                  "Rate limits and a daily spending cap protect the free trial",
                  "Rate limit dan pagu harian menjaga percobaan gratis",
                )}
              </span>
            </div>
            <p className="tiny muted">
              {L(
                "“Free” describes the price to you. Running the hosted service still costs money, so these limits apply. Self-hosting is always an option.",
                "“Gratis” menjelaskan harga bagimu. Menjalankan layanan hosted tetap berbiaya, jadi batas ini berlaku. Self-host selalu bisa jadi pilihan.",
              )}
            </p>
          </div>
        </div>
      </section>

      <section className="sec" id="privacy">
        <div className="wrap priv">
          <div className="rv in">
            <span className="eyebrow">{L("Privacy & your key", "Privasi & key-mu")}</span>
            <h2 className="h2">
              {L(
                "Your key is used for your job, then forgotten",
                "Key-mu dipakai untuk pekerjaanmu, lalu dilupakan",
              )}
            </h2>
            <ul className="plist">
              <li>
                <Icon name="lock" size="sm" />
                <span>
                  {L(
                    "Sent to our backend over HTTPS and used only to call the official provider you picked.",
                    "Dikirim ke backend lewat HTTPS dan hanya dipakai untuk memanggil penyedia resmi yang kamu pilih.",
                  )}
                </span>
              </li>
              <li>
                <Icon name="database" size="sm" />
                <span>
                  {L(
                    "Never stored in our database, your browser's localStorage, logs, analytics, decks or exports.",
                    "Tidak disimpan di database, localStorage browser, log, analytics, deck, atau ekspor.",
                  )}
                </span>
              </li>
              <li>
                <Icon name="timer" size="sm" />
                <span>
                  {L(
                    "Held in an encrypted server cache for your signed-in session, so jobs can run through long editing sessions. Forgotten when you sign out, after 12 hours of inactivity, when a job is cancelled, or when you press “Forget key now”.",
                    "Disimpan di cache server terenkripsi selama sesi login-mu, agar pekerjaan tetap jalan walau sesi edit-nya panjang. Dilupakan saat kamu keluar, setelah 12 jam tidak aktif, saat pekerjaan dibatalkan, atau saat kamu menekan “Lupakan key sekarang”.",
                  )}
                </span>
              </li>
              <li>
                <Icon name="send" size="sm" />
                <span>
                  {L(
                    "The provider receives what's sent for that job. A one-slide revision sends that slide and the minimum context — not your whole deck collection.",
                    "Penyedia menerima input yang dikirim untuk pekerjaan itu. Revisi satu slide mengirim slide itu dan konteks minimum — bukan seluruh koleksi deck-mu.",
                  )}
                </span>
              </li>
              <li>
                <Icon name="info" size="sm" />
                <span>
                  {L(
                    "We can't promise what a provider keeps — their own policy applies. And because there's a backend, we don't claim your key stays “only on your device”.",
                    "Kami tidak bisa menjanjikan apa yang disimpan penyedia — kebijakan mereka berlaku. Karena ada backend, kami tidak mengklaim key “hanya di perangkatmu”.",
                  )}
                </span>
              </li>
            </ul>
          </div>
          <div
            className="keyflow rv in"
            style={{ "--d": ".1s" } as CSSProperties}
            aria-hidden="true"
          >
            <div className="kf-node">
              <span className="av">DU</span>
              <b>{L("You", "Kamu")}</b>
              <small>{L("masked field", "field tersamar")}</small>
            </div>
            <div className="kf-line">
              <span className="pkt" />
              <em>HTTPS</em>
            </div>
            <div className="kf-node mid">
              <LogoMark />
              <b>{L("AzSlides backend", "Backend AzSlides")}</b>
              <small className="mono">{L("cache · signed-in session", "cache · sesi login")}</small>
            </div>
            <div className="kf-line">
              <span className="pkt d2" />
              <em>{L("this job only", "pekerjaan ini saja")}</em>
            </div>
            <div className="kf-node">
              <span className="pv">AI</span>
              <b>{L("Your provider", "Penyedia pilihanmu")}</b>
              <small>{L("bills you directly", "menagihmu langsung")}</small>
            </div>
            <div className="kf-not">
              <span>
                <Icon name="ban" size="sm" />
                {L("database", "database")}
              </span>
              <span>
                <Icon name="ban" size="sm" />
                localStorage
              </span>
              <span>
                <Icon name="ban" size="sm" />
                {L("logs", "log")}
              </span>
              <span>
                <Icon name="ban" size="sm" />
                {L("exports", "ekspor")}
              </span>
            </div>
          </div>
        </div>
      </section>

      <section className="sec alt" id="selfhost">
        <div className="wrap own">
          <div className="term rv in">
            <div className="term-hd">
              <i />
              <i />
              <i />
              <span className="mono">dasar-autentikasi-web/</span>
            </div>
            <div className="tree mono">
              <div>
                <Icon name="folder-open" size="sm" /> dasar-autentikasi-web/
              </div>
              <div className="in">
                <Icon name="file-code-2" size="sm" /> deck.pptx
              </div>
              <div className="in">
                <Icon name="package" size="sm" /> slides.json{" "}
                <span className="mute2"># structured content</span>
              </div>
              <div className="in">
                <Icon name="file-text" size="sm" /> README.md
              </div>
              <div className="in">
                <Icon name="folder-open" size="sm" /> assets/{" "}
                <span className="mute2"># only what the deck uses</span>
              </div>
              <div className="in">
                <Icon name="layout-template" size="sm" /> theme/{" "}
                <span className="mute2"># technical</span>
              </div>
            </div>
            <pre className="mono cmd">
              <span className="p">$</span> unzip dasar-autentikasi-web.zip{"\n"}
              <span className="p">$</span> open deck.pptx{" "}
              <span className="mute2"># edit in PowerPoint</span>
              {"\n"}
              <span className="p">$</span> cat slides.json{" "}
              <span className="mute2"># structured content</span>
            </pre>
          </div>
          <div className="rv in" style={{ "--d": ".1s" } as CSSProperties}>
            <span className="eyebrow">
              {L("Own your source · Self-host", "Sumber milikmu · Self-host")}
            </span>
            <h2 className="h2">
              {L(
                "Take your deck anywhere. Run the whole app yourself.",
                "Bawa deck-mu ke mana saja. Jalankan aplikasinya sendiri.",
              )}
            </h2>
            <p className="muted">
              {L(
                "The download has deck.pptx with fully editable slides, a slides.json of the structured content, and a README that explains the files. No keys, session tokens or expiring private links inside.",
                "Unduhannya berisi deck.pptx dengan slide yang sepenuhnya bisa diedit, slides.json berisi konten terstruktur, dan README yang menjelaskan berkasnya. Tanpa key, token sesi, atau tautan privat yang kedaluwarsa.",
              )}
            </p>
            <ul className="tick" style={{ marginTop: 16 }}>
              <li>
                {L(
                  "Open source and designed to self-host",
                  "Open source dan dirancang untuk self-host",
                )}
              </li>
              <li>
                {L(
                  "Self-host runs one private workspace; public sign-up is off by default",
                  "Self-host menjalankan satu workspace pribadi; registrasi publik nonaktif secara default",
                )}
              </li>
              <li>
                {L(
                  "Without a sponsor key the free trial shows as unavailable — your own key still works",
                  "Tanpa key sponsor, percobaan gratis tampil tidak tersedia — key sendiri tetap berfungsi",
                )}
              </li>
            </ul>
            <div className="cta soon-cta" style={{ marginTop: 20 }}>
              <span className="btn is-disabled" aria-disabled="true">
                <Icon name="book-open" size="sm" />
                {L("Self-host guide", "Panduan self-host")}
              </span>
              <span className="badge soon-b">
                <Icon name="clock" size="sm" />
                {L("Coming soon", "Segera hadir")}
              </span>
            </div>
          </div>
        </div>
      </section>

      <section className="sec" id="faq">
        <div className="wrap faq-wrap">
          <div className="sec-hd rv in">
            <span className="eyebrow">FAQ</span>
            <h2 className="h2">{L("Good to know", "Perlu diketahui")}</h2>
          </div>
          <div className="faq rv in">
            {faqs.map(([q, a], i) => (
              <details key={q} open={i === 0}>
                <summary>
                  {q}
                  <Icon name="chevron-down" size="sm" />
                </summary>
                <p>{a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      <section className="final">
        <div className="wrap final-in rv in">
          <LogoMark />
          <h2 className="h2">
            {L("Start with the notes you already have", "Mulai dari catatan yang sudah kamu punya")}
          </h2>
          <p className="muted">
            {L(
              "Review facts and examples before you present.",
              "Tinjau fakta dan contoh sebelum presentasi.",
            )}
          </p>
          <div className="cta">
            <a className="btn primary lg" href="/auth">
              <Icon name="sparkles" />
              {L("Create presentation", "Buat presentasi")}
            </a>
          </div>
        </div>
      </section>
    </div>
  );
}
