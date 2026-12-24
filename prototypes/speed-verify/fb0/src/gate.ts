/** The one door every action goes through. Default is ASK. Only things on a positive list run by themselves.
 *  There is no list of "bad words": an unknown button asks no matter what it is called. */
import { createHash } from "node:crypto";
import type { Act, Card, Ctl, From, Snap } from "./types.ts";
export type Verdict = { v: "run" } | { v: "ask"; card: Card } | { v: "no"; why: string };
/** Shipped, reviewed controls: exact origin + stable id + role. Everything else asks until the owner trusts it. */
const KNOWN = new Set(["mail.google.com|compose|button", "mail.google.com|inbox|link", "mail.google.com|sent|link", "mail.google.com|m1|row", "mail.google.com|reply|button", "web.whatsapp.com|c1|row", "web.whatsapp.com|c2|row", "app:whatsapp|c1|row", "youtube.com|full|button", "irctc.co.in|go|button"]);
/** Links we may follow by opening the address ourselves (never by clicking): pattern list, not word list. */
const LINKS = [/^https:\/\/www\.youtube\.com\/watch\?v=[\w-]{11}$/, /^https:\/\/[a-z]{2,3}\.wikipedia\.org\/wiki\/[^?#]+$/, /^https:\/\/www\.amazon\.in\/dp\/[A-Z0-9]{10}$/];
export const SITES = new Set(["mail.google.com", "web.whatsapp.com", "www.youtube.com", "www.google.com", "calendar.google.com", "www.amazon.in", "www.irctc.co.in", "docs.google.com", "docs.new", "en.wikipedia.org"]);
/** Native controls whose role itself only moves around. Web pages choose their own roles, so this never applies to web content. */
const NATIVE_NAV = new Set(["tabitem", "treeitem", "menu"]);
const EDIT = new Set(["textbox", "edit", "document"]);
const DOCS = /\.(pdf|docx?|xlsx?|pptx?|txt|csv|jpe?g|png|webp|mp4|mp3|mkv)$/i;
const KEYS = new Set(["pagedown", "pageup", "home", "end", "ctrl+t", "ctrl+tab", "ctrl+shift+tab", "ctrl+shift+t", "alt+left", "alt+right", "f5", "f11", "ctrl+c", "ctrl+plus", "ctrl+minus", "win+shift+s"]);
const TOGGLES = new Set(["bluetooth", "night light", "dark mode"]);
const h = (x: unknown) => createHash("sha256").update(JSON.stringify(x)).digest("hex").slice(0, 24);
/** What an approval is tied to: this control on this page with exactly this filled-in content. */
export const bind = (a: Act, s: Snap, el?: Ctl) => h([a, s.origin, s.page, el && [el.id, el.role, el.name], s.controls.filter(c => c.value !== undefined || c.id === "head" || c.id === "price").map(c => [c.id, c.name, c.value])]);
export class Gate {
  private granted = new Set<string>(); trusted = new Set<string>();
  grant(key: string) { this.granted.add(key); }
  /** One use only. */
  take(key: string) { return this.granted.delete(key); }
  clear() { this.granted.clear(); }
  judge(a: Act, s: Snap, el: Ctl | undefined, from: From): Verdict {
    const ask = (why: string): Verdict => ({ v: "ask", card: { key: bind(a, s, el), title: why, detail: [s.window, ...s.controls.filter(c => c.value || c.id === "head").map(c => `${c.name}: ${c.value ?? ""}`)].join(" | ") } });
    switch (a.do) {
      case "see": case "say": case "timer": case "scroll": case "volume": case "media": case "window": case "app": return { v: "run" };
      case "setting": return from === "owner" && TOGGLES.has(a.name) ? { v: "run" } : ask(`Change setting ${a.name}`);
      case "path": return /^([A-Za-z]:\\|\/(?!\/))[^:*?"<>|]*$/.test(a.path) && !/(^|[\\/])\.\.?([\\/]|$)/.test(a.path) && DOCS.test(a.path) ? { v: "run" } : ask(`Open ${a.path}`);
      case "key": return KEYS.has(a.combo.toLowerCase()) ? { v: "run" } : ask(`Press ${a.combo}`);
      case "close": return from === "owner" && !s.dirty ? { v: "run" } : ask(s.dirty ? "Close with unsaved work" : "Close window");
      case "url": { let u: URL; try { u = new URL(a.url); } catch { return { v: "no", why: "not an address" }; } if (u.protocol === "ms-settings:") return { v: "run" }; if (u.protocol !== "https:" && u.protocol !== "whatsapp:") return { v: "no", why: "only https" };
        // Only our own recipe code may set built; a plan line from the model can never carry it.
        if (a.built || LINKS.some(r => r.test(a.url)) || (SITES.has(u.hostname) && !u.search && u.pathname === "/")) return { v: "run" }; return ask(`Open ${u.hostname}`); }
      case "fill": if (!el) return { v: "no", why: "no field" }; if (el.secret) return { v: "no", why: "only you type passwords" }; if (s.terminal) return ask("Type into a terminal"); if (!EDIT.has(el.role)) return { v: "no", why: "not a text field" }; if (/[\r\n]/.test(a.text) && el.web) return ask("Text has line breaks, which can send a chat"); return el.web && !SITES.has(s.origin) && !SITES.has("www." + s.origin) && s.origin !== "app:whatsapp" ? ask(`Type into ${s.origin}`) : { v: "run" };
      case "press": if (!el) return { v: "no", why: "no control" }; if (el.secret) return { v: "no", why: "only you type passwords" }; { const k = `${s.origin}|${el.id}|${el.role}`; if (KNOWN.has(k) || this.trusted.has(k + "|" + el.name)) return { v: "run" }; if (!el.web && NATIVE_NAV.has(el.role)) return { v: "run" }; if (el.web && EDIT.has(el.role) && (SITES.has(s.origin) || SITES.has("www." + s.origin) || s.origin === "app:whatsapp")) return { v: "run" }; return ask(`Press ${el.name || "a button with no label"} in ${s.origin}`); }
    }
  }
  linkOk(href?: string) { return !!href && LINKS.some(r => r.test(href)); }
}
