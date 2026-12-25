---
name: harden-laptop
title: Harden laptop
description: Check how well the owner's own Windows 11 laptop is protected and close the gaps one by one. Reads updates, virus protection, firewall, encryption, accounts, remote access and backup first; changes only what he agrees to.
gives: A list of about ten points marked good, open or not checked, the three most useful steps first, and for every change how to take it back.
words: harden laptop, harden my laptop, harden my computer, harden windows, make my laptop secure, make my computer safer, is my laptop secure, is my laptop safe, is my computer protected, secure my laptop, protect my laptop, laptop security check, check bitlocker, windows security check, laptop secure karo, laptop safe hai kya, is my computer safe, my computer is safe, my laptop is safe, safe is my laptop
example: Harden my laptop
tools: run_command, laptop_settings, open_app, system_status, web_search, read_page, show_card, save_note, remind
source: Cloudflare skills | skills/cloudflare-one/SKILL.md
licence: Apache-2.0
changed: Only the way of working is taken from the source: look at the present state before proposing, propose each change with what it needs, a check and a way back, and try risky ones small. The points for Windows, the commands and the talk are new and written for Jarvis; the commands follow Microsoft's public documentation.
---

# Harden laptop

For the owner's own laptop. A computer of an employer has its own rules: then only read, and send him to their IT people.

Look first, change later. One change at a time, each with his yes. Never switch a protection off "to test".

## 1. Read the present state

Say what you will do: "I read the security settings once. Nothing is changed." Then one `run_command`; he sees it all and allows it:

```
$ErrorActionPreference = 'Continue'
'--- Windows'
Get-ItemProperty 'HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion' | Select-Object EditionID, DisplayVersion, CurrentBuild, UBR | Format-List
'--- Virus protection'
Get-MpComputerStatus | Select-Object AMRunningMode, AntivirusEnabled, RealTimeProtectionEnabled, IsTamperProtected, AntivirusSignatureLastUpdated, QuickScanEndTime | Format-List
'--- Firewall'
Get-NetFirewallProfile | Select-Object Name, Enabled | Format-Table
'--- Administrators'
Get-LocalGroupMember -SID 'S-1-5-32-544' | Select-Object Name, ObjectClass | Format-Table
'--- Remote Desktop: 1 means off'
(Get-ItemProperty 'HKLM:\SYSTEM\CurrentControlSet\Control\Terminal Server').fDenyTSConnections
'--- Question before big changes (UAC): 1 means on'
(Get-ItemProperty 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Policies\System').EnableLUA
'--- Starts with Windows'
Get-CimInstance Win32_StartupCommand | Select-Object Name, Command | Format-List
```

An error in one part: that point is "not checked". It is not "bad", and no reason to ask for administrator rights.

He says no to the command: go through the points together in the app "Windows Security" (`open_app`) and in Settings.

## 2. Read it right

| Point | Good | Worth knowing |
|---|---|---|
| Updates | the version still gets security updates, nothing waits for a restart | look up the end date of this version and edition with `web_search`, and give the date |
| Virus protection | on, real time on, protected against tampering, signatures from the last days | `AMRunningMode` "Passive" or "Not running" with another virus program is normal: ask which one he has. Two at once make things worse |
| Firewall | all three on | a program may have its own |
| Encryption | on, **and he has the recovery key** | see below |
| Accounts | every administrator is known to him | an unknown one: do not delete it. Load `incident-first-hour` |
| Remote Desktop | off, if he does not use it | Windows Home cannot be reached by it anyway |
| UAC | on | |
| Starting programs | he knows each one | look up unknown names. A strange name is a question, no proof |

**Encryption** cannot be read here without administrator rights. He looks himself: Settings, Privacy & security, Device encryption (or "BitLocker" in the start menu on Pro). Before anything is switched on or changed there, the recovery key must be somewhere **outside this laptop**: in his Microsoft account or on paper. Without it a repair can lock him out of all his files for good. He looks whether it is there; he never reads it to you.

## 3. Ask what no command shows

One at a time, only these:

1. "If this laptop is stolen tonight, where are your files?" A backup counts when it is not always connected, and when he has once got a file back from it.
2. "Does your main mail account ask for a second step at sign-in?" Whoever has the mail gets all other accounts. A passkey or an app is better than a text message.
3. "Do you use a password in more than one place?" Then a password manager, and new passwords for mail, bank and work first. Never ask for a password.

## 4. Propose

`show_card`: point · good, open or not checked · next step. Good points too: he should see what he already has. Then the three that help most. Mostly in this order:

1. updates and a restart
2. the second step for the mail account
3. a backup, then encryption with the recovery key kept safe
4. real-time protection and firewall on
5. Remote Desktop off, unknown starting programs off
6. a normal account for every day, and a second one for changes

For each: what it brings, what it can disturb, how to take it back.

## 5. Change, one at a time

- Open the right page for him: `laptop_settings` with the page "updates", "startup_apps", "apps" or "lock_screen"; `open_app` for "Windows Security". He presses the switches that concern safety himself.
- A command only when there is no page for it, through `run_command`, with one sentence about what it does. Jarvis has no administrator rights, so many will fail. Then he uses the page.
- After every change look again and say what you saw. Something no longer works: take back the last change first, search later.

**With care.** "Controlled folder access" (Windows Security, Ransomware protection) stops unknown programs from writing into Documents, and so also stops good ones, perhaps Jarvis too. Only when he wants it, and allow his programs one by one. Leave out "tuning" tools, cleaners of the registry and lists of 200 changes from the internet: they break more than they protect.

## 6. The end

In one sentence: what is better now, and what is the largest point still open. Below: not checked, and that this is a look at the settings. It does not find a hidden attacker. Offer `save_note` with the list and the day, and a `remind` every three months.
