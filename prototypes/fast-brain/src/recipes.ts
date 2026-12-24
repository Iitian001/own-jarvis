/** Direct routes: one address instead of many clicks. None of them sends anything. */
import type { Act } from "./types.ts";
const u = (base: string, q: Record<string, string | undefined>) => { const p = Object.entries(q).filter(([, v]) => v).map(([k, v]) => `${k}=${encodeURIComponent(v!)}`).join("&"); return base + (p ? (base.includes("?") ? "&" : "?") + p : ""); };
const url = (s: string): Act => ({ do: "url", url: s, built: true });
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
  "calendar.add": a => [url(u("https://calendar.google.com/calendar/render?action=TEMPLATE", { text: a.title, dates: a.dates, details: a.details })), { do: "see", text: "Save" }],
  "maps.route": a => [url(u("https://www.google.com/maps/dir/?api=1", { origin: a.from, destination: a.to }))],
  "docs.new": () => [url("https://docs.new/")],
  "settings.page": a => [url("ms-settings:" + a.page)],
};
/** The button that finishes the job. Always goes through approval. */
export const FINAL: Record<string, { id: string; title: string }> = { "mail.compose": { id: "send", title: "Send this email" }, "whatsapp.write": { id: "send", title: "Send this message" }, "calendar.add": { id: "save", title: "Save this event" } };
