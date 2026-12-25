//! The rules for typing that is checked: what is still missing in a field, and how to mend it. No Windows in here, so it can be tried on any computer:
//! rustc --edition 2021 --test src/typed.rs
/// One kind of line break, and the straight form of signs that programs make round by themselves. Letter for letter, so places stay the same.
pub fn even(s: &str) -> String { s.replace("\r\n", "\n").chars().map(|c| match c { '\r' | '\u{b}' | '\u{2028}' | '\u{2029}' => '\n', '\u{a0}' | '\u{202f}' => ' ', '“' | '”' => '"', '‘' | '’' => '\'', '–' | '—' => '-', c => c }).collect() }
fn like(a: char, b: char) -> bool { a == b || a.to_lowercase().eq(b.to_lowercase()) }
/// How many letters are the same from the start.
pub fn shared(a: &[char], b: &[char]) -> usize { a.iter().zip(b).take_while(|(x, y)| like(**x, **y)).count() }

#[derive(Debug, PartialEq)]
pub enum Next { Done, /** nothing wrong stands there, only this is missing */ Add(String), /** so many letters before the cursor are wrong; this belongs there */ Redo(usize, String), /** not our doing: leave it alone */ Strange }
/// `base`: what stood before the cursor when we began. `want`: that and everything we typed. `now`: what stands there. Only our own letters are ever taken back.
pub fn next(base: &str, want: &str, now: &str) -> Next {
    let (b, w, n): (Vec<char>, Vec<char>, Vec<char>) = (even(base).chars().collect(), even(want).chars().collect(), even(now).chars().collect());
    let k = shared(&w, &n); if k == w.len() && k == n.len() { return Next::Done } if k < b.len() { return Next::Strange }
    let rest: String = w[k..].iter().collect(); if k == n.len() { return Next::Add(rest) }
    if n[k..].iter().any(|c| !w[b.len()..].iter().any(|x| like(*x, *c))) { return Next::Strange } Next::Redo(n.len() - k, rest)
}
/// Cuts a text into pieces that can be checked one by one. `slow`: a sign that goes alone. Line breaks and tabs go alone too: a program that puts them in before the letters it has not read yet would break the line in the wrong place.
pub fn pieces(s: &str, most: usize, slow: impl Fn(char) -> bool) -> Vec<String> {
    let mut v: Vec<String> = vec![]; let mut p = String::new(); let mut n = 0;
    for c in s.replace("\r\n", "\n").replace('\r', "\n").chars() {
        if matches!(c, '\n' | '\t') || slow(c) { if n > 0 { v.push(std::mem::take(&mut p)); n = 0 } v.push(c.to_string()); continue }
        p.push(c); n += 1; if n >= most { v.push(std::mem::take(&mut p)); n = 0 }
    } if n > 0 { v.push(p) } v
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test] fn lost_ends_are_added() { // as measured on real Windows 11
        assert_eq!(next("", "Milk and bread", "Milk and "), Next::Add("bread".into())); assert_eq!(next("x ", "x ox jumps", "x ox j"), Next::Add("umps".into())); assert_eq!(next("a\r\n", "a\nb", "a\rb"), Next::Done);
    }
    #[test] fn holes_and_wrong_places_are_done_again() {
        assert_eq!(next("", "Rice and dal", "Rice dal"), Next::Redo(3, "and dal".into())); assert_eq!(next("", "at 5 pm\nPay", "at 5 \npmPay"), Next::Redo(6, "pm\nPay".into())); assert_eq!(next("", "abc", "abcbc"), Next::Redo(2, "".into()));
    }
    #[test] fn what_is_not_ours_stays() { assert_eq!(next("Dear", "Dear Ma", "Der Ma"), Next::Strange); assert_eq!(next("", "ok :)", "ok 😀"), Next::Strange); assert_eq!(next("", "say \"hi\"", "Say “hi”"), Next::Done); }
    #[test] fn pieces_keep_everything() {
        let t = "The quick: नमस्ते\r\nPay\t5"; let v = pieces(t, 8, |c| !c.is_ascii() || c == ':'); assert_eq!(v.concat(), "The quick: नमस्ते\nPay\t5"); assert!(v.iter().all(|p| p.chars().count() <= 8 && (p.chars().count() == 1 || !p.contains(['\n', '\t', ':'])))); assert_eq!(pieces("", 8, |_| false).len(), 0);
    }
}
