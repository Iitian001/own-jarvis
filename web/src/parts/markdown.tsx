/** Markdown to React. Text only ever becomes React nodes, never HTML, so a reply cannot inject anything into the page. */
import { marked, type Token, type Tokens } from 'marked';
import { memo, useMemo, useState, type ReactNode } from 'react';
import { Check, Copy } from '@phosphor-icons/react';
import { realPlace } from '../lib/format.ts';

const plain = (s: string): string => s.replace(/&(amp|lt|gt|quot|#39);/g, (_, k: string) => ({ amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'" })[k]!);
const safe = (href: string): string | null => { try { const u = new URL(href); return ['http:', 'https:', 'mailto:'].includes(u.protocol) ? u.href : null; } catch { return null; } };
export const host = (href: string): string => { try { return new URL(href).hostname.replace(/^www\./, ''); } catch { return href; } };

export function Code({ text, lang }: { text: string; lang?: string }) {
  const [done, setDone] = useState(false);
  return <div className="code"><div className="code-top"><span>{lang || 'text'}</span><button className="quiet" onClick={() => { void navigator.clipboard.writeText(text).then(() => { setDone(true); setTimeout(() => setDone(false), 1500); }); }}>{done ? <Check size={14} /> : <Copy size={14} />}{done ? 'Copied' : 'Copy'}</button></div><pre tabIndex={0}>{text}</pre></div>;
}
function A({ href, words = '', children }: { href: string; words?: string; children: ReactNode }) { const u = safe(href), real = u && realPlace(words, u); return u ? <a href={u} target="_blank" rel="noreferrer noopener" title={u}>{children}{real ? <b className="real"> (goes to {real})</b> : null}</a> : <>{children}</>; }

/** The words of a link, also when parts of them are bold. */
const said = (ts: Token[] | undefined): string => (ts ?? []).map((t) => ('tokens' in t && t.tokens ? said(t.tokens) : plain('text' in t ? String(t.text) : ''))).join('');
const inline = (ts: Token[] | undefined): ReactNode => ts?.map((t, i) => {
  switch (t.type) {
    case 'strong': return <strong key={i}>{inline((t as Tokens.Strong).tokens)}</strong>;
    case 'em': return <em key={i}>{inline((t as Tokens.Em).tokens)}</em>;
    case 'del': return <del key={i}>{inline((t as Tokens.Del).tokens)}</del>;
    case 'codespan': return <code key={i}>{plain((t as Tokens.Codespan).text)}</code>;
    case 'br': return <br key={i} />;
    case 'link': return <A key={i} href={(t as Tokens.Link).href} words={said((t as Tokens.Link).tokens)}>{inline((t as Tokens.Link).tokens)}</A>;
    // Pictures from the web are never fetched by themselves: loading one would tell that site something.
    case 'image': return <A key={i} href={(t as Tokens.Image).href} words={plain((t as Tokens.Image).text)}>Picture: {(t as Tokens.Image).text || host((t as Tokens.Image).href)}</A>;
    case 'text': case 'escape': return 'tokens' in t && t.tokens ? <span key={i}>{inline(t.tokens)}</span> : plain((t as Tokens.Text).text);
    default: return (t as { raw: string }).raw;
  }
});
const block = (t: Token, i: number): ReactNode => {
  switch (t.type) {
    case 'space': case 'def': return null;
    case 'paragraph': return <p key={i}>{inline((t as Tokens.Paragraph).tokens)}</p>;
    case 'text': return <span key={i}>{(t as Tokens.Text).tokens ? inline((t as Tokens.Text).tokens) : plain((t as Tokens.Text).text)}</span>;
    case 'heading': { const h = t as Tokens.Heading; return h.depth <= 2 ? <h3 key={i}>{inline(h.tokens)}</h3> : <h4 key={i}>{inline(h.tokens)}</h4>; }
    case 'code': return <Code key={i} text={(t as Tokens.Code).text} lang={(t as Tokens.Code).lang} />;
    case 'blockquote': return <blockquote key={i}>{(t as Tokens.Blockquote).tokens.map(block)}</blockquote>;
    case 'hr': return <hr key={i} />;
    case 'list': { const l = t as Tokens.List, items = l.items.map((x, k) => <li key={k} className={x.task ? 'task' : undefined}>{x.task ? <input type="checkbox" checked={!!x.checked} readOnly tabIndex={-1} aria-label={x.checked ? 'done' : 'not done'} /> : null}{x.tokens.filter((y) => (y.type as string) !== 'checkbox').map(block)}</li>); return l.ordered ? <ol key={i} start={Number(l.start) || 1}>{items}</ol> : <ul key={i}>{items}</ul>; }
    case 'table': { const x = t as Tokens.Table; return <div key={i} className="table-wrap" tabIndex={0}><table><thead><tr>{x.header.map((c, k) => <th key={k} style={{ textAlign: c.align ?? undefined }}>{inline(c.tokens)}</th>)}</tr></thead><tbody>{x.rows.map((r, k) => <tr key={k}>{r.map((c, j) => <td key={j} style={{ textAlign: c.align ?? undefined }}>{inline(c.tokens)}</td>)}</tr>)}</tbody></table></div>; }
    default: return <p key={i}>{(t as { raw: string }).raw}</p>;
  }
};
export const Markdown = memo(function Markdown({ text }: { text: string }) {
  const ts = useMemo(() => { try { return marked.lexer(text, { gfm: true, breaks: true }); } catch { return null; } }, [text]);
  return <div className="md">{ts ? ts.map(block) : <p>{text}</p>}</div>;
});
