import { describe, expect, test } from "bun:test";
import { STRINGS, t } from "./i18n.ts";

describe("i18n completeness (F10 foundation)", () => {
  test("en and id have exactly the same keys", () => {
    expect(Object.keys(STRINGS.id).sort()).toEqual(Object.keys(STRINGS.en).sort());
  });

  test("no empty translations", () => {
    for (const lang of ["en", "id"] as const) {
      for (const [k, v] of Object.entries(STRINGS[lang])) {
        expect(v.trim().length, `${lang}.${k}`).toBeGreaterThan(0);
      }
    }
  });

  test("interpolates {vars}", () => {
    expect(t("en", "onboarding.stepOf", { n: 2 })).toBe("Step 2 of 3");
    expect(t("id", "settings.deleteBody", { word: "HAPUS" })).toContain("HAPUS");
  });

  test("falls back to English for unknown interpolation safety", () => {
    // t() never returns undefined for known keys in either language.
    expect(t("id", "auth.google")).toBe("Lanjutkan dengan Google");
    expect(t("en", "auth.google")).toBe("Continue with Google");
  });
});
