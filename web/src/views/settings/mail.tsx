import { useState } from 'react';
import { MAIL_PROVIDERS, mailProviderFor, type MailAccountInfo, type MailProviderId, type MailServer } from '../../../../shared/mail.ts';
import { fail, go, part, saveSettings, toast, useStore } from '../../lib/store.ts';
import { Fold, Loading, Pick, Sure, Switch, Text, Trouble, useLoad } from '../../parts/ui.tsx';

const Out = ({ to, children }: { to: string; children: string }) => <a href={to} target="_blank" rel="noreferrer noopener">{children}</a>;
function Server({ label, value, set }: { label: string; value: MailServer; set(v: MailServer): void }) {
  return <div className="edit-line" style={{ flexWrap: 'wrap' }}><label style={{ flex: '4 1 220px' }}>{label}<input className="field mono" value={value.host} spellCheck={false} autoCapitalize="none" onChange={(e) => set({ ...value, host: e.target.value })} placeholder="mail.example.com" /></label><label style={{ flex: '1 1 80px' }}>Port<input className="field mono" type="number" min={1} max={65535} value={value.port || ''} onChange={(e) => set({ ...value, port: Number(e.target.value) })} /></label><label style={{ flex: '2 1 150px' }}>Encryption<select className="field" value={value.tls} onChange={(e) => set({ ...value, tls: e.target.value as MailServer['tls'] })}><option value="tls">TLS from the start</option><option value="starttls">STARTTLS</option></select></label></div>;
}
function Account({ a, again }: { a: MailAccountInfo; again(): void }) {
  const [busy, set] = useState(false), test = () => { set(true); void part('POST /api/mail/accounts/:id/test', { params: { id: a.id } }).then((r) => { toast(`${a.address}: ${r.message}`, r.ok ? 'info' : 'warn'); again(); }, fail).finally(() => set(false)); };
  return <li><div><b>{a.address}</b><p>{a.state === 'bad' ? a.note : `${a.imap.host}, ${a.smtp.host}`}</p></div><span className={'tag ' + (a.state === 'ok' ? 'ok' : 'bad')}>{a.state === 'ok' ? 'Connected' : 'Does not work'}</span><button disabled={busy} onClick={test}>{busy ? 'Testing' : 'Test'}</button><Sure sure="Remove it" run={() => { void part('DELETE /api/mail/accounts/:id', { params: { id: a.id } }).then(again, fail); }}>Remove</Sure></li>;
}
/** Mail accounts. The password goes to the server once and never comes back. */
export function Mail() {
  const { data, error, again } = useLoad(() => part('GET /api/mail/accounts'), []), s = useStore((x) => x.settings!.mail), hints = useStore((x) => x.settings!.background.proactive);
  const [address, setAddress] = useState(''), [name, setName] = useState(''), [password, setPassword] = useState(''), [chosen, choose] = useState<MailProviderId | ''>(''), [own, setOwn] = useState<{ id: MailProviderId; imap: MailServer; smtp: MailServer }>(), [busy, setBusy] = useState(false), [bad, setBad] = useState('');
  if (error && !data) return <Trouble what="Mail is not available." why={error} retry={again} />; if (!data) return <Loading what="mail accounts" />;
  const known = mailProviderFor(address), full = /@.+\../.test(address), p = MAIL_PROVIDERS.find((x) => x.id === (known.id !== 'other' ? known.id : chosen || 'other'))!, use = own?.id === p.id ? own : { id: p.id, imap: p.imap, smtp: p.smtp }, servers = full && (p.id === 'other' || p.id === 'zoho');
  const add = () => { setBusy(true); setBad(''); void part('POST /api/mail/accounts', { body: { address: address.trim(), password, name: name.trim(), provider: p.id, imap: use.imap, smtp: use.smtp } }).then((a) => { setAddress(''); setPassword(''); setOwn(undefined); choose(''); toast(`${a.address} is connected.`); again(); }, (e: Error) => setBad(e.message)).finally(() => setBusy(false)); };
  const lines = <><Server label="Incoming server (IMAP)" value={use.imap} set={(imap) => setOwn({ ...use, imap })} /><Server label="Outgoing server (SMTP)" value={use.smtp} set={(smtp) => setOwn({ ...use, smtp })} /></>;
  return <><p className="lead">Jarvis can read, search and write your mail. Sending always shows you the whole mail first and waits for your OK.</p>
    {data.length ? <ul className="list">{data.map((a) => <Account key={a.id} a={a} again={again} />)}</ul> : <p className="muted">No account yet. Until then Jarvis writes mail through the Gmail website in your browser.</p>}
    <h3>Add an account</h3><form className="form" onSubmit={(e) => { e.preventDefault(); add(); }}>
      <label>Mail address<input className="field" type="email" autoComplete="off" autoCapitalize="none" spellCheck={false} value={address} maxLength={260} onChange={(e) => { setAddress(e.target.value); setBad(''); }} placeholder="you@example.com" /></label>
      {full && known.id === 'other' ? <Pick label="Who runs this mailbox?" hint="An address with your own domain can be with one of these." value={(chosen || 'other') as MailProviderId} set={(v: MailProviderId) => choose(v)} options={MAIL_PROVIDERS.map((x) => [x.id, x.name] as const)} /> : null}
      {full ? <p className={p.works ? 'muted' : 'bad'}>{p.id === 'other' ? '' : `${p.name}: `}{p.note}{p.make ? <> <Out to={p.make}>Make an app password</Out>.</> : null}{p.help ? <> <Out to={p.help}>{p.works ? 'How it works' : 'What Microsoft says'}</Out>.</> : null}</p> : null}
      {p.works ? <><label>App password<input className="field mono" type="password" autoComplete="off" value={password} maxLength={400} onChange={(e) => { setPassword(e.target.value); setBad(''); }} /></label><label>Your name in the mails you send<input className="field" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} placeholder="Optional" /></label>
        {servers ? lines : full ? <Fold title="Servers" note={`${use.imap.host}, ${use.smtp.host}`}>{lines}</Fold> : null}
        {bad ? <p className="bad" role="alert">{bad}</p> : null}<div className="row"><button className="primary" disabled={busy || !full || !password}>{busy ? 'Signing in' : 'Add'}</button><span className="muted">The password is kept encrypted on this laptop. It is never shown again.</span></div></> : null}
    </form>
    <h3>What works</h3><ul className="facts">{MAIL_PROVIDERS.filter((x) => x.id !== 'other').map((x) => <li key={x.id}><span>{x.name}</span><b className={x.works ? 'ok' : 'bad'}>{x.works ? 'With an app password' : 'Not possible'}</b></li>)}</ul>
    <h3>Without being asked</h3><Switch label="New important mail in the briefing" hint="How many, and one line for each. Codes and sign-in links are left out." on={s.briefing} set={(briefing) => { void saveSettings({ mail: { briefing } }); }} />
    <Switch label="Tell me about new mail" hint={<>A quiet notice that says who wrote. Nothing in your quiet hours.{s.check && !hints ? <> It waits until "Let Jarvis start a conversation" is on too. <button type="button" className="link" onClick={() => go('settings', 'background')}>Open Background</button></> : null}</>} on={s.check} set={(check) => { void saveSettings({ mail: { check } }); }} />
    {s.check ? <Text type="number" min={5} max={1440} unit="minutes" label="Look every" value={s.everyMinutes} set={(v) => { void saveSettings({ mail: { everyMinutes: Number(v) } }); }} /> : null}</>;
}
