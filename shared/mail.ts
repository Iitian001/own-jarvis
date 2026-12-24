/** Mail accounts: what the page, the server and the tests share. No password is ever part of these shapes. */
export type MailServer = { host: string; port: number; /** tls: encrypted from the start. starttls: encrypted before anything is said, or nothing is sent. */ tls: 'tls' | 'starttls' };
export type MailProviderId = 'gmail' | 'outlook' | 'yahoo' | 'zoho' | 'icloud' | 'other';
export type MailProvider = {
  id: MailProviderId; name: string; domains: string[]; imap: MailServer; smtp: MailServer;
  /** false: the provider refuses app passwords, so an account cannot be added. */
  works: boolean;
  /** What the owner should know, in plain words. */
  note: string;
  /** The provider's own page for making an app password, and its help page. */
  make?: string; help: string;
};
export type MailAccountInfo = { id: string; address: string; name: string; provider: MailProviderId; imap: MailServer; smtp: MailServer; state: 'ok' | 'bad' | 'new'; note?: string; checked?: number };
export type NewMailAccount = { address: string; password: string; name?: string; provider: MailProviderId; imap?: MailServer; smtp?: MailServer };
/** One line for the briefing. Codes and sign-in links are already taken out. */
export type MailBrief = { count: number; lines: string[]; problems: string[] };
export interface MailService { accounts(): MailAccountInfo[]; brief(signal: AbortSignal): Promise<MailBrief | undefined>; }

const tls = (host: string, port: number): MailServer => ({ host, port, tls: 'tls' }), start = (host: string): MailServer => ({ host, port: 587, tls: 'starttls' });
/** Checked on the providers' own pages in December 2026. */
export const MAIL_PROVIDERS: MailProvider[] = [
  { id: 'gmail', name: 'Gmail', domains: ['gmail.com', 'googlemail.com'], imap: tls('imap.gmail.com', 993), smtp: tls('smtp.gmail.com', 465), works: true, make: 'https://myaccount.google.com/apppasswords', help: 'https://support.google.com/accounts/answer/185833', note: 'Works with an app password. Google offers app passwords only when 2-Step Verification is on. They are missing for many work and school accounts, with Advanced Protection, and when security keys are the only second step.' },
  { id: 'outlook', name: 'Outlook, Hotmail, Microsoft 365', domains: ['outlook.com', 'hotmail.com', 'live.com', 'msn.com', 'hotmail.co.uk', 'outlook.in', 'hotmail.fr', 'hotmail.de', 'outlook.de', 'live.co.uk'], imap: tls('outlook.office365.com', 993), smtp: start('smtp-mail.outlook.com'), works: false, help: 'https://support.microsoft.com/office/c5d65390-9676-4763-b41f-d7986499a90d', note: 'Does not work here. Microsoft has switched off passwords and app passwords for mail programs. Without an account, Jarvis can still write mail through the website in your browser.' },
  { id: 'yahoo', name: 'Yahoo', domains: ['yahoo.com', 'ymail.com', 'rocketmail.com', 'yahoo.co.in', 'yahoo.in', 'yahoo.co.uk', 'yahoo.fr', 'yahoo.de', 'yahoo.es', 'yahoo.it', 'yahoo.ca'], imap: tls('imap.mail.yahoo.com', 993), smtp: tls('smtp.mail.yahoo.com', 465), works: true, make: 'https://login.yahoo.com/account/security', help: 'https://help.yahoo.com/kb/SLN15241.html', note: 'Works with an app password. You make it on your Yahoo security page.' },
  { id: 'zoho', name: 'Zoho', domains: ['zoho.com', 'zohomail.com', 'zohomail.in', 'zohomail.eu'], imap: tls('imap.zoho.com', 993), smtp: tls('smtp.zoho.com', 465), works: true, make: 'https://accounts.zoho.com/home#security/app_password', help: 'https://www.zoho.com/mail/help/imap-access.html', note: 'Works when IMAP is switched on in Zoho Mail under Settings, Mail Accounts. New free accounts do not have IMAP. The server names depend on your region and plan: compare them with the ones Zoho shows on that page.' },
  { id: 'icloud', name: 'iCloud', domains: ['icloud.com', 'me.com', 'mac.com'], imap: tls('imap.mail.me.com', 993), smtp: start('smtp.mail.me.com'), works: true, make: 'https://account.apple.com', help: 'https://support.apple.com/102525', note: 'Works with an app-specific password. Apple offers it under Sign-In and Security when two-factor authentication is on.' },
  { id: 'other', name: 'Another provider', domains: [], imap: tls('', 993), smtp: tls('', 465), works: true, help: '', note: 'Works when your provider allows IMAP and SMTP with a password. Its help page lists the server names. If it offers app passwords, use one of those.' },
];
/** One plain address: nothing in it can add a second recipient or a line to the mail. Other alphabets are refused because they can look like known letters. */
export const MAIL_ADDRESS = /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]{1,64}@(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{0,22}[a-z0-9]$/i;
export const mailProviderFor = (address: string): MailProvider => { const d = address.trim().toLowerCase().split('@')[1] ?? ''; return MAIL_PROVIDERS.find((p) => p.domains.includes(d)) ?? MAIL_PROVIDERS.at(-1)!; };
/** Servers of Microsoft refuse every password, whatever the address looks like. */
export const microsoftMail = (host: string): boolean => /(^|\.)(outlook|office365|hotmail|live)\.com$/i.test(host.trim());
