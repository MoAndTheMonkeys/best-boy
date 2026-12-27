use super::{Res, engine_cli, proc};
use serde_json::{Value, json};
use std::io::{BufRead, BufReader, Write};
use std::process::{Command, Stdio};
use std::time::Duration;

pub(super) fn cli() -> Command {
    #[cfg(windows)]
    let mut cmd = {
        let npm = std::env::var_os("APPDATA").map(std::path::PathBuf::from).map(|dir| {
            dir.join("npm/node_modules/@openai/codex/node_modules/@openai/codex-win32-x64/vendor/x86_64-pc-windows-msvc/bin/codex.exe")
        });
        Command::new(npm.filter(|p| p.is_file()).unwrap_or_else(|| "codex.exe".into()))
    };
    #[cfg(not(windows))]
    let mut cmd = Command::new("codex");
    engine_cli::scrub(&mut cmd);
    cmd.env_remove("OPENAI_API_KEY").env_remove("CODEX_API_KEY");
    cmd
}

pub fn login() -> Res<()> {
    let mut cmd = cli();
    cmd.args(["login", "status"]);
    let r = proc::run(cmd, None, Duration::from_secs(6))?;
    if r.ok && format!("{}{}", r.stdout, r.stderr).contains("Logged in using ChatGPT") {
        Ok(())
    } else {
        Err("Open Terminal, run codex login, and sign in with ChatGPT".into())
    }
}

fn limits(data: &Value) -> String {
    let mut parts = vec![format!("ChatGPT {} connected", data["planType"].as_str().unwrap_or(""))];
    for key in ["primary", "secondary"] {
        let window = &data[key];
        if let (Some(used), Some(minutes)) = (window["usedPercent"].as_f64(), window["windowDurationMins"].as_u64()) {
            let label = match minutes {
                10080 => "week".into(),
                1440 => "day".into(),
                n if n % 60 == 0 => format!("{} h", n / 60),
                n => format!("{n} min"),
            };
            parts.push(format!("{:.0}% left ({label})", (100.0 - used).clamp(0.0, 100.0)));
        }
    }
    if parts.len() == 1 {
        parts.push("Usage unavailable".into());
    }
    parts.join(" · ")
}

pub(super) fn limits_status() -> String {
    read_limits().unwrap_or_else(|_| limits(&Value::Null))
}

fn read_limits() -> Res<String> {
    let mut child = cli()
        .args(["app-server", "--listen", "stdio://"])
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()?;
    let mut input = child.stdin.take().unwrap();
    let output = child.stdout.take().unwrap();
    let (tx, rx) = std::sync::mpsc::channel();
    std::thread::spawn(move || {
        let mut lines = BufReader::new(output)
            .lines()
            .map_while(Result::ok)
            .filter_map(|line| serde_json::from_str::<Value>(&line).ok());
        for (id, method, params) in [
            (
                0,
                "initialize",
                json!({"clientInfo":{"name":"best-boy","version":env!("CARGO_PKG_VERSION")}}),
            ),
            (1, "account/rateLimits/read", json!({})),
        ] {
            if writeln!(input, "{}", json!({"id":id,"method":method,"params":params})).is_err() {
                return;
            }
            let Some(reply) = lines.find(|v| v["id"] == id) else { return };
            if id == 1 {
                let _ = tx.send(limits(&reply["result"]["rateLimits"]));
            }
        }
    });
    let result = rx.recv_timeout(Duration::from_secs(8)).unwrap_or_else(|_| limits(&Value::Null));
    let _ = child.kill();
    let _ = child.wait();
    Ok(result)
}

pub fn command(model: &str, effort: &str, diagnosis: bool, role: engine_cli::Role) -> Res<Command> {
    login()?;
    let mut cmd = cli();
    let exe = std::env::current_exe()?;
    let server = format!(
        r#"mcp_servers.bestboy={{default_tools_approval_mode="approve",command={},args=["--mcp","--role","{}"],env_vars=["BEST_BOY_DATA_DIR","BEST_BOY_DRY"]}}"#,
        json!(exe),
        role.as_str()
    );
    cmd.current_dir(super::paths::data_dir()).args([
        "exec",
        "--ignore-user-config",
        "--ignore-rules",
        "--no-subagents",
        "--skip-git-repo-check",
        "--ephemeral",
        "--json",
        "--sandbox",
        "read-only",
        "-m",
        model,
        "-c",
        "web_search=\"disabled\"",
    ]);
    if !diagnosis {
        cmd.args(["-c", &server]);
    }
    for feature in ["apps", "hooks", "plugins", "computer_use", "shell_tool", "unified_exec"] {
        cmd.args(["--disable", feature]);
    }
    if !effort.is_empty() {
        cmd.args(["-c", &format!("model_reasoning_effort={effort:?}")]);
    }
    cmd.arg("-").stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::piped());
    Ok(cmd)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn reports_only_observed_capacity() {
        assert!(limits(&json!({"primary":{"usedPercent":36,"windowDurationMins":10080}})).contains("64% left (week)"));
        assert!(limits(&Value::Null).contains("Usage unavailable"));
    }
}
