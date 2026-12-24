use super::{content, invalid, Content, PreparedRestore, DATABASE};
use crate::{
    fit_source_store::FitSourceStorage,
    plan_draft_export::publish_new_profile_file,
    plan_draft_store::{error, guard, Result, Store},
};
use serde::Serialize;
use std::{
    fs::{self, File, OpenOptions},
    io::{self, Read, Seek, SeekFrom, Write},
    path::Path,
};

const MARKER: &str = "stride-plan-restore.identity";
const LOCK: &str = "stride-plan-profile.lock";

#[derive(Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) enum ProfileState {
    Existing,
    Empty,
    InterruptedRestore,
}

fn present(path: &Path) -> Result<bool> {
    match fs::symlink_metadata(path) {
        Ok(_) => Ok(true),
        Err(error) if error.kind() == io::ErrorKind::NotFound => Ok(false),
        Err(_) => Err(error("portable_restore_profile")),
    }
}

fn config(store: &Store) -> Result<&Path> {
    store
        .database
        .parent()
        .ok_or_else(|| error("portable_restore_profile"))
}

fn has_sidecars(store: &Store) -> Result<bool> {
    for suffix in ["-wal", "-shm", "-journal"] {
        let mut path = store.database.as_os_str().to_owned();
        path.push(suffix);
        if present(Path::new(&path))? {
            return Ok(true);
        }
    }
    Ok(false)
}

fn has_sources(store: &Store) -> Result<bool> {
    Ok(present(&store.sources.join("fit-sources"))?
        || present(&store.sources.join("plan-sources"))?)
}

pub(crate) fn profile_state(store: &Store) -> Result<ProfileState> {
    if present(&store.database)? {
        return Ok(ProfileState::Existing);
    }
    if has_sidecars(store)? {
        return Err(error("portable_restore_not_empty"));
    }
    let lock = config(store)?.join(LOCK);
    let marker = config(store)?.join(MARKER);
    let legacy = if present(&lock)? {
        Some(open_marker(&lock)?)
    } else {
        None
    };
    let reserved = legacy
        .as_ref()
        .map(has_legacy_marker)
        .transpose()?
        .unwrap_or(false);
    if present(&marker)? {
        if reserved {
            return Err(error("portable_restore_ambiguous"));
        }
        read_marker(&mut open_marker(&marker)?)?;
        return Ok(ProfileState::InterruptedRestore);
    }
    if let Some(mut file) = legacy.filter(|_| reserved) {
        read_marker(&mut file)?;
        return Ok(ProfileState::InterruptedRestore);
    }
    if has_sources(store)? {
        return Err(error("portable_restore_not_empty"));
    }
    Ok(ProfileState::Empty)
}

struct ProfileLock {
    marker: Option<File>,
    file: File,
    _config: Vec<File>,
}

impl ProfileLock {
    fn reserve(&mut self, store: &Store, identity: &str) -> Result<()> {
        if !super::is_hash(identity) || present(&store.database)? || has_sidecars(store)? {
            return Err(error("portable_restore_not_empty"));
        }
        let path = config(store)?.join(MARKER);
        if self.marker.is_none() && present(&path)? {
            self.marker = Some(open_marker(&path)?);
        }
        if has_legacy_marker(&self.file)? {
            // Older versions wrote directly to the mutex. Never guess at a
            // partial identity or choose between two reservations.
            if self.marker.is_some() {
                return Err(error("portable_restore_not_empty"));
            }
            verify_marker(&mut self.file, identity)?;
            return self
                .file
                .sync_all()
                .map_err(|_| error("portable_restore_profile"));
        }
        if self.marker.is_none() {
            if has_sources(store)? {
                return Err(error("portable_restore_not_empty"));
            }
            // A crash leaves either uncommitted staging bytes or a complete,
            // synced reservation. No originals are published before this point.
            publish_new_profile_file(
                &path,
                |file| {
                    file.write_all(identity.as_bytes())
                        .map_err(|_| error("portable_restore_profile"))
                },
                |file| verify_marker(file, identity),
            )?;
            self.marker = Some(open_marker(&path)?);
        }
        verify_marker(self.marker.as_mut().ok_or_else(invalid)?, identity)
    }
}

fn has_legacy_marker(file: &File) -> Result<bool> {
    Ok(file
        .metadata()
        .map_err(|_| error("portable_restore_profile"))?
        .len()
        != 0)
}

fn read_marker(file: &mut File) -> Result<String> {
    file.seek(SeekFrom::Start(0))
        .map_err(|_| error("portable_restore_profile"))?;
    let mut bytes = Vec::new();
    file.take(65)
        .read_to_end(&mut bytes)
        .map_err(|_| error("portable_restore_profile"))?;
    String::from_utf8(bytes)
        .ok()
        .filter(|id| super::is_hash(id))
        .ok_or_else(|| error("portable_restore_ambiguous"))
}

fn verify_marker(file: &mut File, identity: &str) -> Result<()> {
    if read_marker(file)? != identity {
        return Err(error("portable_restore_not_empty"));
    }
    Ok(())
}

fn open_marker(path: &Path) -> Result<File> {
    let _guard = guard(path, false)?;
    let mut options = OpenOptions::new();
    #[cfg(windows)]
    {
        use std::os::windows::fs::OpenOptionsExt;
        options.share_mode(0);
    }
    options
        .read(true)
        .open(path)
        .map_err(|_| error("portable_restore_profile"))
}

#[cfg(windows)]
fn lock_profile(store: &Store) -> Result<ProfileLock> {
    use std::os::windows::{
        fs::{MetadataExt, OpenOptionsExt},
        io::AsRawHandle,
    };
    use windows_sys::Win32::Storage::FileSystem::{
        GetFileInformationByHandle, BY_HANDLE_FILE_INFORMATION, FILE_ATTRIBUTE_REPARSE_POINT,
        FILE_FLAG_OPEN_REPARSE_POINT,
    };

    let root = config(store)?;
    // Pin both the parent and the app directory with the existing Windows path
    // policy. The probe name is only used for validation and is never created.
    let probe = format!(".profile-probe-{}", uuid::Uuid::new_v4());
    let parent = root
        .parent()
        .ok_or_else(|| error("portable_restore_profile"))?;
    let _outer = guard(&parent.join(&probe), true)?;
    match fs::create_dir(root) {
        Ok(()) => (),
        Err(error) if error.kind() == io::ErrorKind::AlreadyExists => (),
        Err(_) => return Err(error("portable_restore_profile")),
    }
    let config = guard(&root.join(probe), true)?;
    let file = OpenOptions::new()
        .read(true)
        .write(true)
        .create(true)
        .truncate(false)
        .share_mode(0)
        .custom_flags(FILE_FLAG_OPEN_REPARSE_POINT)
        .open(root.join(LOCK))
        .map_err(|_| error("portable_restore_profile"))?;
    let metadata = file
        .metadata()
        .map_err(|_| error("portable_restore_profile"))?;
    let mut info: BY_HANDLE_FILE_INFORMATION = unsafe { std::mem::zeroed() };
    // SAFETY: the live handle and correctly sized output outlive the call.
    if unsafe { GetFileInformationByHandle(file.as_raw_handle(), &mut info) } == 0
        || !metadata.is_file()
        || metadata.file_attributes() & FILE_ATTRIBUTE_REPARSE_POINT != 0
        || info.nNumberOfLinks != 1
    {
        return Err(error("portable_restore_profile"));
    }
    Ok(ProfileLock {
        marker: None,
        file,
        _config: config,
    })
}

#[cfg(not(windows))]
fn lock_profile(_: &Store) -> Result<ProfileLock> {
    Err(error("unsupported"))
}

pub(crate) fn start_clean_profile(store: &Store) -> Result<()> {
    let profile = lock_profile(store)?;
    if present(&store.database)?
        || has_sidecars(store)?
        || has_legacy_marker(&profile.file)?
        || present(&config(store)?.join(MARKER))?
        || has_sources(store)?
    {
        return Err(error("portable_restore_not_empty"));
    }
    // Claim the database path under the same cross-process lock as restore.
    // The existing repository initializes the empty database on load.
    File::create_new(&store.database)
        .and_then(|file| file.sync_all())
        .map_err(|_| error("portable_restore_profile"))
}

pub(crate) fn publish_profile(store: &Store, mut prepared: PreparedRestore) -> Result<()> {
    let identity = crate::plan_draft_store::hash(
        &serde_json::to_vec(&prepared.manifest).map_err(|_| invalid())?,
    );
    let mut profile = lock_profile(store)?;
    profile.reserve(store, &identity)?;

    let mut archive = zip::ZipArchive::new(&mut prepared.archive).map_err(|_| invalid())?;
    let fit = FitSourceStorage::new(store.sources.clone());
    let plans = FitSourceStorage::plan(store.sources.clone());
    for entry in &prepared.manifest.entries {
        let (storage, hash) = match content(&entry.path)? {
            Content::Fit(hash) => (&fit, hash),
            Content::Plan(hash) => (&plans, hash),
            _ => continue,
        };
        let mut original = Vec::new();
        archive
            .by_name(&entry.path)
            .map_err(|_| invalid())?
            .take(entry.bytes.checked_add(1).ok_or_else(invalid)?)
            .read_to_end(&mut original)
            .map_err(|_| invalid())?;
        if original.len() as u64 != entry.bytes {
            return Err(invalid());
        }
        storage
            .store(hash, &original)
            .map_err(|_| error("portable_restore_profile"))?;
        #[cfg(test)]
        if store.fault == Some("restore_after_source") {
            return Err(error("restore_after_source"));
        }
    }
    drop(archive);
    for entry in &prepared.manifest.entries {
        if let Content::Receipt { hash, id } = content(&entry.path)? {
            fit.store_garmin_receipt(id, hash)
                .map_err(|_| error("portable_restore_profile"))?;
        }
    }
    #[cfg(test)]
    if store.fault == Some("restore_after_receipts") {
        return Err(error("restore_after_receipts"));
    }
    let database = prepared
        .manifest
        .entries
        .iter()
        .find(|entry| entry.path == DATABASE)
        .ok_or_else(invalid)?;
    let verified = |file: &mut File| super::verify_database_bytes(file, database);
    let _source = guard(&prepared.database.0, false)?;
    publish_new_profile_file(
        &store.database,
        |output| {
            let mut source =
                File::open(&prepared.database.0).map_err(|_| error("portable_restore_stage"))?;
            io::copy(&mut source, output).map_err(|_| error("portable_restore_stage"))?;
            Ok(())
        },
        verified,
    )
}

#[cfg(all(test, windows))]
pub(crate) async fn round_trip_fixture(
    source: &Store,
    target: &Store,
    archive: std::path::PathBuf,
) -> usize {
    let mut output = OpenOptions::new()
        .read(true)
        .write(true)
        .create_new(true)
        .open(&archive)
        .unwrap();
    let manifest = source
        .prepare_portable_backup()
        .await
        .unwrap()
        .write(&mut output)
        .unwrap();
    drop(output);
    crate::portable_backup::verify_archive(File::open(&archive).unwrap(), &manifest).unwrap();
    let prepared = super::prepare_archive(archive).await.unwrap();
    let plan_files = prepared.preview.preview.plan_files;
    publish_profile(target, prepared).unwrap();
    plan_files
}

#[cfg(all(test, windows))]
mod tests {
    use super::*;

    fn fixture() -> (SnapshotRoot, Store) {
        let root = SnapshotRoot(
            std::env::temp_dir().join(format!("stride-restore-test-{}", uuid::Uuid::new_v4())),
        );
        fs::create_dir(&root.0).unwrap();
        let store = Store {
            database: root.0.join("config").join("stride-plan.db"),
            sources: root.0.join("local"),
            fault: None,
        };
        (root, store)
    }

    #[test]
    fn failed_marker_staging_never_reserves_a_partial_identity() {
        let (_root, store) = fixture();
        let id = "a".repeat(64);
        let path = config(&store).unwrap().join(MARKER);
        for length in [0, 1, 31, 63, 64] {
            let lock = lock_profile(&store).unwrap();
            let failed = publish_new_profile_file(
                &path,
                |file| {
                    file.write_all(&id.as_bytes()[..length]).unwrap();
                    Err(error("injected"))
                },
                |file| verify_marker(file, &id),
            );
            assert_eq!(failed.unwrap_err().code, "injected");
            drop(lock);
            assert!(!path.exists());
            assert_eq!(profile_state(&store).unwrap(), ProfileState::Empty);
        }
        for _ in 0..3 {
            lock_profile(&store).unwrap().reserve(&store, &id).unwrap();
            assert_eq!(fs::read(&path).unwrap(), id.as_bytes());
            assert_eq!(
                profile_state(&store).unwrap(),
                ProfileState::InterruptedRestore
            );
        }
    }

    #[test]
    fn ambiguous_reservations_are_preserved_and_never_authorize_publication() {
        let (_root, store) = fixture();
        drop(lock_profile(&store).unwrap());
        let lock = config(&store).unwrap().join(LOCK);
        let marker = config(&store).unwrap().join(MARKER);
        let id = "a".repeat(64);
        for path in [&lock, &marker] {
            for length in [1, 31, 63, 65] {
                let partial = vec![b'a'; length];
                fs::write(path, &partial).unwrap();
                assert_eq!(
                    profile_state(&store).unwrap_err().code,
                    "portable_restore_ambiguous"
                );
                assert!(start_clean_profile(&store).is_err());
                assert!(lock_profile(&store).unwrap().reserve(&store, &id).is_err());
                assert_eq!(fs::read(path).unwrap(), partial);
            }
            fs::write(path, &id).unwrap();
            lock_profile(&store).unwrap().reserve(&store, &id).unwrap();
            if path == &lock {
                fs::write(&lock, []).unwrap();
            }
        }
        fs::write(&lock, &id).unwrap();
        assert_eq!(
            profile_state(&store).unwrap_err().code,
            "portable_restore_ambiguous"
        );
        assert!(lock_profile(&store).unwrap().reserve(&store, &id).is_err());
        assert!(!store.database.exists());
    }

    #[test]
    fn interrupted_restore_excludes_competing_initialization_and_requires_same_backup() {
        let (_root, store) = fixture();
        let first = "a".repeat(64);
        let other = "b".repeat(64);
        let mut reservation = lock_profile(&store).unwrap();
        reservation.reserve(&store, &first).unwrap();
        assert!(lock_profile(&store).is_err());
        drop(reservation);
        assert_eq!(
            profile_state(&store).unwrap(),
            ProfileState::InterruptedRestore
        );
        assert_eq!(
            start_clean_profile(&store).unwrap_err().code,
            "portable_restore_not_empty"
        );
        let mut retry = lock_profile(&store).unwrap();
        assert_eq!(
            retry.reserve(&store, &other).unwrap_err().code,
            "portable_restore_not_empty"
        );
        retry.reserve(&store, &first).unwrap();
        fs::create_dir_all(store.sources.join("fit-sources")).unwrap();
        retry.reserve(&store, &first).unwrap();
        assert!(!present(&store.database).unwrap());
    }

    struct SnapshotRoot(std::path::PathBuf);
    impl Drop for SnapshotRoot {
        fn drop(&mut self) {
            let _ = fs::remove_dir(self.0.join("local").join("fit-sources"));
            let _ = fs::remove_dir(self.0.join("local"));
            let _ = fs::remove_file(self.0.join("config").join(MARKER));
            let _ = fs::remove_file(self.0.join("config").join(LOCK));
            let _ = fs::remove_dir(self.0.join("config"));
            let _ = fs::remove_dir(&self.0);
        }
    }
}
