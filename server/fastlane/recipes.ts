/** Direct routes: one address instead of many clicks. None of them sends anything; `final` names the button that would, which always asks. */
export type Args = Record<string, string>;
export type Final = { title: string; /** must be visible on the page before the button may be pressed */ want: string[]; buttons: string[]; page: RegExp; /** the only site where the button may be pressed */ site: string; preview: string; /** fields that always hold something on this form */ normal?: RegExp; /** the page holds only this one message */ whole?: boolean };
export type Recipe = { about: string; url(a: Args): string; final?(a: Args): Final };
const u = (base: string, q: Record<string, string | undefined>): string => { const p = Object.entries(q).filter(([, v]) => v).map(([k, v]) => `${k}=${encodeURIComponent(v!)}`).join('&'); return base + (p ? (base.includes('?') ? '&' : '?') + p : ''); };
const need = (a: Args, ...k: string[]): void => { const m = k.find((x) => !a[x]?.trim()); if (m) throw new Error(`"${m}" is missing`); };
/** "tomorrow 17:00" to calendar dates on this computer's clock, so neither the model nor a macro ever holds a fixed date. */
export function dates(when: string, mins = 60, now = new Date()): string {
  const m = /^(today|tomorrow|(?:sun|mon|tues|wednes|thurs|fri|satur)day|\d{4}-\d\d-\d\d) (\d\d):(\d\d)$/.exec(when.toLowerCase()); if (!m) throw new Error('that is not a day and time');
  const d = /^\d/.test(m[1]!) ? new Date(m[1] + 'T00:00') : new Date(now);
  if (m[1] === 'tomorrow') d.setDate(d.getDate() + 1); else if (/day$/.test(m[1]!) && m[1] !== 'today') { const k = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'].indexOf(m[1]!); d.setDate(d.getDate() + ((k - d.getDay() + 7) % 7 || 7)); }
  d.setHours(+m[2]!, +m[3]!, 0, 0); const p = (n: number) => String(n).padStart(2, '0'), f = (x: Date) => `${x.getFullYear()}${p(x.getMonth() + 1)}${p(x.getDate())}T${p(x.getHours())}${p(x.getMinutes())}00`; return f(d) + '/' + f(new Date(+d + mins * 60_000));
}
const at = <T extends Record<string, string>>(a: Args, order: T): string => Object.entries(order).filter(([k]) => a[k]).map(([k, label]) => `${label}: ${a[k]}`).join('\n');
export const RECIPES: Record<string, Recipe> = {
  'mail.compose': { about: 'to subject body', url: (a) => { need(a, 'to'); return u('https://mail.google.com/mail/?view=cm&fs=1', { to: a.to, su: a.subject, body: a.body }); }, final: (a) => ({ title: `Send this email${a.name ? ` to ${a.name}` : ''}?`, want: [a.to!, a.subject ?? '', a.body ?? ''].filter(Boolean), buttons: ['Send'], page: /gmail|compose/i, site: 'mail.google.com', whole: true, preview: at(a, { name: 'Person', to: 'To', subject: 'Subject', body: 'Text' }) }) },
  'mail.open': { about: '', url: () => 'https://mail.google.com/' },
  'mail.search': { about: 'q', url: (a) => { need(a, 'q'); return 'https://mail.google.com/mail/u/0/#search/' + encodeURIComponent(a.q!); } },
  'whatsapp.write': { about: 'phone text', url: (a) => { need(a, 'phone', 'text'); return u('https://web.whatsapp.com/send', { phone: a.phone!.replace(/\D/g, ''), text: a.text }); }, final: (a) => ({ title: `Send this message${a.name ? ` to ${a.name}` : ''}?`, want: [a.text!], buttons: ['Send'], page: /whatsapp/i, site: 'web.whatsapp.com', normal: /^(chats|all|unread|favou?rites|groups|status|channels|communities)$/i, preview: at(a, { name: 'Person', phone: 'WhatsApp number', text: 'Text' }) }) },
  'whatsapp.open': { about: '', url: () => 'https://web.whatsapp.com/' },
  'youtube.home': { about: '', url: () => 'https://www.youtube.com/' },
  'youtube.search': { about: 'q', url: (a) => { need(a, 'q'); return u('https://www.youtube.com/results', { search_query: a.q }); } },
  'web.search': { about: 'q', url: (a) => { need(a, 'q'); return u('https://www.google.com/search', { q: a.q }); } },
  'amazon.search': { about: 'q', url: (a) => { need(a, 'q'); return u('https://www.amazon.in/s', { k: a.q }); } },
  'calendar.add': { about: 'title when="tomorrow 17:00" mins details', url: (a) => { need(a, 'title', 'when'); return u('https://calendar.google.com/calendar/render?action=TEMPLATE', { text: a.title, dates: dates(a.when!, +(a.mins ?? 60)), details: a.details }); }, final: (a) => ({ title: 'Save this event?', want: [a.title!], buttons: ['Save'], page: /calendar/i, site: 'calendar.google.com', whole: true, normal: /^((start|end) (date|time)|(event )?(date|time)|time ?zone|all day|does not repeat|repeat\w*|recurrence|notification\w*|.*\bnotification( (method|time|unit|type)\w*)?|(event )?colou?r|calendar|show as|availability|visibility|busy|free)$/i, preview: at(a, { title: 'Event', when: 'When', details: 'Details' }) }) },
  'maps.route': { about: 'to from by="train|car|walk|bike"', url: (a) => { need(a, 'to'); const by = a.by && { train: 'transit', bus: 'transit', metro: 'transit', car: 'driving', walk: 'walking', foot: 'walking', bike: 'bicycling', cycle: 'bicycling' }[a.by.toLowerCase()]; return u('https://www.google.com/maps/dir/?api=1', { origin: a.from, destination: a.to, travelmode: by || undefined }); } },
  'docs.new': { about: '', url: () => 'https://docs.new/' }, 'sheets.new': { about: '', url: () => 'https://sheets.new/' }, 'slides.new': { about: '', url: () => 'https://slides.new/' },
  'settings.page': { about: 'page=bluetooth|network-wifi|display|sound|windowsupdate|printers|batterysaver|appsfeatures|nightlight|personalization', url: (a) => { need(a, 'page'); if (!/^[a-z-]{2,40}$/.test(a.page!)) throw new Error('that is not a settings page'); return 'ms-settings:' + a.page; } },
};
export const recipe = (name: string): Recipe | undefined => (Object.hasOwn(RECIPES, name) ? RECIPES[name] : undefined);
