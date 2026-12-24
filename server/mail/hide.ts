/**
 * One-time codes and links that sign somebody in are worth as much as a password. They are taken out of every mail before a model, a notice,
 * a log or the briefing sees it. Rather too much is hidden than too little: the owner can ask for the code in his own words.
 */
const ABOUT = new RegExp([
  String.raw`\b(?:otp|one[- ]?time|2fa|mfa|two[- ]?(?:factor|step)|pass ?code|(?:verification|security|confirmation|authentication|authorization|access|log[- ]?in|sign[- ]?in|activation|recovery|backup|temporary|secret|unique|single[- ]use|account|device)[- ]?(?:code|pin|number|password|key)|your code|is your (?:[\w.'-]{1,30} ){0,3}(?:code|pin)\b|\bpin[ :#]{1,3}\d{4}|(?:kod|kode|codice|c[óo]digo|pin|password|pass ?phrase|passwort|kennwort|passwd|pwd)\s?[:：]|(?:recovery|seed|secret|backup) (?:phrase|words)|code is|code:|enter (?:the|this) code|magic[- ]link|(?:use|enter|type|with|using) (?:the |this |your )?(?:following )?(?:code|pin)\b|\bcode\b[^\n\d]{0,20}\d[ -]?\d[ -]?\d[ -]?\d)`,
  String.raw`\b(?:(?:reset|change|set|forgot(?:ten)?|recover|create)\b.{0,30}\b(?:password|passcode|pin)|password reset|(?:confirm|verify|activate|validate)\b.{0,30}\b(?:e-?mail|address|account|identity|sign[- ]?in|log[- ]?in|device)|(?:sign|log)(?:ging|ing)?[- ]?in (?:link|to)\b)`,
  String.raw`(?:bestätigungs|sicherheits|einmal|verifizierungs|anmelde|zugangs)(?:code|passwort|kennwort)|passwort zurücksetzen|code de (?:vérification|sécurité|confirmation)|mot de passe|código de (?:verificación|seguridad|confirmación)|contraseña|codice di (?:verifica|sicurezza)|verificatiecode|código de verificação|senha|ओटीपी|सत्यापन|पासवर्ड|कोड|पिन नंबर|ওটিপি|验证码|驗證碼|校验码|动态密码|รหัส|mã xác|doğrulama kodu|kod weryfikacyjny|verifieringskod|wachtwoord|kode verifikasi|認証コード|確認コード|인증번호|код подтверждения|пароль|رمز`,
].join('|'), 'iu');
/** Words in an address that open something for whoever holds it. */
const KEYED = /reset|verif|confirm|activat|magic|recover|passw|sign-?in|log-?in|auth|token|otp|one-?time|invit|unlock|approve|ticket=|key=|code=|sig(?:nature)?=|jwt|session|secret|access/i;
/** Web addresses, those of apps, and those written without https. */
const ADDRESS = /(?:(?<![\w+.-])[a-z][a-z0-9+.-]{1,20}:\/\/|(?<![\w@/.-])(?:[a-z0-9-]{1,63}\.){1,8}[a-z]{2,24}(?=\/))[^\s<>"')\]]+/gi;
const longKey = (u: URL): boolean => [...u.pathname.split('/'), ...u.searchParams.values(), u.hash.slice(1)].some((x) => x.length >= 16 && /\d/.test(x) && /[a-z]/i.test(x) && !/^[\d-]+$/.test(x)) || [...u.searchParams.values()].some((x) => /^\d{4,10}$/.test(x));
const host = (s: string): URL | undefined => { try { return new URL(s); } catch { return undefined; } };
/** Is this mail about signing in, a code or a password? */
export const isSecret = (...t: string[]): boolean => t.some((s) => ABOUT.test(s.slice(0, 60_000)));

export type Hidden = { text: string; count: number };
/** `secret`: the mail as a whole is about signing in, so every number that could be a code goes too. */
export function hideCodes(s: string, secret = isSecret(s)): Hidden {
  let count = 0; const no = (w: string): string => { count++; return w; }, kept: string[] = [];
  // eslint-disable-next-line no-control-regex
  let t = s.replace(/[\u0001\u0002]/g, '').replace(ADDRESS, (a) => { const tail = /[.,;:!?]+$/.exec(a)?.[0] ?? '', bare = a.slice(0, a.length - tail.length), url = host(bare.includes('://') ? bare : `https://${bare}`); if (url && (url.pathname !== '/' || url.search || url.hash) && (secret || (KEYED.test(url.pathname + url.search + url.hash) && longKey(url)))) return no(`[link hidden, opens ${url.hostname}]`) + tail; kept.push(a); return `\u0001${kept.length - 1}\u0002`; });
  if (secret) t = t.replace(/((?:password|pass ?phrase|passwort|kennwort|passwd|pwd|(?:recovery|seed|secret|backup) (?:phrase|words))\s?[:：][ \t]{0,40}\n{0,2}[ \t]{0,40})([^\s\u0001[][^\n\u0001[]{0,300})/giu, (_, a: string) => a + no('[code hidden]')) // Password: whatever stands behind it
    .replace(/(?<![a-z])(?:(?:zero|oh|one|two|three|four|five|six|seven|eight|nine)[\s,.-]{1,3}){3,11}(?:zero|oh|one|two|three|four|five|six|seven|eight|nine)(?![a-z])/gi, () => no('[code hidden]'))
    .replace(/^[ \t]*(?:[a-z]{4}[ -]){3}[a-z]{4}[ \t]*$/gm, () => no('[code hidden]')).replace(/(?<=^|\n)[ \t]*\p{Nd}{2,4}[ \t]*(?:\n[ \t]*\p{Nd}{2,4}[ \t]*){1,3}(?=\n|$)/gu, () => no('[code hidden]'))
    .replace(/(?<![\p{L}\p{N}\u0001])(?:\p{Nd}(?:[ \t.–-]?\p{Nd}){3,11})(?![\p{L}\p{N}\u0002])/gu, () => no('[code hidden]')) // 123456, 123 456, 12-34-56
    .replace(/(?<=^|\n)[ \t>*|-]*\p{Nd}[ \t>*|]*(?:\n[ \t>*|-]*(?:\p{Nd}[ \t>*|]*)?){1,12}(?=\n|$)/gu, (x) => ((x.match(/\p{Nd}/gu) ?? []).length >= 4 ? no('[code hidden]') : x)) // one digit on each line
    .replace(/(?<![\p{L}\p{N}@./\u0001-])(?=[A-Za-z0-9-]{4,40}(?![\p{L}\p{N}@]))(?=[A-Za-z-]*\d)(?=[\d-]*[A-Za-z])[A-Za-z0-9]+(?:-[A-Za-z0-9]+)*(?![\p{L}\p{N}@])/gu, () => no('[code hidden]')) // G-123456, A1B2C3, ABCD-1234
    .replace(/((?:[Cc]ode|CODE|[Oo]tp|OTP|[Pp]in|PIN|[Pp]ass(?:word|code|wort)|[Kk]ennwort)\b[^\n\p{L}\u0001]{0,12}(?:(?:is|ist|lautet|below|here)\b)?[\s:*-]{1,12})([A-Z]{4,12}|(?!\u0001|\S{0,60}\[(?:code|link) hidden)[^\s\u0001]{0,60}[^\s\p{L}\p{N}.,:;!?()[\]"'<>\u0001-][^\s\u0001]{0,60})(?=[\s.,;!?]|$)/gu, (_, a: string) => a + no('[code hidden]')).replace(/^[ \t*]*[A-Z]{4,10}(?:-[A-Z]{3,10})?[ \t*]*$/gm, () => no('[code hidden]')) // KQXZ on a line of its own
    .replace(/(?<![\p{L}\p{N}])(?:[A-Z0-9][ \t]){3,11}[A-Z0-9](?![\p{L}\p{N}])/gu, () => no('[code hidden]')); // 1 2 3 4 5 6
  // eslint-disable-next-line no-control-regex
  return { text: t.replace(/\u0001(\d+)\u0002/g, (_, i: string) => kept[+i]!), count };
}
/** "Code" as programmers, shops and the post use it. */
const OTHER_CODE = /\b(?:source|zip|postal|post|area|country|dress|discount|promo|coupon|voucher|qr|bar|error|exit|status|python|java|javascript|typescript|html|css|sql)[- ]?codes?\b|\bcode[- ]?(?:reviews?|base|changes?|editor|project|freeze|repo\w*)\b|\b(?:write|fix|run|debug|refactor|review|push|merge|deploy)\b[^.?!\n]{0,40}\bcode\b|\b(?:account|order|customer|phone|invoice) number\b/giu;
/** The owner's own words ask for a code or a sign-in mail. Words of a mail or of the model never count. */
export const wantsCode = (said: string | undefined): boolean => { const s = said?.replace(OTHER_CODE, ' '); return !!s && (ABOUT.test(s) || /\b(?:codes?|pin|passwords?|passwort|kennwort|contraseña|(?:reset|verification|sign-?in|log-?in|confirmation|activation|invitation) (?:link|mail|e-?mail))\b/iu.test(s)); };
/** A subject or a name of one line. A bare number there is a code more often than not. */
export const hideLine = (s: string, about = ''): Hidden => hideCodes(s, isSecret(s, about) || /^\W*(?:[a-z]-)?\d(?:[ -]?\d){3,7}\W*$/i.test(s));
