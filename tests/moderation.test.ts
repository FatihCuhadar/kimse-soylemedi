import { describe, expect, it } from "vitest";
import { moderate } from "../src/lib/moderation";

describe("Küfür ve kişisel veri filtresi", () => {
  it("küfürleri yakalar (büyük harf, leet, ayrık yazım)", () => {
    for (const s of ["amk", "AMK", "s1kt1r", "Orospu çocuğu", "siktir git"]) expect(moderate(s)).toMatchObject({ ok: false, reason: "profanity" });
  });
  it("masum kelimelere takılmaz", () => {
    for (const s of ["ananas", "sikke", "Amasya", "göğüs kafesi", "Anamur", "kahvaltı", "sucuk", "Gotik", "Siirt"]) expect(moderate(s)).toEqual({ ok: true });
  });
  it("telefon, e-posta, link ve kullanıcı adı reddedilir", () => {
    for (const s of ["0532 123 45 67", "ali@ornek.com", "https://x.com/abc", "@kullanici", "12345678901"]) expect(moderate(s)).toMatchObject({ ok: false, reason: "pii" });
  });
  it("boş ve aşırı uzun cevap reddedilir", () => {
    expect(moderate("   ")).toMatchObject({ ok: false, reason: "empty" });
    expect(moderate("a".repeat(120))).toMatchObject({ ok: false, reason: "too_long" });
  });
});
