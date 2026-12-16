mod active_plan_commands;
mod active_plan_store;
mod fit_source_commands;
mod fit_source_store;
mod garmin;
mod garmin_commands;
mod garmin_credentials;
mod logical_activity_store;
mod plan_conversion_commands;
mod plan_draft_commands;
mod plan_draft_export;
mod plan_draft_store;
mod portable_backup;
mod portable_backup_commands;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(garmin_commands::GarminState::default())
        .manage(portable_backup_commands::RestoreSelection::default())
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![
            active_plan_commands::inspect_active_plan,
            active_plan_commands::activate_training_plan,
            active_plan_commands::save_active_snapshot,
            active_plan_commands::save_logical_activity,
            fit_source_commands::store_fit_source,
            fit_source_commands::read_fit_source,
            plan_draft_commands::inspect_plan_draft,
            plan_draft_commands::save_plan_draft,
            plan_draft_commands::read_plan_draft,
            plan_draft_commands::export_plan_draft,
            plan_draft_commands::save_plan_draft_recovery,
            plan_draft_commands::recover_plan_draft,
            plan_draft_commands::replace_legacy_snapshot,
            portable_backup_commands::save_portable_backup,
            portable_backup_commands::preview_portable_backup,
            portable_backup_commands::portable_profile_status,
            portable_backup_commands::start_portable_profile,
            portable_backup_commands::prepare_portable_restore,
            portable_backup_commands::cancel_portable_restore,
            portable_backup_commands::commit_portable_restore,
            plan_conversion_commands::save_plan_conversion_file,
            garmin_commands::garmin_status,
            garmin_commands::garmin_connect,
            garmin_commands::garmin_verify,
            garmin_commands::garmin_disconnect,
            garmin_commands::garmin_list_activities,
            garmin_commands::garmin_retrieve_activity,
            garmin_commands::garmin_cancel,
            garmin_commands::garmin_open_key_page,
        ])
        // Registered SQL migrations run inside Database.load, before the snapshot
        // can be validated or copied. Keep legacy tables untouched; the repository
        // initializes app_state only after establishing a genuinely empty store.
        .plugin(tauri_plugin_sql::Builder::default().build())
        .run(tauri::generate_context!())
        .expect("failed to run Stride Plan");
}
