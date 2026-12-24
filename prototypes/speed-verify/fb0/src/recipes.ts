/** Direct routes: one address instead of many clicks. None of them sends anything. */
import type { Act } from "./types.ts";
const u = (base: string, q: Record<string, string | undefined>) => { const p = Object.entries(q).filter(([, v]) => v).map(([k, v]) => `${k}=${encodeURIComponent(v!)}`).join("&"); return base + (p ? (base.includes("?") ? "&" : "?") + p : ""); };
const url = (s: string): Act => ({ do: "url", url: s, built: true });
/** "tomorrow 17:00" to calendar dates on this computer's clock, so neither the model nor a macro ever holds a fixed date. */
export function dates(when: string, mins = 60, now = new Date()) { const m = /^(today|tomorrow|(?:sun|mon|tues|wednes|thurs|fri|satur)day|\d{4}-\d\d-\d\d) (\d\d):(\d\d)$/.exec(when.toLowerCase()); if (!m) throw new Error("bad date"); const d = /^\d/.test(m[1]) ? new Date(m[1] + "T00:00") : new Date(now); if (m[1] === "tomorrow") d.setDate(d.getDate() + 1); else if (/day$/.test(m[1]) && m[1] !== "today") { const k = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"].indexOf(m[1]); d.setDate(d.getDate() + ((k - d.getDay() + 7) % 7 || 7)); } d.setHours(+m[2], +m[3], 0, 0); const f = (x: Date) => `${x.getFullYear()}${String(x.getMonth() + 1).padStart(2, "0")}${String(x.getDate()).padStart(2, "0")}T${String(x.getHours()).padStart(2, "0")}${String(x.getMinutes()).padStart(2, "0")}00`; return f(d) + "/" + f(new Date(+d + mins * 60000)); }
export type Args = Record<string, string>;
export const RECIPES: Record<string, (a: Args) => Act[]> = {
  "mail.compose": a => [url(u("https://mail.google.com/mail/?view=cm&fs=1", { to: a.to, su: a.subject, body: a.body })), { do: "see", text: "Send" }],
  "mail.open": () => [url("https://mail.google.com/")],
  "mail.search": a => [url("https://mail.google.com/mail/u/0/#search/" + encodeURIComponent(a.q))],
  "whatsapp.write": a => [url(u("https://web.whatsapp.com/send", { phone: a.phone, text: a.text })), { do: "see", text: "Type a message" }],
  "whatsapp.open": () => [url("https://web.whatsapp.com/")],
  "youtube.search": a => [url(u("https://www.youtube.com/results", { search_query: a.q }))],
  "youtube.play": a => [url(u("https://www.youtube.com/results", { search_query: a.q })), { do: "press", target: "Top result", role: "link" }, { do: "see", text: "Now playing" }],
  "web.search": a => [url(u("https://www.google.com/search", { q: a.q }))],
  "amazon.search": a => [url(u("https://www.amazon.in/s", { k: a.q }))],
  "calendar.add": a => [url(u("https://calendar.google.com/calendar/render?action=TEMPLATE", { text: a.title, dates: dates(a.when, +(a.mins ?? 60)), details: a.details })), { do: "see", text: "Save" }],
  "maps.route": a => [url(u("https://www.google.com/maps/dir/?api=1", { origin: a.from, destination: a.to }))],
  "docs.new": () => [url("https://docs.new/")],
  "settings.page": a => [url("ms-settings:" + a.page)],
};
/** The button that finishes the job. Always goes through approval. */
export const FINAL: Record<string, { id: string; title: string; origin: string }> = { "mail.compose": { id: "send", title: "Send this email", origin: "mail.google.com" }, "whatsapp.write": { id: "send", title: "Send this message", origin: "web.whatsapp.com" }, "calendar.add": { id: "save", title: "Save this event", origin: "calendar.google.com" } };
