use crate::{
    plan_draft_commands::{storage, Request},
    plan_draft_export::{save_portable, ExportOutcome},
    plan_draft_store::{error, Result},
    portable_backup::verify_archive,
};
use tauri::Manager;
use tauri_plugin_dialog::DialogExt;

#[tauri::command]
pub async fn save_portable_backup(
    app: tauri::AppHandle,
    request: Request,
) -> Result<ExportOutcome> {
    let store = storage(&app, request.contract_version)?;
    let parent = app
        .get_webview_window("main")
        .ok_or_else(|| error("export_write"))?;
    let roots = vec![
        app.path()
            .app_config_dir()
            .map_err(|_| error("export_unsafe"))?,
        app.path()
            .app_local_data_dir()
            .map_err(|_| error("export_unsafe"))?,
    ];
    let selection = tauri::async_runtime::spawn_blocking(move || {
        app.dialog()
            .file()
            .set_parent(&parent)
            .set_title("Export portable backup")
            .set_file_name("stride-plan-backup.zip")
            .add_filter("Stride Plan backup ZIP", &["zip"])
            .blocking_save_file()
            .map(|file| file.into_path().map_err(|_| error("export_unsafe")))
            .transpose()
    })
    .await
    .map_err(|_| error("export_write"))??;
    let Some(path) = selection else {
        return Ok(ExportOutcome::Cancelled {
            contract_version: 1,
        });
    };
    let prepared = store.prepare_portable_backup().await?;
    tauri::async_runtime::spawn_blocking(move || {
        save_portable(
            Some(path),
            &roots,
            |file| prepared.write(file),
            |file, manifest| verify_archive(file, manifest),
        )
    })
    .await
    .map_err(|_| error("export_write"))?
}
