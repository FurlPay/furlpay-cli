const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const eventLog = require("../lib/eventLog");

function tmpFile() {
  return path.join(fs.mkdtempSync(path.join(os.tmpdir(), "furlpay-events-")), "events.jsonl");
}

test("record then list returns most recent first", () => {
  const file = tmpFile();
  eventLog.record({ id: "evt_1", type: "deposit.settled", status: 200 }, file);
  eventLog.record({ id: "evt_2", type: "kyc.approved", status: 500 }, file);
  const entries = eventLog.list(20, file);
  assert.deepEqual(entries.map((e) => e.id), ["evt_2", "evt_1"]);
});

test("find by id, --last and --failed", () => {
  const file = tmpFile();
  eventLog.record({ id: "evt_1", status: 500 }, file);
  eventLog.record({ id: "evt_2", status: 200 }, file);
  assert.equal(eventLog.find("evt_1", file).id, "evt_1");
  assert.equal(eventLog.find("--last", file).id, "evt_2");
  assert.equal(eventLog.find("--failed", file).id, "evt_1");
  assert.equal(eventLog.find("evt_missing", file), null);
});

test("missing log reads as empty", () => {
  assert.deepEqual(eventLog.list(20, tmpFile()), []);
  assert.equal(eventLog.find("--last", tmpFile()), null);
});
