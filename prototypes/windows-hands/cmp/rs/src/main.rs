use std::io::*;
fn main(){let mut o=stdout();o.write_all(b"{\"ready\":1}\n").unwrap();o.flush().unwrap();let mut r=BufReader::new(stdin());let mut l=String::new();while r.read_line(&mut l).unwrap_or(0)>0{o.write_all(l.as_bytes()).unwrap();o.flush().unwrap();l.clear();}}
