/** A person the owner saved. Used only when exactly one contact fits the name that was said. */
export type Contact = {
  id: string; name: string; nicknames: string[];
  phone?: string; email?: string;
  created: number; updated: number;
};
export type ContactDraft = { name: string; nicknames?: string[]; phone?: string; email?: string };
export type ContactSave = { ok: true; id: string; contact: Contact } | { ok: false; why: string };
