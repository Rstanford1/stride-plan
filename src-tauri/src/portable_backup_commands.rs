use crate::{
    plan_draft_commands::{storage, Request},
    plan_draft_export::{save_portable, ExportOutcome},
    plan_draft_store::{error, Result},
    portable_backup::{
        restore::{
            prepare_archive, preview_archive,
            profile::{profile_state, publish_profile, start_clean_profile, ProfileState},
            CheckedPreview, PreparedRestore, Preview,
        },
        verify_archive,
    },
};
use serde::{Deserialize, Serialize};
use std::{path::PathBuf, sync::Mutex};
use tauri::{Manager, State};
use tauri_plugin_dialog::DialogExt;

#[derive(Default)]
pub(crate) struct RestoreSelection {
    pending: Mutex<Option<(String, PreparedRestore)>>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RestoreCandidate {
    ticket: String,
    preview: Preview,
    snapshot: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct RestoreRequest {
    contract_version: u32,
    ticket: String,
}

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

#[tauri::command]
pub async fn preview_portable_backup(
    app: tauri::AppHandle,
    request: Request,
) -> Result<Option<CheckedPreview>> {
    if request.contract_version != 1 {
        return Err(error("portable_restore_version"));
    }
    let Some(path) = choose_portable_backup(app).await? else {
        return Ok(None);
    };
    preview_archive(path).await.map(Some)
}

async fn choose_portable_backup(app: tauri::AppHandle) -> Result<Option<PathBuf>> {
    let parent = app
        .get_webview_window("main")
        .ok_or_else(|| error("portable_restore_stage"))?;
    tauri::async_runtime::spawn_blocking(move || {
        app.dialog()
            .file()
            .set_parent(&parent)
            .set_title("Choose portable backup")
            .add_filter("Stride Plan backup ZIP", &["zip"])
            .blocking_pick_file()
            .map(|file| {
                file.into_path()
                    .map_err(|_| error("portable_restore_invalid"))
            })
            .transpose()
    })
    .await
    .map_err(|_| error("portable_restore_stage"))?
}

#[tauri::command]
pub fn portable_profile_status(app: tauri::AppHandle, request: Request) -> Result<ProfileState> {
    profile_state(&storage(&app, request.contract_version)?)
}

#[tauri::command]
pub async fn start_portable_profile(app: tauri::AppHandle, request: Request) -> Result<()> {
    let store = storage(&app, request.contract_version)?;
    tauri::async_runtime::spawn_blocking(move || start_clean_profile(&store))
        .await
        .map_err(|_| error("portable_restore_profile"))?
}

#[tauri::command]
pub async fn prepare_portable_restore(
    app: tauri::AppHandle,
    selection: State<'_, RestoreSelection>,
    request: Request,
) -> Result<Option<RestoreCandidate>> {
    let store = storage(&app, request.contract_version)?;
    if profile_state(&store)? == ProfileState::Existing {
        return Err(error("portable_restore_not_empty"));
    }
    *selection
        .pending
        .lock()
        .map_err(|_| error("portable_restore_selection"))? = None;
    let Some(path) = choose_portable_backup(app).await? else {
        return Ok(None);
    };
    let mut prepared = prepare_archive(path).await?;
    let ticket = uuid::Uuid::new_v4().to_string();
    let candidate = RestoreCandidate {
        ticket: ticket.clone(),
        preview: prepared.preview.preview.clone(),
        snapshot: std::mem::take(&mut prepared.preview.snapshot),
    };
    *selection
        .pending
        .lock()
        .map_err(|_| error("portable_restore_selection"))? = Some((ticket, prepared));
    Ok(Some(candidate))
}

#[tauri::command]
pub fn cancel_portable_restore(
    selection: State<'_, RestoreSelection>,
    request: Request,
) -> Result<()> {
    if request.contract_version != 1 {
        return Err(error("portable_restore_version"));
    }
    *selection
        .pending
        .lock()
        .map_err(|_| error("portable_restore_selection"))? = None;
    Ok(())
}

#[tauri::command]
pub async fn commit_portable_restore(
    app: tauri::AppHandle,
    selection: State<'_, RestoreSelection>,
    request: RestoreRequest,
) -> Result<()> {
    let store = storage(&app, request.contract_version)?;
    let prepared = {
        let mut current = selection
            .pending
            .lock()
            .map_err(|_| error("portable_restore_selection"))?;
        if !current
            .as_ref()
            .is_some_and(|(ticket, _)| *ticket == request.ticket)
        {
            return Err(error("portable_restore_selection"));
        }
        current
            .take()
            .ok_or_else(|| error("portable_restore_selection"))?
            .1
    };
    tauri::async_runtime::spawn_blocking(move || publish_profile(&store, prepared))
        .await
        .map_err(|_| error("portable_restore_profile"))?
}
