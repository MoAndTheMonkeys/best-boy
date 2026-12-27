
use std::io::Read;
use std::process::{Command, Stdio};
use std::time::{Duration, Instant};

use super::Res;

#[derive(Debug)]
pub struct Output {
    pub ok: bool,
    pub code: Option<i32>,
    pub stdout: String,
    pub stderr: String,
}

pub fn launch_path() -> String {
    format!("{}/.local/bin:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin", super::paths::home().display())
}

pub fn path_env() -> String {
    let path = std::env::var("PATH").unwrap_or_default();
    if cfg!(windows) { path } else { format!("{}:{path}", launch_path()) }
}

pub fn run(mut cmd: Command, stdin: Option<&str>, limit: Duration) -> Res<Output> {
    cmd.env("PATH", path_env()).stdout(Stdio::piped()).stderr(Stdio::piped()).stdin(if stdin.is_some() { Stdio::piped() } else { Stdio::null() });
    let mut child = cmd.spawn().map_err(|e| format!("could not start {:?}: {e}", cmd.get_program()))?;
    if let (Some(text), Some(mut pipe)) = (stdin, child.stdin.take()) {
        use std::io::Write;
        pipe.write_all(text.as_bytes())?;
    }
    let mut out = child.stdout.take().unwrap();
    let mut err = child.stderr.take().unwrap();
    let t_out = std::thread::spawn(move || text_of(&mut out));
    let t_err = std::thread::spawn(move || text_of(&mut err));
    let deadline = Instant::now() + limit;
    let mut nap = Duration::from_millis(1);
    let status = loop {
        match child.try_wait()? {
            Some(s) => break Some(s),
            None if Instant::now() >= deadline => {
                let _ = child.kill();
                let _ = child.wait();
                break None;
            }
            None => {
                std::thread::sleep(nap);
                nap = (nap * 2).min(Duration::from_millis(40));
            }
        }
    };
    let stdout = t_out.join().unwrap_or_default();
    let stderr = t_err.join().unwrap_or_default();
    match status {
        Some(s) => Ok(Output { ok: s.success(), code: s.code(), stdout, stderr }),
        None => Err(format!("{:?} gave no answer in {} s and was stopped", cmd.get_program(), limit.as_secs()).into()),
    }
}

pub fn text_of(pipe: &mut impl Read) -> String {
    let mut s = String::new();
    let _ = pipe.read_to_string(&mut s);
    s
}

#[cfg(all(test, unix))]
mod tests {
    use super::*;

    #[test]
    fn kills_a_program_past_its_deadline_and_reads_big_output() {
        let mut slow = Command::new("/bin/sleep");
        slow.arg("5");
        let t = Instant::now();
        assert!(run(slow, None, Duration::from_millis(300)).unwrap_err().contains("stopped"));
        assert!(t.elapsed() < Duration::from_secs(2));
        let mut big = Command::new("/bin/sh");
        big.args(["-c", "yes x | head -c 300000; echo err >&2"]);
        let o = run(big, None, Duration::from_secs(5)).unwrap();
        assert!(o.ok && o.stdout.len() == 300000 && o.stderr.trim() == "err");
        let mut cat = Command::new("/bin/cat");
        cat.arg("-");
        assert_eq!(run(cat, Some("hello"), Duration::from_secs(5)).unwrap().stdout, "hello");
    }
}
