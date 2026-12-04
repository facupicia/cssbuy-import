import { test } from "node:test";
import assert from "node:assert/strict";
import { catalogId, catalogText, catalogRange, CATALOG_TOKEN } from "../src/lib/wholesale";
test("catálogo: rechaza entradas inválidas y conserva texto literal", () => {
  assert.throws(() => catalogText(" ", 100, true));
  assert.throws(() => catalogText("x".repeat(101), 100));
  assert.throws(() => catalogText(123, 100));
  assert.throws(() => catalogId("../../../etc/passwd"));
  assert.throws(() => catalogId("a".repeat(36)));
  assert.equal(catalogText("  <script>modelo</script>  ", 100), "<script>modelo</script>");
  assert.ok(!CATALOG_TOKEN.test("short"));
  assert.ok(CATALOG_TOKEN.test("ab".repeat(24)));
});
test("video: rangos parciales, sufijos y límites inválidos", () => {
  assert.deepEqual(catalogRange(null, 100), { start: 0, end: 99, status: 200 });
  assert.deepEqual(catalogRange("bytes=20-30", 100), { start: 20, end: 30, status: 206 });
  assert.deepEqual(catalogRange("bytes=90-", 100), { start: 90, end: 99, status: 206 });
  assert.deepEqual(catalogRange("bytes=-15", 100), { start: 85, end: 99, status: 206 });
  assert.deepEqual(catalogRange("bytes=80-200", 100), { start: 80, end: 99, status: 206 });
  for (const input of ["bytes=100-", "bytes=20-10", "bytes=-0", "bytes=-", "bytes=0-5,10-15", "bytes=99999999999999999999-", "invalid"]) assert.equal(catalogRange(input, 100), null, input);
});
