import { describe, expect, it } from "vitest";

import { applyTheme, parseTheme, themeClass, themeCookie, THEME_COOKIE } from "./theme";

function fakeRoot(initial: string[] = []) {
  const set = new Set(initial);
  return {
    set,
    root: {
      classList: {
        add: (c: string) => void set.add(c),
        remove: (...cs: string[]) => cs.forEach((c) => set.delete(c)),
      } as unknown as DOMTokenList,
    },
  };
}

describe("tema por cookie", () => {
  it("acepta solo claro, oscuro y sistema; cualquier otro valor es «sistema»", () => {
    expect(parseTheme("light")).toBe("light");
    expect(parseTheme("dark")).toBe("dark");
    expect(parseTheme("system")).toBe("system");
    for (const value of ["", "DARK", "<script>", "dark; Path=/", null, undefined]) {
      expect(parseTheme(value)).toBe("system");
    }
  });

  it("«sistema» no lleva clase (lo resuelve prefers-color-scheme)", () => {
    expect(themeClass("light")).toBe("light");
    expect(themeClass("dark")).toBe("dark");
    expect(themeClass("system")).toBeUndefined();
  });

  it("la cookie no es HttpOnly, es SameSite=Lax y dura un año; Secure solo bajo HTTPS", () => {
    const plain = themeCookie("dark", false);
    expect(plain).toBe(`${THEME_COOKIE}=dark; Path=/; Max-Age=31536000; SameSite=Lax`);
    expect(plain).not.toMatch(/HttpOnly/i);
    expect(themeCookie("light", true)).toMatch(/; Secure$/);
  });

  it("applyTheme conmuta la clase de <html> sin dejar la anterior", () => {
    const { set, root } = fakeRoot(["light"]);
    applyTheme(root, "dark");
    expect([...set]).toEqual(["dark"]);
    applyTheme(root, "system");
    expect([...set]).toEqual([]);
    applyTheme(root, "light");
    expect([...set]).toEqual(["light"]);
  });
});
