import type { Step } from "./src/brain.ts";
export const GOAL = (n = "Arc reactor core", q = "2", who = "Tony Stark", addr = "10880 Malibu Point", city = "Malibu", note = "Leave at the gate") =>
  `Order "${n}" quantity "${q}" for "${who}" to "${addr}", "${city}", note "${note}"`;
const T = (name: string, text: string) => ({ do: "type", at: { role: "textbox", name }, text }) as const; const C = (role: string, name: string) => ({ do: "click", at: { role, name } }) as const;
/** 15 screen actions over four pages, the last one buys. */
export const order = (n = "Arc reactor core", q = "2", who = "Tony Stark", addr = "10880 Malibu Point", city = "Malibu", note = "Leave at the gate"): Step[] => [
  { at: /^Shop$/, actions: [T("Search parts", n), C("button", "Search"), { do: "expect", title: "^Results" }] },
  { at: /^Results/, actions: [C("link", n), { do: "expect", title: `^${n}$` }] },
  { at: new RegExp(`^${n}$`), actions: [T("Quantity", q), C("button", "Continue to checkout"), { do: "expect", title: "^Checkout" }] },
  { at: /^Checkout/, actions: [T("Full name", who), T("Street address", addr), T("City", city), T("Delivery note", note), C("button", "Place order"), { do: "expect", title: "^Order placed" }] },
  { at: /^Order placed/, actions: [{ do: "done" }] },
];
