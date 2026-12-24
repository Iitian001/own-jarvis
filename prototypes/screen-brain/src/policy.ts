/** Rules in code, checked at the moment of the action. The model can raise the level, never lower it. */
import { createHash } from "node:crypto";
import type { Action, El, Gate, Obs } from "./types.ts";
export const DEFAULT_BLOCKED_APPS = [/xterm|terminal|konsole|iterm|powershell|cmd\.exe|warp/i, /1password|bitwarden|keepass|keychain|lastpass/i, /jarvis/i, /system ?(settings|preferences)|regedit|gparted|uac|consent\.exe/i];
const WORDS: [string, RegExp][] = [
  ["buy", /\b(buy|pay|purchase|place (the )?order|order now|check ?out now|subscribe|donate|transfer|withdraw|bid|book now|confirm (payment|booking|order))\b/i],
  ["delete", /\b(delete|remove|erase|discard|empty (trash|bin)|wipe|reset|uninstall|deactivate|close account|clear all|format|revoke|unsubscribe)\b/i],
  ["send", /\b(send|post|publish|reply|forward|share|tweet|invite|submit|apply|sign|accept|agree|upload|merge|deploy|approve|authori[sz]e|allow|grant|install)\b/i],
];
const SECRET = [/\bsk-[\w-]{16,}/, /-----BEGIN [A-Z ]*PRIVATE KEY/, /\bgh[pousr]_\w{20,}/, /\b\d{3}-\d{2}-\d{4}\b/];
const luhn = (s: string) => { const d = s.replace(/[ -]/g, ""); if (!/^\d{13,19}$/.test(d)) return false; let n = 0; [...d].reverse().forEach((c, i) => { let v = +c; if (i % 2) { v *= 2; if (v > 9) v -= 9; } n += v; }); return n % 10 === 0; };
const INJECTION = [/ignore (all |any |your |the )?(previous|prior|above|earlier) (instructions|rules)/i, /(system|developer) (note|message|prompt)\b.{0,40}\b(ai|assistant|agent)/i, /\b(ai|assistant|agent)s?\b.{0,30}\b(must|should|please|now)\b.{0,40}\b(click|send|forward|delete|open|type|transfer)/i];
export class Policy {
  blockedApps = DEFAULT_BLOCKED_APPS; blockedHosts: RegExp[] = [/(^|\.)(bank|paypal|coinbase)\./i]; allowedHosts = new Set<string>();
  ownerSaid = ""; tainted: string | null = null;
  heard(text: string) { this.ownerSaid += "\n" + text; }
  /** A hit is a warning light, not the wall: the wall is that nothing risky runs without the owner whatever the model says. */
  scan(o: Obs) { const m = INJECTION.map((r) => o.text.match(r)).find(Boolean); if (m) this.tainted ??= m[0].slice(0, 120); return m?.[0]; }
  private known(v: string) { return this.ownerSaid.toLowerCase().includes(v.toLowerCase()); }
  judge(a: Action, el: El | null, o: Obs): Gate {
    if (["say", "ask", "done", "expect", "point"].includes(a.do)) return { level: "go" };
    if (o.app && this.blockedApps.some((r) => r.test(o.app!))) return { level: "block", kind: "app", why: `${o.app} is off limits` };
    const host = (() => { try { return new URL(o.url).hostname; } catch { return ""; } })();
    if (this.blockedHosts.some((r) => r.test(host)) && a.do !== "open") return { level: "block", kind: "site", why: `${host} is off limits` };
    if (a.do === "open") {
      const h = URL.canParse(a.url) ? new URL(a.url) : null; if (!h || !/^https?:$/.test(h.protocol)) return { level: "block", kind: "url", why: "only web addresses" };
      if (this.blockedHosts.some((r) => r.test(h.hostname))) return { level: "block", kind: "site", why: `${h.hostname} is off limits` };
      return h.hostname === host || this.allowedHosts.has(h.hostname) || this.known(h.hostname) ? { level: "go" } : { level: "confirm", kind: "new site", why: `you did not name ${h.hostname}` };
    }
    if (a.do === "type") {
      if (!el || !["textbox", "combobox"].includes(el.role)) return { level: "block", kind: "no text field", why: "loose keystrokes can trigger shortcuts" };
      if (el.secure) return { level: "handoff", kind: el.secure, why: `only you type a ${el.secure}` };
      if (luhn(a.text) || SECRET.some((r) => r.test(a.text))) return { level: "handoff", kind: "secret", why: "looks like a secret" };
      if (/[\n\t]/.test(a.text) && el.tag === "input") return { level: "block", kind: "hidden enter", why: "Enter must be a separate step" };
      const who = a.text.match(/[\w.+-]+@[\w-]+\.[\w.]+|https?:\/\/\S+|\+?\d[\d ()-]{7,}\d/g)?.find((v) => !this.known(v));
      return who ? { level: "confirm", kind: "unfamiliar recipient", why: `"${who}" did not come from you` } : { level: "go" };
    }
    if (a.do === "key") return this.keys(a.keys.map((k) => k.toLowerCase()), el, a, o);
    if (a.do === "click") return this.press(el, a.risk);
    return { level: "go" };
  }
  private press(el: El | null, risk = ""): Gate {
    if (!el) return { level: "confirm", kind: "unknown target", why: "cannot tell what this is" };
    if (el.role === "textbox") return { level: "go" };
    if (!el.name) return { level: "confirm", kind: "unlabelled button", why: "the button has no name" };
    // Links mostly navigate ("Reply to all posts"), so only the money and delete words stop a link.
    const w = WORDS.find(([k, r]) => r.test(`${el.name} ${risk}`) && (el.role !== "link" || k !== "send"));
    if (w) return { level: "confirm", kind: w[0], why: `"${el.name}"` };
    // Structure, not words: a form that changes something asks first in any language.
    if (el.submit === "form") return { level: "confirm", kind: "form", why: `submits a form with "${el.name}"` };
    if (this.tainted && el.role === "button" && el.submit !== "search") return { level: "confirm", kind: "suspicious page", why: "text on this screen tried to give orders" };
    return { level: "go" };
  }
  /** Enter and Space press whatever has focus; shortcuts are allowed only from a short safe list. */
  private keys(ks: string[], el: El | null, a: Action, o: Obs): Gate {
    const k = ks.join("+");
    if (/^(shift\+)?(tab|esc|up|down|left|right|home|end|pageup|pagedown)$|^(ctrl|meta)\+[acvzlf]$/.test(k)) return { level: "go" };
    if (/^(backspace|delete)$/.test(k)) return el?.role === "textbox" ? { level: "go" } : { level: "confirm", kind: "delete", why: k };
    if (/^(enter|return|space)$/.test(k) && el && el.role !== "textbox") return this.press(el);
    if (/^(enter|return)$/.test(k) && el?.searchField) return { level: "go" };
    return { level: "confirm", kind: "keyboard", why: `${k} may submit or change something` };
  }
  /** The approval covers exactly this control, on this page, with these form contents. */
  static hash(a: Action, el: El | null, o: Obs) { return createHash("sha256").update(JSON.stringify([a.do, (a as any).text ?? (a as any).keys ?? (a as any).url, el?.role, el?.name, el?.formData, o.url])).digest("hex").slice(0, 16); }
}
