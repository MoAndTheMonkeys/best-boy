use std::time::Duration;

use tauri::{AppHandle, State};
use tauri_plugin_updater::{Error, Update, UpdaterExt};

use crate::Runs;
use crate::core::{Res, store};

const MANIFEST: &str = "https://github.com/MoAndTheMonkeys/best-boy/releases/latest/download/latest.json";
const CHECK_LIMIT: Duration = Duration::from_secs(30);
const DOWNLOAD_LIMIT: Duration = Duration::from_secs(15 * 60);

async fn find(app: &AppHandle) -> Res<Option<Update>> {
    let found = app.updater_builder().endpoints(vec![MANIFEST.parse()?])?.timeout(CHECK_LIMIT).build()?.check().await;
    match found {
        Ok(update) => Ok(update.map(|mut update| {
            update.timeout = Some(DOWNLOAD_LIMIT);
            update
        })),
        Err(Error::ReleaseNotFound) => Ok(None),
        Err(e) => Err(format!("The update page did not answer: {e}").into()),
    }
}

async fn install(app: &AppHandle) -> Res<String> {
    let update = find(app).await?.ok_or("Best Boy is already up to date")?;
    let package = update.download(|_, _| {}, || {}).await?;
    store::backup()?;
    update.install(package)?;
    Ok(update.version)
}

#[tauri::command]
pub async fn update_check(app: AppHandle) -> Res<Option<String>> {
    Ok(find(&app).await?.map(|update| update.version))
}

#[tauri::command]
pub async fn update_install(app: AppHandle, runs: State<'_, Runs>) -> Res<()> {
    if runs.busy() {
        return Err("The assistant is still answering. Let it finish or stop it, then update.".into());
    }
    install(&app).await?;
    app.restart()
}

pub fn install_without_window() -> Res<String> {
    let mut context = crate::context();
    context.config_mut().app.windows.clear();
    let app = tauri::Builder::default().plugin(tauri_plugin_updater::Builder::new().build()).build(context)?;
    tauri::async_runtime::block_on(install(app.handle()))
}
