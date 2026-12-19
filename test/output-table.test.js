"use strict";
// Pins the table renderer's cell mapping: a cell renders the row's own value,
// a missing or null value renders an em dash, and ANSI styling added by a
// formatter does not inflate the column width.
const test = require("node:test");
const assert = require("node:assert");
const { table, pad, visibleLength } = require("../lib/output");

const COLS = [
  { key: "name", label: "NAME" },
  { key: "amount", label: "AMOUNT", align: "right" },
];

test("table: renders the row's values", () => {
  const out = table([{ name: "alice", amount: "10.00" }], COLS);
  assert.match(out, /alice/);
  assert.match(out, /10\.00/);
  assert.doesNotMatch(out, /—/, "a present value must never render as the empty placeholder");
});

test("table: missing and null values render an em dash", () => {
  const out = table([{ name: "bob" }, { name: "carol", amount: null }], COLS);
  const dashes = out.split("\n").filter((line) => line.includes("—"));
  assert.strictEqual(dashes.length, 2);
  assert.match(out, /bob/);
});

test("table: ANSI styling from a formatter does not change the geometry", () => {
  const plain = table([{ name: "alice", amount: "1.00" }], COLS);
  const styled = table(
    [{ name: "alice", amount: "1.00" }],
    [
      { key: "name", label: "NAME" },
      { key: "amount", label: "AMOUNT", align: "right", format: (v) => `\x1b[32m${v}\x1b[0m` },
    ]
  );
  const width = (s) => s.split("\n").map((line) => visibleLength(line));
  assert.deepStrictEqual(width(styled), width(plain));
});

test("table: right-aligned cells pad on the left, left-aligned on the right", () => {
  assert.strictEqual(pad("7", 4, "right"), "   7");
  assert.strictEqual(pad("7", 4, "left"), "7   ");
  assert.strictEqual(pad("toolong", 4), "toolong", "never truncates");
});
