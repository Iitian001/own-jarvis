/** "Turn on auto mode", "auto mode chalu karo". Words never change how much Jarvis asks: they open the setting, and the owner clicks. */
export function autoWish(text: string): 'on' | 'off' | undefined {
  const t = text.toLowerCase().replace(/[.!?]+$/, '').replace(/^(?:hey |ok(?:ay)? )?jarvis[, ]+/, '').replace(/[, ]+(?:please|jarvis)$/, '').replace(/^(?:please|can you|could you) /, '').replace(/\bauto-?(?= ?mode\b)|\bautomatic(?= mode\b)/, 'auto').replace(/\bauto ?mode\b/, 'auto mode').trim();
  if (/^(?:turn|switch) off (?:the |your )?auto mode$|^(?:turn|switch) (?:the |your )?auto mode off$|^(?:stop|end|leave|exit|disable) (?:the |your )?auto mode$|^auto mode (?:off|band)(?: (?:karo|kar do|kardo))?$/.test(t)) return 'off';
  if (/^(?:turn|switch) on (?:the |your )?auto mode$|^(?:turn|switch) (?:the |your )?auto mode on$|^(?:start|use|enable|activate|open|show me|go (?:in)?to|switch to|change to) (?:the |your )?auto mode$|^(?:where|what) is (?:the |your )?auto mode$|^auto mode(?: (?:on|chalu|shuru)(?: (?:karo|kar do|kardo))?)?$/.test(t)) return 'on';
  return undefined;
}
