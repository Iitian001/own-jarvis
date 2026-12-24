/** Reads the page the owner can actually see. Hidden text is dropped, so invisible instructions never reach the model. */
import type { El, Obs, Target } from "./types.ts";
import type { Hands } from "./hands.ts";
const GRAB = () => {
  const w = window as any; const ox = window.screenX, oy = window.screenY + (window.outerHeight - window.innerHeight);
  const seen = (e: Element) => { const r = e.getBoundingClientRect(); return r.width > 1 && r.height > 1 && r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth && (e as any).checkVisibility({ opacityProperty: true, visibilityProperty: true }); };
  w.__desc = (e0: Element | null) => {
    const e = e0?.closest("a,button,input,select,textarea,[role],[onclick],[contenteditable=true]") as any; if (!e) return null;
    const r = e.getBoundingClientRect(), tag = e.tagName.toLowerCase(), type = (e.type ?? "").toLowerCase();
    const role = e.getAttribute("role") ?? (tag === "a" ? "link" : tag === "button" || ["submit", "button", "image"].includes(type) ? "button" : tag === "select" ? "combobox" : tag === "input" || tag === "textarea" ? "textbox" : "generic");
    const name = (e.getAttribute("aria-label") || (role === "textbox" ? e.labels?.[0]?.innerText || e.placeholder : e.innerText || e.value || e.title) || "").trim().slice(0, 120);
    const ac = e.autocomplete ?? "", secure = type === "password" ? "password" : /^cc-(number|csc|exp)/.test(ac) ? "card" : ac === "one-time-code" ? "code" : undefined;
    const form = e.form as HTMLFormElement | undefined; const isSubmit = role === "button" && form && (type === "submit" || type === "image");
    const search = form && (form.getAttribute("role") === "search" || !!form.closest("[role=search]"));
    return { role, name, tag, rect: { x: ox + r.x, y: oy + r.y, w: r.width, h: r.height }, value: secure ? undefined : e.value, secure,
      submit: isSubmit ? (search || form!.method === "get" ? "search" : "form") : null,
      searchField: role === "textbox" && !!search,
      formData: form ? JSON.stringify([...new FormData(form)].filter(([k]) => (form!.elements.namedItem(k) as any)?.type !== "password")) : undefined };
  };
  const els = [...document.querySelectorAll("a,button,input:not([type=hidden]),select,textarea,[role=button],[role=link],[role=textbox],[role=tab],[role=menuitem],[role=checkbox],[role=option],[contenteditable=true]")].filter(seen).slice(0, 400).map((e) => w.__desc(e));
  return { url: location.href, title: document.title, els, text: document.body?.innerText.slice(0, 6000) ?? "", loading: document.readyState !== "complete" };
};
export class World {
  page: any; hands: Hands;
  constructor(page: any, hands: Hands) { this.page = page; this.hands = hands; }
  async look(): Promise<Obs> {
    for (let i = 0; ; i++) try {
      const [o, a] = await Promise.all([this.page.evaluate(GRAB), this.hands.do("active")]);
      return { ...o, app: a.cls, t: performance.now() };
    } catch (e) { if (i > 40) throw e; await new Promise((r) => setTimeout(r, 15)); }  // navigation in flight
  }
  /** What is really under this pixel right now. */
  hit(x: number, y: number): Promise<El | null> {
    return this.page.evaluate(([x, y]: number[]) => { const w = window as any; const oy = window.screenY + (window.outerHeight - window.innerHeight); return w.__desc?.(document.elementFromPoint(x - window.screenX, y - oy)) ?? null; }, [x, y]).catch(() => null);
  }
  focused(): Promise<El | null> { return this.page.evaluate(() => { const w = window as any; const a = document.activeElement; return a && a !== document.body ? w.__desc?.(a) ?? null : null; }).catch(() => null); }
}
const norm = (s = "") => s.toLowerCase().replace(/\s+/g, " ").trim();
/** Exactly one match or nothing: two "Delete" buttons means ask the model, never guess. */
export function find(o: Obs, t: Target): El | null {
  const pool = o.els.filter((e) => !t.role || e.role === t.role), n = norm(t.name);
  const exact = pool.filter((e) => norm(e.name) === n); if (exact.length === 1) return exact[0];
  if (exact.length) return null;
  const part = pool.filter((e) => n && norm(e.name).includes(n)); return part.length === 1 ? part[0] : null;
}
