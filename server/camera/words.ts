/** Which words of the owner are about the camera. Only the owner's own typed or spoken words ever come here. */
import { command } from '../fastlane/text.ts';

const CAM = '(?:the |my |your |mera |apna )?(?:web ?cam(?:era)?|camera|laptop camera|eyes?)';
const ON = new RegExp(`^(?:(?:turn|switch|put) on ${CAM}|(?:turn|switch) ${CAM} on|(?:open|start|enable|activate) ${CAM}|${CAM} (?:on|chalu|chaalu|start)(?: (?:karo|kar do|kardo|kar|please))?|${CAM} (?:kholo|khol do|on)|(?:कैमरा) (?:चालू|ऑन|खोलो|शुरू)(?: (?:करो|कर दो))?)$`, 'u');
const OFF = new RegExp(`^(?:(?:turn|switch) off ${CAM}|(?:turn|switch) ${CAM} off|(?:close|stop|disable|shut) ${CAM}|${CAM} (?:off|band|bandh|stop)(?: (?:karo|kar do|kardo|kar|please))?|stop (?:looking|watching)(?: at me)?|(?:कैमरा) (?:बंद|ऑफ)(?: (?:करो|कर दो))?)$`, 'u');
/** How the speech engine writes "camera on" (heard in a real test). */
const HEARD = /^(?:cameron|camera (?:one|own|and|in)|camer on)$/;
/** "Camera on", "turn off the camera", "camera band karo". Whole sentences only: "open the camera app" is about a program. */
export function cameraOrder(text: string): 'on' | 'off' | undefined { const t = command(text).replace(/ (?:now|please|jarvis)$/u, ''); return ON.test(t) || HEARD.test(t) ? 'on' : OFF.test(t) ? 'off' : undefined; }

/** The screen, a page, a file or a 3D scene can be looked at too: then it is not about the camera. */
const ELSE = /\b(?:screen|screenshot|desktop|window|tab|web ?page|page|website|site|browser|file|folder|pdf|email|mail|blender|scene|render|viewport|video|youtube|slide|sheet|document|wallpaper)\b|स्क्रीन/u;
/** What is asked must need eyes in the room. */
const EYES = [
  /\b(?:web ?cam(?:era)?|camera|कैमर[ाे])\b/u,
  /\b(?:what|whatever|which|anything|everything|thing|this|that|picture|photo|drawing|sketch|painting|object|paper|page|note|book|sign|logo|shape|design)\b.{0,40}\b(?:i am|i'm|im|i|i will|i'll)\s+(?:show(?:ing|ed)?|hold(?:ing)?|point(?:ing)?|keep(?:ing)?|draw(?:ing|n)? (?:here|on the))\b/u,
  /\b(?:on|from|at|in|to|near) (?:my|this|that|our) (?:wall|door|table|desk|shelf|room)\b|\b(?:on|from|at) (?:the|my|this|that|our) (?:white ?board|black ?board|board|paper|notebook)\b/u, /\b(?:look|see|show(?:ing|n|s)?|hang(?:s|ing)?|poster|photo|sticker|calendar)\b.{0,30}\b(?:on|at|from|in) the wall\b/u,
  /\bin my hands?\b|\bin front of (?:you|me|your eyes)\b|\bbehind me\b|\bin (?:my|this|the) room\b/u,
  /\b(?:can|could|do) you see (?:me|this|it|that|us|what|my (?:face|hand|room|shirt|drawing))\b|\bwhat (?:can|do) you see\b|\blook at (?:me|my (?:face|hand|room|shirt|drawing|outfit))\b|\bhow do i look\b|\bwhat am i (?:wearing|holding|showing|doing with my)\b/u,
  /\b(?:deewar|diwar|deewaar)\b|\b(?:mere|mera|meri) (?:haath|hath|samne|saamne|piche|peeche)\b|\b(?:jo|ye|yeh|woh|wo|kya).{0,24}\b(?:dikha (?:raha|rahi|rha|rhi)|dikhaya|dikhau|dikhaunga|pakda|pakdi)\b|\b(?:tumhe|tujhe|aapko) kya dikh/u, /दीवार|मेरे (?:हाथ|सामने|पीछे)|दिखा (?:रहा|रही)/u,
];
/** With the camera already on, "what is this", "read this", "draw this" mean what stands in front of it. */
const THIS = /^(?:.{0,30}\b)?(?:what|who|which|how|read|draw|paint|sketch|copy|make|build|translate|solve|explain|describe|identify|look|see|see if|count|check)\b.{0,40}\b(?:this|it|that|these|him|her|here|now|the (?:wall|table|poster|picture|drawing|board))\b|\b(?:ye|yeh|isko|ise)\b.{0,30}\b(?:kya|padho|banao|dekho|batao)\b|यह क्या|इसे|ये क्या/u;
/** Only a talk about cameras, or an order to leave it alone. */
const NOT = /\b(?:don't|dont|do not|never|without|stop|no|not|buy|price|best|cheap(?:est)?|which|review|app|settings?|driver|phone|cctv|security)\b.{0,24}\b(?:camera|webcam)\b|\b(?:camera|webcam)\b.{0,16}\b(?:app|settings?|price|driver|lens|phone|review|quality|bag|shop)\b/u;
export function needsEyes(text: string, on = false): boolean { const t = text.toLowerCase().replace(/[’‘]/g, "'").replace(/\s+/g, ' ').trim(); if (NOT.test(t)) return false; const cam = EYES[0]!.test(t); return cam ? true : ELSE.test(t) && !/\b(?:on|from|at|in) (?:my|this|that|our) wall\b|\b(?:on|from|at) (?:the|my|this|that|our) (?:white ?board|black ?board|board|paper)\b|\bshow(?:ing)?\b.{0,20}\bwall\b|\bin my hands?\b|\bi(?: a|')m holding\b/u.test(t) ? false : EYES.some((r) => r.test(t)) || (on && THIS.test(t)); }

const HANDS = '(?:my |the )?(?:hand|gesture|jest(?:u|e)r)s?(?: |-)?(?:control|gestures?|signs?|tracking)?', HANDS_HI = '(?:haath|hath|ishaar?[aeo]n?)';
const H_ON = new RegExp(`^(?:(?:turn|switch) on ${HANDS}|(?:turn|switch) ${HANDS} on|(?:start|enable|activate|use) ${HANDS}|${HANDS} (?:on|start|chalu)(?: (?:karo|kar do|kardo))?|(?:watch|follow|read) my hands?|(?:let me )?control (?:you |it |this |the (?:laptop|computer|screen) )?(?:with|by) my hands?|${HANDS_HI} (?:se|ke (?:ishaare|ishare) se) control (?:karo|kar do|karna hai|on|chalu karo))$`, 'u');
const H_OFF = new RegExp(`^(?:(?:turn|switch) off ${HANDS}|(?:turn|switch) ${HANDS} off|(?:stop|end|disable) ${HANDS}|${HANDS} (?:off|stop|band)(?: (?:karo|kar do|kardo))?|(?:stop (?:watching|following|reading)|don't watch) my hands?)$`, 'u');
/** "Hand control on", "watch my hands", "gesture control band karo". A bare "hand on" is no order. */
export function handOrder(text: string): 'on' | 'off' | undefined { const t = command(text).replace(/ (?:now|please|jarvis)$/u, ''); if (/^(?:\w+ )*(?:my |the )?hands? (?:on|off|start|stop)$/.test(t) && !/^(?:turn|switch)/.test(t)) return undefined; return H_ON.test(t) ? 'on' : H_OFF.test(t) ? 'off' : undefined; }
