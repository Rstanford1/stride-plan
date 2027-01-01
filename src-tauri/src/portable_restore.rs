use super::{
    is_hash, read_manifest, snapshot_inventory, HashWriter, Manifest, Snapshot, DATABASE, MANIFEST,
    MANIFEST_LIMIT, VERSION,
};
use crate::{
    fit_source_store::{
        garmin_receipt_bytes, plan_source_header, validate_bytes, MAX_SOURCE_BYTES,
    },
    plan_draft_store::{error, guard, Result, SOURCE_LIMIT},
};
use serde::Serialize;
use sha2::{Digest, Sha256};
use sqlx::{sqlite::SqliteConnectOptions, Connection, SqliteConnection};
use std::{
    collections::BTreeSet,
    fs::{File, OpenOptions},
    io::{self, Read, Seek, SeekFrom, Write},
    path::PathBuf,
};
use zip::{read::ZipFile, CompressionMethod, ZipArchive};

#[path = "portable_restore_profile.rs"]
pub(crate) mod profile;

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct Preview {
    pub(crate) archive_version: u32,
    pub(crate) snapshot_version: u64,
    pub(crate) database_bytes: u64,
    pub(crate) fit_files: usize,
    pub(crate) plan_files: usize,
    pub(crate) garmin_receipts: usize,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct CheckedPreview {
    pub(crate) preview: Preview,
    pub(crate) snapshot: String,
}

#[derive(Debug, PartialEq, Eq)]
enum Content<'a> {
    Database,
    Fit(&'a str),
    Plan(&'a str),
    Receipt { hash: &'a str, id: &'a str },
}

impl Content<'_> {
    fn limit(&self) -> u64 {
        match self {
            Self::Database => u64::MAX,
            Self::Fit(_) => MAX_SOURCE_BYTES as u64,
            Self::Plan(_) => SOURCE_LIMIT as u64,
            Self::Receipt { .. } => 1024,
        }
    }
}

fn content(path: &str) -> Result<Content<'_>> {
    if path == DATABASE {
        return Ok(Content::Database);
    }
    let (folder, tail) = path.split_once('/').ok_or_else(invalid)?;
    let (shard, filename) = tail.split_once('/').ok_or_else(invalid)?;
    let matches_shard = |hash: &str| shard.len() == 2 && is_hash(hash) && hash.starts_with(shard);
    match folder {
        "fit-sources" => {
            if let Some(hash) = filename
                .strip_suffix(".fit")
                .filter(|hash| matches_shard(hash))
            {
                return Ok(Content::Fit(hash));
            }
            if let Some((hash, id)) = filename
                .strip_suffix(".json")
                .and_then(|name| name.split_once(".garmin-"))
            {
                if matches_shard(hash) && crate::garmin::valid_id(id) {
                    return Ok(Content::Receipt { hash, id });
                }
            }
        }
        "plan-sources" => {
            if let Some(hash) = filename
                .strip_suffix(".json")
                .filter(|hash| matches_shard(hash))
            {
                return Ok(Content::Plan(hash));
            }
        }
        _ => (),
    }
    Err(invalid())
}

fn invalid() -> crate::plan_draft_store::DraftError {
    error("portable_restore_invalid")
}

fn regular<R: Read>(member: &ZipFile<'_, R>, path: &str, limit: u64) -> bool {
    member.name_raw() == path.as_bytes()
        && member.is_file()
        && !member.encrypted()
        && !member
            .unix_mode()
            .is_some_and(|mode| mode & 0o170000 != 0 && mode & 0o170000 != 0o100000)
        && matches!(
            member.compression(),
            CompressionMethod::Stored | CompressionMethod::Deflated
        )
        && member.size() <= limit
}

// zip's name index collapses duplicate central directory entries. Verify the
// number of actual records before trusting that the manifest covers them all.
fn check_directory(mut input: impl Read + Seek, start: u64, count: usize) -> Result<()> {
    input.seek(SeekFrom::Start(start)).map_err(|_| invalid())?;
    let mut header = [0; 46];
    for _ in 0..count {
        input.read_exact(&mut header).map_err(|_| invalid())?;
        if &header[..4] != b"PK\x01\x02" {
            return Err(invalid());
        }
        let variable_bytes: i64 = [28, 30, 32]
            .into_iter()
            .map(|offset| i64::from(u16::from_le_bytes([header[offset], header[offset + 1]])))
            .sum();
        input
            .seek(SeekFrom::Current(variable_bytes))
            .map_err(|_| invalid())?;
    }
    let mut end = [0; 4];
    input.read_exact(&mut end).map_err(|_| invalid())?;
    if !matches!(&end, b"PK\x05\x06" | b"PK\x06\x06") {
        return Err(invalid());
    }
    Ok(())
}

fn stage_database(mut input: impl Read + Seek, mut database: impl Write) -> Result<Manifest> {
    let mut zip = ZipArchive::new(&mut input).map_err(|_| invalid())?;
    if !regular(
        &zip.by_name(MANIFEST).map_err(|_| invalid())?,
        MANIFEST,
        MANIFEST_LIMIT,
    ) {
        return Err(invalid());
    }
    let manifest = read_manifest(&mut zip).map_err(|_| invalid())?;
    if manifest.format != "stride-plan-portable" || manifest.version != VERSION {
        return Err(error("portable_restore_version"));
    }
    if zip.len() != manifest.entries.len() + 1 {
        return Err(invalid());
    }
    let directory_start = zip.central_directory_start();
    let mut names = BTreeSet::new();
    for entry in &manifest.entries {
        let kind = content(&entry.path)?;
        if !names.insert(entry.path.as_str()) || !is_hash(&entry.sha256) || entry.bytes == 0 {
            return Err(invalid());
        }
        let file = zip.by_name(&entry.path).map_err(|_| invalid())?;
        if !regular(&file, &entry.path, kind.limit()) || file.size() != entry.bytes {
            return Err(invalid());
        }
        let mut member = file.take(entry.bytes.checked_add(1).ok_or_else(invalid)?);
        let mut original = Vec::new();
        let output: &mut dyn Write = match kind {
            Content::Database => &mut database,
            _ => &mut original,
        };
        let mut writer = HashWriter {
            writer: output,
            hasher: Sha256::new(),
            bytes: 0,
        };
        io::copy(&mut member, &mut writer).map_err(|_| invalid())?;
        if writer.bytes != entry.bytes || format!("{:x}", writer.hasher.finalize()) != entry.sha256
        {
            return Err(invalid());
        }
        match kind {
            Content::Database => (),
            Content::Fit(hash) => validate_bytes(hash, &original).map_err(|_| invalid())?,
            Content::Plan(hash) => {
                if hash != entry.sha256 {
                    return Err(invalid());
                }
                plan_source_header(&original).map_err(|_| invalid())?;
            }
            Content::Receipt { hash, id } => {
                if original != garmin_receipt_bytes(id, hash) {
                    return Err(invalid());
                }
            }
        }
    }
    if !names.contains(DATABASE) {
        return Err(invalid());
    }
    drop(zip);
    check_directory(input, directory_start, manifest.entries.len() + 1)?;
    Ok(manifest)
}

pub(crate) struct PreparedRestore {
    archive: File,
    manifest: Manifest,
    database: Snapshot,
    pub(crate) preview: CheckedPreview,
}

fn verify_database_bytes(file: &mut File, entry: &super::Member) -> Result<()> {
    let mut sink = HashWriter {
        writer: io::sink(),
        hasher: Sha256::new(),
        bytes: 0,
    };
    io::copy(
        &mut file.take(entry.bytes.checked_add(1).ok_or_else(invalid)?),
        &mut sink,
    )
    .map_err(|_| invalid())?;
    if sink.bytes != entry.bytes || format!("{:x}", sink.hasher.finalize()) != entry.sha256 {
        return Err(invalid());
    }
    Ok(())
}

fn stage_archive(path: PathBuf) -> Result<(File, Snapshot, Manifest)> {
    let _input_guard = guard(&path, false).map_err(|_| invalid())?;
    // Keep the selected bytes immutable while reading them. The native picker
    // provides the path, and the guard pins each component through the read.
    let mut options = OpenOptions::new();
    options.read(true);
    #[cfg(windows)]
    {
        use std::os::windows::fs::OpenOptionsExt;
        use windows_sys::Win32::Storage::FileSystem::FILE_SHARE_READ;
        options.share_mode(FILE_SHARE_READ);
    }
    let mut input = options.open(path).map_err(|_| invalid())?;
    let destination = std::env::temp_dir().join(format!(
        "stride-plan-preview-{}.sqlite",
        uuid::Uuid::new_v4()
    ));
    let _temp_guard = guard(&destination, true).map_err(|_| error("portable_restore_stage"))?;
    let mut database =
        File::create_new(&destination).map_err(|_| error("portable_restore_stage"))?;
    let snapshot = Snapshot(destination);
    let result = stage_database(&mut input, &mut database);
    drop(database);
    Ok((input, snapshot, result?))
}

pub(crate) async fn preview_archive(path: PathBuf) -> Result<CheckedPreview> {
    Ok(prepare_archive(path).await?.preview)
}

pub(crate) async fn prepare_archive(path: PathBuf) -> Result<PreparedRestore> {
    let (archive, database, manifest) =
        tauri::async_runtime::spawn_blocking(move || stage_archive(path))
            .await
            .map_err(|_| error("portable_restore_stage"))??;
    let preview = preview_database(&database, &manifest).await?;
    Ok(PreparedRestore {
        archive,
        manifest,
        database,
        preview,
    })
}

async fn preview_database(database: &Snapshot, manifest: &Manifest) -> Result<CheckedPreview> {
    let _guard = guard(&database.0, false).map_err(|_| invalid())?;
    let mut copy = SqliteConnection::connect_with(
        &SqliteConnectOptions::new()
            .filename(&database.0)
            .read_only(true)
            .foreign_keys(true)
            .pragma("trusted_schema", "OFF"),
    )
    .await
    .map_err(|_| invalid())?;
    let inventory = snapshot_inventory(&mut copy).await;
    copy.close().await.map_err(|_| invalid())?;
    let inventory = inventory.map_err(|error| {
        if error.code == "unsupported" {
            error
        } else {
            invalid()
        }
    })?;
    let mut fit = BTreeSet::new();
    let mut plans = BTreeSet::new();
    let mut receipts = BTreeSet::new();
    let mut database_bytes = 0;
    for entry in &manifest.entries {
        match content(&entry.path)? {
            Content::Database => database_bytes = entry.bytes,
            Content::Fit(hash) => {
                fit.insert(hash.to_owned());
            }
            Content::Plan(hash) => {
                plans.insert(hash.to_owned());
            }
            Content::Receipt { hash, id } => {
                receipts.insert((hash.to_owned(), id.to_owned()));
            }
        }
    }
    if !inventory.fit.is_subset(&fit)
        || !inventory.plans.is_subset(&plans)
        || plans
            .iter()
            .any(|hash| !inventory.plans.contains(hash) && !inventory.inline_plans.contains(hash))
        || !inventory.required_receipts.is_subset(&receipts)
        || receipts.iter().any(|(hash, _)| !fit.contains(hash))
    {
        return Err(invalid());
    }
    Ok(CheckedPreview {
        preview: Preview {
            archive_version: manifest.version,
            snapshot_version: inventory.snapshot_version,
            database_bytes,
            fit_files: fit.len(),
            plan_files: plans.union(&inventory.inline_plans).count(),
            garmin_receipts: receipts.len(),
        },
        snapshot: inventory.snapshot_json,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::portable_backup::{add_member, Member};
    use std::io::Cursor;
    use zip::{write::SimpleFileOptions, ZipWriter};

    fn archive(path: &str, data: &[u8], change_manifest: impl FnOnce(&mut Manifest)) -> Vec<u8> {
        let mut archive = ZipWriter::new(Cursor::new(Vec::new()));
        let mut manifest = Manifest {
            format: "stride-plan-portable".into(),
            version: VERSION,
            entries: Vec::new(),
        };
        add_member(
            &mut archive,
            &mut manifest,
            DATABASE.into(),
            &b"sqlite bytes"[..],
        )
        .unwrap();
        add_member(&mut archive, &mut manifest, path.into(), data).unwrap();
        change_manifest(&mut manifest);
        archive
            .start_file(MANIFEST, SimpleFileOptions::default())
            .unwrap();
        serde_json::to_writer(&mut archive, &manifest).unwrap();
        archive.finish().unwrap().into_inner()
    }

    #[test]
    fn accepts_canonical_verified_members_and_stages_only_database() {
        let data = b"\x0c\x20\x00\x00\x00\x00\x00\x00.FITsynthetic\x00\xff";
        let hash = crate::plan_draft_store::hash(data);
        let path = format!("fit-sources/{}/{hash}.fit", &hash[..2]);
        let bytes = archive(&path, data, |_| {});
        let mut staged = Vec::new();
        assert!(stage_database(Cursor::new(bytes), &mut staged).is_ok());
        assert_eq!(staged, b"sqlite bytes");
    }

    #[test]
    fn rejects_paths_unknown_versions_missing_entries_and_forged_source_identity() {
        let data = b"\x0c\x20\x00\x00\x00\x00\x00\x00.FITsynthetic\x00\xff";
        let hash = crate::plan_draft_store::hash(data);
        let path = format!("fit-sources/{}/{hash}.fit", &hash[..2]);
        let forged = format!("fit-sources/bb/{}.fit", "b".repeat(64));
        let invalid_cases = [
            archive("../outside.fit", data, |_| {}),
            archive(&path, data, |manifest| manifest.version += 1),
            archive(&path, data, |manifest| {
                manifest.entries.pop();
            }),
            archive(&path, data, |manifest| {
                manifest.entries[1].sha256 = "a".repeat(64)
            }),
            archive(&path, data, |manifest| {
                manifest.entries.push(Member {
                    path: path.clone(),
                    sha256: hash.clone(),
                    bytes: data.len() as u64,
                });
            }),
            archive(&forged, data, |_| {}),
        ];
        for candidate in invalid_cases {
            assert!(stage_database(Cursor::new(candidate), io::sink()).is_err());
        }
    }

    #[test]
    fn rejects_shadowed_zip_names() {
        let directory = [
            &[b'P', b'K', 1, 2][..],
            &[0; 42][..],
            &[b'P', b'K', 1, 2][..],
            &[0; 42][..],
            &[b'P', b'K', 5, 6][..],
        ]
        .concat();
        assert!(check_directory(Cursor::new(&directory), 0, 2).is_ok());
        assert!(check_directory(Cursor::new(directory), 0, 1).is_err());
    }
}
