---
name: web-app-check
title: Web app check
description: Go through a website or web app of the owner with the ten risk groups of the OWASP Top 10, mostly in its code. Looks at the live site only when it is his or he has written permission, and then only reads.
gives: A table with all ten groups, each marked found, looks right or not checked, with proof, the worst repairs first and small tests he can do himself.
words: web app check, owasp, owasp top 10, check my web app, web app security, website security, security of my website, is my website secure, is my site secure, can my website be hacked, pentest my website, penetration test, test my login page for security, security headers, website safe hai kya, website secure hai kya, website hack ho sakti hai kya, owasp top ten, can my website get hacked, can my site be hacked, safe from hackers
example: Check my web app in Documents/my-shop against the OWASP list
tools: list_folder, find_files, read_file, read_page, run_command, look_at_project, change_project, show_card, save_note, use_skill
source: Trail of Bits skills | plugins/sharp-edges/skills/sharp-edges/references/auth-patterns.md, plugins/sharp-edges/skills/sharp-edges/references/config-patterns.md, plugins/sharp-edges/skills/sharp-edges/references/lang-javascript.md, plugins/fp-check/skills/fp-check/references/bug-class-verification.md
licence: CC-BY-SA-4.0
changed: Traps of sign-in, sessions, settings and JavaScript, and the proof each kind of hole needs, were sorted into the ten groups of the OWASP Top 10 in new words. The names of the groups come from the public OWASP list. The question for permission, the reading of the live site and the table are new.
---

# Web app check

The OWASP Top 10 is a public list of the most common groups of risk in web apps. It keeps you from forgetting a whole group. It is not a certificate.

## 1. Whose is it, and what may you do

- **Code in a folder of the owner:** start with step 2.
- **A live address:** ask first, unless he just said it: "Is this your site, or do you have written permission from its owner? Which addresses are in, and which are not?" Hosting companies have rules of their own for tests.
- **No clear yes:** do not touch the site. No request to it, also no "just a quick look". Offer the check of his own code, or help him write the request for permission.
- **Also with a yes you only read:** a few ordinary page views. No guessing of passwords, no strange input, no scanning, no load, no other people's accounts or data. A real attack test belongs to a professional with a contract; say so.

## 2. The code

`list_folder` and `read_file`: framework, routes, sign-in, database, settings for going online. Then the ten groups. This is the list of 2025; when he needs the newest, look at `https://owasp.org/www-project-top-ten/` with `read_page`.

| Group | Look for | Looks right when |
|---|---|---|
| **1 Broken access control** | records loaded by a number from the address; admin pages only hidden in the menu; changing requests without protection against foreign sites | every route checks on the **server** who asks and whose record it is |
| **2 Misconfiguration** | debug pages, default accounts, `Allow-Origin: *` with cookies, open storage, listings of folders | the safe state is there when nothing is set |
| **3 Supply chain** | no lock file, old packages, scripts of others in the page | exact versions, checked lately |
| **4 Cryptography** | passwords with MD5, SHA-1 or plain SHA-256; `Math.random` for tokens; a key in the code; pages without https | passwords with Argon2, scrypt or bcrypt; random numbers made for security |
| **5 Injection** | text glued into queries or commands; `innerHTML`, `dangerouslySetInnerHTML`, `v-html`, `eval`; a file path from the visitor | values apart from the query; the framework escapes |
| **6 Insecure design** | price or rights sent by the browser; no limit for tries, coupons or paid messages | the server works it out itself; limits on everything that costs |
| **7 Authentication** | "unknown user" and "wrong password" as two answers; reset links without an end; the same session after signing in; codes with endless tries | one answer for both; links and codes work once and for a short time; a new session at sign-in |
| **8 Integrity** | messages of the payment service without a check of the signature; objects of strangers unpacked; updates without a check | the signature is checked over the raw text before anything happens |
| **9 Logging and alerting** | failed sign-ins and changes of rights leave no trace; passwords or tokens in the log | somebody is told, and the log holds no secrets |
| **10 Errors handled badly** | a `catch` that goes on; an error in the check ends in yes; inside details shown to visitors | an error ends in no, and visitors see a plain sentence |

Traps in JavaScript that are easy to miss: a missing `await` before a check (it then always passes), `==` with a value from outside, and copying unknown fields into an object (`__proto__`, or `isAdmin` that the form never had).

`find_files` with `containing` finds the words; reading the code around them decides. A finding needs the way from a visitor to that line, and no guard on the way. Look closer with `use_skill`: `secure-code-review` for groups 1 and 5, `dependency-check` for 3, `insecure-defaults` for 2.

Do not fill gaps with guesses. No sign of logging in the code can mean that the hosting does it: "not checked", and ask.

## 3. The live site, only with the yes from step 1

One request, with `run_command`; the owner sees it:

```
curl.exe -sSI https://his-own-site.example
```

Read the answer: does http lead to https · `Strict-Transport-Security` · `Content-Security-Policy` · `X-Content-Type-Options: nosniff` · protection against being shown inside a foreign page (`frame-ancestors` or `X-Frame-Options`) · cookies of the sign-in with `Secure`, `HttpOnly` and `SameSite`. A missing header is a small weakness, never "critical". A cookie shows up only where it is set.

`read_page` on the start page shows what a visitor reads. Do not go looking for hidden addresses.

## 4. Tests he can do himself

On his own site, with **two test accounts of his own**. Give the three that fit best:

- Signed in as A, open the address of an order of B. It must say no.
- Copy an address of the admin page, sign out, open it. It must ask for the sign-in.
- Use a link for a new password twice. The second time must fail.
- Sign out, press Back, reload. Nothing private may come.

## 5. Tell the owner

One sentence first: "One thing must be repaired before you go online: customers can open each other's orders." Then `show_card` with the table: group · found, looks right or not checked · proof (file:line, or the line of the answer) · repair. All ten rows, also the empty ones. "Looks right" needs a place that you really read; otherwise it is "not checked".

Below: what was read, on which day, and that this is no attack test and no promise of safety. Never repeat a key you saw.

Offer the worst repairs once through `change_project` (`look_at_project` first for a new folder), and check them again afterwards. For customers or a partner: `security-report`. `save_note` keeps the table for next time.
