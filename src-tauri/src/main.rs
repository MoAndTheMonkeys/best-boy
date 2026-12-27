#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    let args: Vec<String> = std::env::args().collect();
    if args.iter().any(|a| a == "--mcp") {
        let role = args.iter().position(|a| a == "--role").and_then(|i| args.get(i + 1)).map(|s| s.as_str()).unwrap_or("external");
        best_boy_lib::mcp::serve(best_boy_lib::core::engine_cli::Role::parse(role));
    } else if args.iter().any(|a| a == "--agent") {
        best_boy_lib::agent::run();
    } else if let Some(i) = args.iter().position(|a| a == "--bridge") {
        #[cfg(debug_assertions)]
        best_boy_lib::bridge(args.get(i + 1).and_then(|p| p.parse().ok()).unwrap_or(1432));
        #[cfg(not(debug_assertions))]
        let _ = i;
    } else if let Some(i) = args.iter().position(|a| a == "--ask") {
        #[cfg(debug_assertions)]
        best_boy_lib::ask(args.get(i + 1).map(String::as_str).unwrap_or_default());
        #[cfg(not(debug_assertions))]
        let _ = i;
    } else if args.iter().any(|a| a == "--install-agent") {
        report(best_boy_lib::agent::install());
    } else if args.iter().any(|a| a == "--update") {
        report(best_boy_lib::updates::install_without_window().map(|version| format!("Installed {version}")));
    } else if args.iter().any(|a| a == "--check-now") {
        report(best_boy_lib::agent::check_once());
    } else if args.iter().any(|a| a == "--skill") {
        print!("{}", best_boy_lib::core::engine_cli::SKILL);
    } else if args.iter().any(|a| a == "--diagnose") {
        best_boy_lib::agent::diagnose();
    } else {
        best_boy_lib::run()
    }
}

fn report(result: best_boy_lib::core::Res<String>) {
    match result {
        Ok(message) => println!("{message}"),
        Err(e) => {
            eprintln!("{}", e.0);
            std::process::exit(1);
        }
    }
}
