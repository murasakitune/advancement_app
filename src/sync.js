// レコード単位マージとトゥームストーン（削除記録）の純粋ロジック。
// Driveファイル形式: { version: 1, updatedAt, records: [...], tombstones: [{ id, deletedAt }] }

export function normalizeTombstones(value) {
  if (!Array.isArray(value)) return [];
  const byId = new Map();
  for (const item of value) {
    if (!item || typeof item !== "object") continue;
    const id = typeof item.id === "string" ? item.id : "";
    const deletedAt = validIso(item.deletedAt);
    if (!id || !deletedAt) continue;
    const current = byId.get(id);
    if (!current || Date.parse(deletedAt) > Date.parse(current.deletedAt)) {
      byId.set(id, { id, deletedAt });
    }
  }
  return [...byId.values()];
}

export function parseDriveFile(data) {
  // 旧形式（レコード配列そのもの）も受け付ける。
  if (Array.isArray(data)) return { records: data, tombstones: [] };
  if (!data || typeof data !== "object") throw new Error("Drive上のデータ形式が正しくありません。");
  if (data.version !== 1) throw new Error(`未対応のデータバージョンです: ${String(data.version)}`);
  if (!Array.isArray(data.records)) throw new Error("Drive上のrecordsが配列ではありません。");
  return { records: data.records, tombstones: normalizeTombstones(data.tombstones) };
}

export function createDriveFile(records, tombstones, updatedAt = new Date().toISOString()) {
  return { version: 1, updatedAt, records, tombstones: normalizeTombstones(tombstones) };
}

// ローカルとリモートをマージする。
// - レコードは id ごとに updatedAt が新しい方を採用（同時刻ならローカル優先）。
// - トゥームストーンは id ごとに deletedAt が新しい方を採用。
// - deletedAt >= レコードの updatedAt なら削除を適用し、レコードを落とす。
// - レコードの方が新しければレコードを残す（削除後に復活・再インポートされた場合）。
//   その場合もトゥームストーン自体は保持し、他端末の古いレコードを抑止し続ける。
export function mergeData(localRecords, localTombstones, remoteRecords, remoteTombstones) {
  const tombstones = normalizeTombstones([...(remoteTombstones ?? []), ...(localTombstones ?? [])]);
  const tombstoneById = new Map(tombstones.map(item => [item.id, item]));

  const byId = new Map();
  for (const record of [...(remoteRecords ?? []), ...(localRecords ?? [])]) {
    if (!record || typeof record.id !== "string" || !record.id) continue;
    const current = byId.get(record.id);
    if (!current || timestamp(record.updatedAt) >= timestamp(current.updatedAt)) {
      byId.set(record.id, record);
    }
  }

  const records = [...byId.values()].filter(record => {
    const tombstone = tombstoneById.get(record.id);
    return !tombstone || timestamp(record.updatedAt) > Date.parse(tombstone.deletedAt);
  });

  return { records, tombstones };
}

// マージ結果がリモートと実質同じか（書き戻し要否の判定）。
export function isSameData(leftRecords, leftTombstones, rightRecords, rightTombstones) {
  return sameVersions(leftRecords, rightRecords, "updatedAt")
    && sameVersions(normalizeTombstones(leftTombstones), normalizeTombstones(rightTombstones), "deletedAt");
}

function sameVersions(left, right, field) {
  if (left.length !== right.length) return false;
  const rightById = new Map(right.map(item => [item.id, item[field]]));
  return left.every(item => rightById.get(item.id) === item[field]);
}

function validIso(value) {
  if (typeof value !== "string") return null;
  const time = Date.parse(value);
  return Number.isNaN(time) ? null : new Date(time).toISOString();
}

function timestamp(value) {
  const time = Date.parse(value ?? "");
  return Number.isNaN(time) ? 0 : time;
}
