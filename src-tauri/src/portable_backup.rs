use crate::{
    fit_source_store::FitSourceStorage,
    plan_draft_store::{check_schema, error, guard, integrity, Result, Store},
};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use sha2::{Digest, Sha256};
use sqlx::{sqlite::SqliteConnectOptions, Connection, Row, SqliteConnection};
use std::{
    collections::BTreeSet,
    fs::{File, OpenOptions},
    io::{self, Read, Seek, Write},
    path::PathBuf,
};
use zip::{write::SimpleFileOptions, ZipArchive, ZipWriter};

#[path = "portable_restore.rs"]
pub(crate) mod restore;

const VERSION: u32 = 1;
const MANIFEST: &str = "manifest.json";
const DATABASE: &str = "stride-plan.sqlite";
const MANIFEST_LIMIT: u64 = 16 * 1024 * 1024;

#[derive(Debug, PartialEq, Eq, Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(crate) struct Manifest {
    format: String,
    version: u32,
    entries: Vec<Member>,
}

#[derive(Debug, PartialEq, Eq, Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct Member {
    path: String,
    sha256: String,
    bytes: u64,
}

struct Snapshot(PathBuf);

impl Drop for Snapshot {
    fn drop(&mut self) {
        let _ = std::fs::remove_file(&self.0);
    }
}

pub(crate) struct PreparedBackup {
    snapshot: Snapshot,
    root: PathBuf,
    fit: BTreeSet<String>,
    plans: BTreeSet<String>,
    required_receipts: BTreeSet<(String, String)>,
}

fn is_hash(value: &str) -> bool {
    value.len() == 64
        && value
            .bytes()
            .all(|byte| byte.is_ascii_digit() || (b'a'..=b'f').contains(&byte))
}

fn source_hash(value: &Value) -> Result<&str> {
    value
        .as_str()
        .filter(|word| is_hash(word))
        .ok_or_else(|| error("portable_source"))
}

fn items(value: &Value) -> impl Iterator<Item = &Value> {
    value.as_array().into_iter().flatten()
}

fn references(snapshot: &Value) -> Result<(BTreeSet<String>, BTreeSet<(String, String)>)> {
    if !matches!(snapshot["schemaVersion"].as_u64(), Some(4 | 5 | 7)) {
        return Err(error("unsupported"));
    }
    let mut fit = BTreeSet::new();
    for key in ["fitSources", "activities"] {
        for item in snapshot[key]
            .as_array()
            .ok_or_else(|| error("portable_source"))?
        {
            fit.insert(source_hash(&item["sourceHash"])?.to_owned());
        }
    }
    let logical = &snapshot["logicalActivities"];
    let versions = items(&logical["activities"]).flat_map(|item| items(&item["versions"]));
    let pending = items(&logical["pending"]).map(|item| &item["command"]);
    let mut receipts = BTreeSet::new();
    for entry in versions
        .chain(pending)
        .flat_map(|version| items(&version["sources"]))
    {
        match entry["kind"].as_str() {
            Some("fit") => {
                fit.insert(source_hash(&entry["sourceHash"])?.to_owned());
            }
            Some("garmin") => {
                let id = entry["providerId"]
                    .as_str()
                    .filter(|id| crate::garmin::valid_id(id))
                    .ok_or_else(|| error("portable_source"))?;
                for value in std::iter::once(&entry["sourceHash"])
                    .chain(items(&entry["relatedSourceHashes"]))
                {
                    let hash = source_hash(value)?.to_owned();
                    receipts.insert((hash.clone(), id.to_owned()));
                    fit.insert(hash);
                }
            }
            Some("manual") => (),
            _ => return Err(error("portable_source")),
        }
    }
    Ok((fit, receipts))
}

struct SnapshotInventory {
    fit: BTreeSet<String>,
    plans: BTreeSet<String>,
    required_receipts: BTreeSet<(String, String)>,
    inline_plans: BTreeSet<String>,
    snapshot_version: u64,
    snapshot_json: String,
}

async fn snapshot_inventory(copy: &mut SqliteConnection) -> Result<SnapshotInventory> {
    let revision = check_schema(copy).await?;
    integrity(copy).await?;
    let raw: String = sqlx::query_scalar("SELECT payload FROM app_state WHERE id=1")
        .fetch_one(&mut *copy)
        .await?;
    let value = serde_json::from_str(&raw).map_err(|_| error("corrupt"))?;
    let (fit, required_receipts) = references(&value)?;
    let mut plans = BTreeSet::new();
    if revision >= 3 {
        plans.extend(
            sqlx::query_scalar::<_, String>("SELECT source_hash FROM plan_draft_sources")
                .fetch_all(&mut *copy)
                .await?,
        );
    }
    let mut inline_plans = BTreeSet::new();
    if revision == 5 {
        let rows = sqlx::query(
            "SELECT source_hash,payload FROM active_plan_records WHERE record_kind='activation'",
        )
        .fetch_all(&mut *copy)
        .await?;
        for row in rows {
            let hash: String = row.try_get("source_hash")?;
            let payload: Value = serde_json::from_str(row.try_get::<&str, _>("payload")?)
                .map_err(|_| error("portable_source"))?;
            crate::active_plan_store::verified_activation_source(&payload, &hash)
                .map_err(|_| error("portable_source"))?;
            inline_plans.insert(hash);
        }
        if inline_plans.is_empty() {
            return Err(error("portable_source"));
        }
    }
    if !plans.iter().all(|hash| is_hash(hash)) {
        return Err(error("portable_source"));
    }
    Ok(SnapshotInventory {
        fit,
        plans,
        required_receipts,
        inline_plans,
        snapshot_version: value["schemaVersion"]
            .as_u64()
            .ok_or_else(|| error("corrupt"))?,
        snapshot_json: raw,
    })
}

impl Store {
    pub(crate) async fn prepare_portable_backup(&self) -> Result<PreparedBackup> {
        let _source = guard(&self.database, false)?;
        let path = self
            .database
            .parent()
            .ok_or_else(|| error("export_write"))?
            .join(format!(
                ".stride-plan-backup-{}.sqlite.tmp",
                uuid::Uuid::new_v4()
            ));
        let _parent = guard(&path, true)?;
        OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&path)
            .map_err(|_| error("export_write"))?;
        let snapshot = Snapshot(path);
        let mut source = self.connect(true).await?;
        check_schema(&mut source).await?;
        sqlx::query("VACUUM INTO ?")
            .bind(snapshot.0.to_str().ok_or_else(|| error("export_write"))?)
            .execute(&mut source)
            .await?;
        source.close().await?;

        let _snapshot_guard = guard(&snapshot.0, false)?;
        let mut copy = SqliteConnection::connect_with(
            &SqliteConnectOptions::new()
                .filename(&snapshot.0)
                .read_only(true)
                .foreign_keys(true),
        )
        .await?;
        let inventory = snapshot_inventory(&mut copy).await?;
        copy.close().await?;
        Ok(PreparedBackup {
            snapshot,
            root: self.sources.clone(),
            fit: inventory.fit,
            plans: inventory.plans,
            required_receipts: inventory.required_receipts,
        })
    }
}

struct HashWriter<W> {
    writer: W,
    hasher: Sha256,
    bytes: u64,
}

impl<W: Write> Write for HashWriter<W> {
    fn write(&mut self, bytes: &[u8]) -> io::Result<usize> {
        let count = self.writer.write(bytes)?;
        self.hasher.update(&bytes[..count]);
        self.bytes += count as u64;
        Ok(count)
    }
    fn flush(&mut self) -> io::Result<()> {
        self.writer.flush()
    }
}

fn add_member<W: Write + Seek>(
    zip: &mut ZipWriter<W>,
    manifest: &mut Manifest,
    path: String,
    mut input: impl Read,
) -> Result<()> {
    zip.start_file(&path, SimpleFileOptions::default().large_file(true))
        .map_err(|_| error("export_write"))?;
    let mut writer = HashWriter {
        writer: zip,
        hasher: Sha256::new(),
        bytes: 0,
    };
    io::copy(&mut input, &mut writer).map_err(|_| error("export_write"))?;
    manifest.entries.push(Member {
        path,
        sha256: format!("{:x}", writer.hasher.finalize()),
        bytes: writer.bytes,
    });
    Ok(())
}

impl PreparedBackup {
    pub(crate) fn write(self, output: &mut File) -> Result<Manifest> {
        let mut zip = ZipWriter::new(output);
        let mut manifest = Manifest {
            format: "stride-plan-portable".into(),
            version: VERSION,
            entries: Vec::new(),
        };
        let _snapshot_guard = guard(&self.snapshot.0, false)?;
        add_member(
            &mut zip,
            &mut manifest,
            DATABASE.into(),
            File::open(&self.snapshot.0).map_err(|_| error("export_write"))?,
        )?;

        let fit = FitSourceStorage::new(self.root.clone());
        let mut hashes = self.fit;
        hashes.extend(
            fit.portable_fit_hashes()
                .map_err(|_| error("portable_source"))?,
        );
        let mut receipts = BTreeSet::new();
        for hash in &hashes {
            let bytes = fit.read(hash).map_err(|_| error("portable_source"))?;
            add_member(
                &mut zip,
                &mut manifest,
                format!("fit-sources/{}/{hash}.fit", &hash[..2]),
                bytes.as_slice(),
            )?;
            for id in fit
                .portable_receipt_ids(hash)
                .map_err(|_| error("portable_source"))?
            {
                receipts.insert((hash.clone(), id));
            }
        }
        if !self.required_receipts.is_subset(&receipts) {
            return Err(error("portable_source"));
        }
        for (hash, id) in receipts {
            let bytes = crate::fit_source_store::garmin_receipt_bytes(&id, &hash);
            add_member(
                &mut zip,
                &mut manifest,
                format!("fit-sources/{}/{hash}.garmin-{id}.json", &hash[..2]),
                bytes.as_slice(),
            )?;
        }
        let plan = FitSourceStorage::plan(self.root.clone());
        for hash in self.plans {
            let bytes = plan.read(&hash).map_err(|_| error("portable_source"))?;
            add_member(
                &mut zip,
                &mut manifest,
                format!("plan-sources/{}/{hash}.json", &hash[..2]),
                bytes.as_slice(),
            )?;
        }

        let json = serde_json::to_vec(&manifest).map_err(|_| error("export_write"))?;
        if json.len() as u64 > MANIFEST_LIMIT {
            return Err(error("export_write"));
        }
        zip.start_file(MANIFEST, SimpleFileOptions::default())
            .map_err(|_| error("export_write"))?;
        zip.write_all(&json).map_err(|_| error("export_write"))?;
        zip.finish().map_err(|_| error("export_write"))?;
        Ok(manifest)
    }
}

fn read_manifest(zip: &mut ZipArchive<impl Read + Seek>) -> Result<Manifest> {
    let mut raw = Vec::new();
    zip.by_name(MANIFEST)
        .map_err(|_| error("export_verify"))?
        .take(MANIFEST_LIMIT + 1)
        .read_to_end(&mut raw)
        .map_err(|_| error("export_verify"))?;
    if raw.len() as u64 > MANIFEST_LIMIT {
        return Err(error("export_verify"));
    }
    serde_json::from_slice(&raw).map_err(|_| error("export_verify"))
}

pub(crate) fn verify_archive(input: impl Read + Seek, expected: &Manifest) -> Result<()> {
    let mut zip = ZipArchive::new(input).map_err(|_| error("export_verify"))?;
    if zip.len() != expected.entries.len() + 1 {
        return Err(error("export_verify"));
    }
    let manifest = read_manifest(&mut zip)?;
    if manifest != *expected {
        return Err(error("export_verify"));
    }
    for entry in &manifest.entries {
        let member = zip
            .by_name(&entry.path)
            .map_err(|_| error("export_verify"))?;
        if member.size() != entry.bytes || !member.is_file() {
            return Err(error("export_verify"));
        }
        let mut sink = HashWriter {
            writer: io::sink(),
            hasher: Sha256::new(),
            bytes: 0,
        };
        io::copy(&mut member.take(entry.bytes.saturating_add(1)), &mut sink)
            .map_err(|_| error("export_verify"))?;
        if sink.bytes != entry.bytes || format!("{:x}", sink.hasher.finalize()) != entry.sha256 {
            return Err(error("export_verify"));
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    use std::io::Cursor;

    #[test]
    fn archive_verifier_checks_exact_manifest_and_member_bytes() {
        let mut sink = Cursor::new(Vec::new());
        let mut manifest = Manifest {
            format: "stride-plan-portable".into(),
            version: VERSION,
            entries: Vec::new(),
        };
        let mut zip = ZipWriter::new(&mut sink);
        add_member(
            &mut zip,
            &mut manifest,
            DATABASE.into(),
            &b"synthetic snapshot"[..],
        )
        .unwrap();
        zip.start_file(MANIFEST, SimpleFileOptions::default())
            .unwrap();
        serde_json::to_writer(&mut zip, &manifest).unwrap();
        zip.finish().unwrap();
        assert!(verify_archive(Cursor::new(sink.get_ref()), &manifest).is_ok());

        let mut changed = ZipWriter::new(Cursor::new(Vec::new()));
        changed
            .start_file(DATABASE, SimpleFileOptions::default())
            .unwrap();
        changed.write_all(b"modified snapshot!").unwrap();
        changed
            .start_file(MANIFEST, SimpleFileOptions::default())
            .unwrap();
        serde_json::to_writer(&mut changed, &manifest).unwrap();
        assert!(verify_archive(changed.finish().unwrap(), &manifest).is_err());
    }

    #[test]
    fn source_inventory_includes_historical_and_pending_provider_evidence() {
        let first = "a".repeat(64);
        let second = "b".repeat(64);
        let snapshot = json!({
            "schemaVersion": 7, "activities": [], "fitSources": [{ "sourceHash": first }],
            "logicalActivities": {
                "activities": [{ "versions": [{ "sources": [{ "kind": "manual", "sourceId": "manual" }] }] }],
                "pending": [{ "command": { "sources": [
                    { "kind": "garmin", "providerId": "123", "sourceHash": first, "relatedSourceHashes": [first, second] }
                ] } }]
            }
        });
        let (fit, receipts) = references(&snapshot).unwrap();
        assert_eq!(fit, [first.clone(), second.clone()].into_iter().collect());
        assert_eq!(
            receipts,
            [(first, "123".into()), (second, "123".into())]
                .into_iter()
                .collect()
        );
    }
}
