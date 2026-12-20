import { test } from "node:test";
import assert from "node:assert/strict";
import { createDriveFile, isSameData, mergeData, normalizeTombstones, parseDriveFile } from "./sync.js";

const rec = (id, updatedAt, name = id) => ({ id, name, updatedAt });

test("レコードは updatedAt が新しい方を採用する", () => {
  const { records } = mergeData(
    [rec("a", "2026-01-02T00:00:00.000Z", "local")],
    [],
    [rec("a", "2026-01-01T00:00:00.000Z", "remote"), rec("b", "2026-01-01T00:00:00.000Z")],
    []
  );
  assert.equal(records.length, 2);
  assert.equal(records.find(r => r.id === "a").name, "local");
});

test("トゥームストーンが古いレコードを削除する（他端末からの復活防止）", () => {
  const { records, tombstones } = mergeData(
    [],
    [{ id: "a", deletedAt: "2026-01-03T00:00:00.000Z" }],
    [rec("a", "2026-01-01T00:00:00.000Z")],
    []
  );
  assert.equal(records.length, 0);
  assert.equal(tombstones.length, 1);
});

test("削除より新しいレコードは残る（再インポート等）", () => {
  const { records } = mergeData(
    [rec("a", "2026-01-04T00:00:00.000Z")],
    [],
    [],
    [{ id: "a", deletedAt: "2026-01-03T00:00:00.000Z" }]
  );
  assert.equal(records.length, 1);
});

test("deletedAt と updatedAt が同時刻なら削除が勝つ", () => {
  const { records } = mergeData(
    [rec("a", "2026-01-03T00:00:00.000Z")],
    [{ id: "a", deletedAt: "2026-01-03T00:00:00.000Z" }],
    [],
    []
  );
  assert.equal(records.length, 0);
});

test("トゥームストーンは id ごとに新しい方へ集約される", () => {
  const result = normalizeTombstones([
    { id: "a", deletedAt: "2026-01-01T00:00:00.000Z" },
    { id: "a", deletedAt: "2026-01-02T00:00:00.000Z" },
    { id: "", deletedAt: "2026-01-02T00:00:00.000Z" },
    { id: "b", deletedAt: "not-a-date" },
    null
  ]);
  assert.deepEqual(result, [{ id: "a", deletedAt: "2026-01-02T00:00:00.000Z" }]);
});

test("Driveファイルの生成と解析（旧形式の配列も可）", () => {
  const file = createDriveFile([rec("a", "2026-01-01T00:00:00.000Z")], [{ id: "b", deletedAt: "2026-01-02T00:00:00.000Z" }], "2026-01-03T00:00:00.000Z");
  assert.equal(file.version, 1);
  const parsed = parseDriveFile(file);
  assert.equal(parsed.records.length, 1);
  assert.equal(parsed.tombstones.length, 1);
  assert.deepEqual(parseDriveFile([rec("x", "2026-01-01T00:00:00.000Z")]).tombstones, []);
  assert.throws(() => parseDriveFile({ version: 99, records: [] }));
});

test("isSameData はバージョン一致で書き戻し不要と判定する", () => {
  const records = [rec("a", "2026-01-01T00:00:00.000Z")];
  const tombstones = [{ id: "b", deletedAt: "2026-01-02T00:00:00.000Z" }];
  assert.equal(isSameData(records, tombstones, records, tombstones), true);
  assert.equal(isSameData(records, tombstones, [rec("a", "2026-01-05T00:00:00.000Z")], tombstones), false);
  assert.equal(isSameData(records, [], records, tombstones), false);
});
