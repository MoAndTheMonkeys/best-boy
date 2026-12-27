fn main() {
    let built = std::process::Command::new("date").arg("+%Y-%m-%d %H:%M").output().map(|o| String::from_utf8_lossy(&o.stdout).trim().to_string()).unwrap_or_default();
    println!("cargo:rustc-env=BEST_BOY_BUILT={built}");
    println!("cargo:rerun-if-changed=src");
    tauri_build::build()
}
