"use strict";
// Unit tests for lib/output.js — the single rendering path every listing
// command goes through (--output json|csv|table, --quiet). Table/CSV cells
// carry API/counterparty strings, so the terminal-injection and spreadsheet
// formula-injection guards are pinned here, not just the happy-path shapes.

const test = require("node:test");
const assert = require("node:assert/strict");
const {
  money, pct, table, csv, render, renderObject,
  lineChart, sparkline, spinner, visibleLength, pad,
} = require("../lib/output");

const strip = (s) => String(s).replace(/\x1b\[[0-9;]*m/g, "");

function capture(fn) {
  const lines = [];
  const orig = console.log;
  console.log = (...args) => lines.push(args.join(" "));
  try { fn(); } finally { console.log = orig; }
  return lines;
}

const COLS = [
  { key: "name", label: "Name" },
  { key: "amount", label: "Amount", align: "right" },
];
const ROWS = [
  { name: "alpha", amount: 12.5 },
  { name: "b", amount: null },
];

test("money formats with grouping, two decimals, custom currency", () => {
  assert.equal(money(1234.5), "$1,234.50");
  assert.equal(money(0), "$0.00");
  assert.equal(money(-3), "$-3.00");
  assert.equal(money(10, "€"), "€10.00");
  assert.equal(money("7.1"), "$7.10");
});

test("money passes non-finite values through untouched", () => {
  assert.equal(money("n/a"), "n/a");
  assert.equal(money(undefined), "undefined");
  assert.equal(money(Infinity), "Infinity");
});

test("pct signs positives and always shows two decimals", () => {
  assert.equal(strip(pct(2.5)), "+2.50%");
  assert.equal(strip(pct(-1.234)), "-1.23%");
  assert.equal(strip(pct(0)), "+0.00%");
  assert.equal(pct("x"), "x");
});

test("visibleLength ignores ANSI styling", () => {
  assert.equal(visibleLength("abc"), 3);
  assert.equal(visibleLength("\x1b[31mabc\x1b[0m"), 3);
  assert.equal(visibleLength(""), 0);
});

test("pad aligns left and right, never truncates", () => {
  assert.equal(pad("ab", 5), "ab   ");
  assert.equal(pad("ab", 5, "right"), "   ab");
  assert.equal(pad("abcdef", 3), "abcdef");
});

test("table renders a boxed grid with aligned columns", () => {
  const out = strip(table(ROWS, COLS)).split("\n");
  assert.equal(out.length, 6); // top, header, rule, 2 rows, bottom
  assert.match(out[0], /^┌─+┬─+┐$/);
  assert.match(out[5], /^└─+┴─+┘$/);
  assert.ok(out[1].includes("Name"));
  assert.ok(out[3].includes("alpha"));
  assert.ok(out[3].includes("12.5"));
  // null renders as an em dash, not "null"
  assert.ok(out[4].includes("—"));
  assert.ok(!out[4].includes("null"));
  // every line has identical visible width
  const widths = new Set(out.map((l) => l.length));
  assert.equal(widths.size, 1);
});

test("table right-aligns numeric columns", () => {
  const out = strip(table([{ name: "x", amount: 1 }, { name: "y", amount: 1000 }], COLS));
  assert.ok(out.includes("   1 │"));
  assert.ok(out.includes("1000 │"));
});

test("table applies column formatters to the sanitized value", () => {
  const cols = [{ key: "amount", label: "Amount", format: (v) => `$${v}` }];
  const out = strip(table([{ amount: 5 }], cols));
  assert.ok(out.includes("$5"));
});

test("table strips terminal escape sequences from cell data", () => {
  const evil = "\x1b]8;;http://evil.example\x07click\x1b]8;;\x07";
  const out = table([{ name: evil, amount: 1 }], COLS);
  assert.ok(!out.includes("evil.example"));
  assert.ok(!out.includes("\x1b]"));
});

test("table with no rows still renders header and borders", () => {
  const out = strip(table([], COLS)).split("\n");
  assert.equal(out.length, 4);
  assert.ok(out[1].includes("Name"));
});

test("csv emits header plus raw values", () => {
  assert.equal(csv(ROWS, COLS), "Name,Amount\nalpha,12.5\nb,");
});

test("csv quotes commas, quotes and newlines", () => {
  const rows = [{ name: 'a,"b"\nc', amount: 1 }];
  assert.equal(csv(rows, COLS), 'Name,Amount\n"a,""b""\nc",1');
});

test("csv neutralizes spreadsheet formula injection", () => {
  for (const payload of ["=2+5", "+2+5", "-2+5", "@SUM(A1)", "\t=2+5"]) {
    const out = csv([{ name: payload, amount: 1 }], COLS).split("\n")[1];
    assert.ok(out.startsWith("'") || out.startsWith('"\''),
      `payload ${JSON.stringify(payload)} must be apostrophe-prefixed, got ${out}`);
  }
});

test("csv strips ANSI codes from formatted values", () => {
  const cols = [{ key: "name", label: "Name", format: () => "\x1b[31mred\x1b[0m" }];
  assert.equal(csv([{ name: "x" }], cols), "Name\nred");
});

test("render --quiet prints one raw field per line", () => {
  const lines = capture(() => render(ROWS, COLS, { quiet: true }, "name"));
  assert.deepEqual(lines, ["alpha", "b"]);
});

test("render json emits raw rows, no formatting", () => {
  const lines = capture(() => render(ROWS, COLS, { output: "json" }, "name"));
  assert.deepEqual(JSON.parse(lines.join("\n")), ROWS);
  const viaFlag = capture(() => render(ROWS, COLS, { json: true }, "name"));
  assert.deepEqual(JSON.parse(viaFlag.join("\n")), ROWS);
});

test("render csv ignores formatters so scripts get raw values", () => {
  const cols = [{ key: "amount", label: "Amount", format: (v) => `$${v}` }];
  const lines = capture(() => render([{ amount: 5 }], cols, { output: "csv" }, "amount"));
  assert.equal(lines.join("\n"), "Amount\n5");
});

test("render table mode and empty state", () => {
  const lines = capture(() => render(ROWS, COLS, {}, "name"));
  assert.ok(strip(lines.join("\n")).includes("alpha"));
  const empty = capture(() => render([], COLS, {}, "name"));
  assert.equal(strip(empty.join("\n")), "(no results)");
});

test("renderObject only handles JSON mode", () => {
  const lines = capture(() => {
    assert.equal(renderObject({ a: 1 }, { json: true }), true);
  });
  assert.deepEqual(JSON.parse(lines.join("\n")), { a: 1 });
  assert.equal(renderObject({ a: 1 }, {}), false);
});

test("sparkline maps min to low block and max to full block", () => {
  assert.equal(sparkline([]), "");
  assert.equal(sparkline([1, 2, 3, 4, 5, 6, 7, 8]), "▁▂▃▄▅▆▇█");
  assert.equal(sparkline([5, 5, 5]), "▁▁▁");
  assert.equal(sparkline([8, 1]), "█▁");
});

test("lineChart renders height rows with axis labels", () => {
  assert.equal(lineChart([]), "");
  const chart = strip(lineChart([1, 2, 3], { height: 4 })).split("\n");
  assert.equal(chart.length, 4);
  assert.ok(chart.every((row) => row.includes("┤")));
  assert.ok(chart[0].includes("3.00"));
  assert.ok(chart[3].includes("1.00"));
  assert.ok(chart.join("\n").includes("●"));
});

test("spinner is a no-op without a TTY", () => {
  const s = spinner("working");
  assert.equal(typeof s.stop, "function");
  s.stop();
});
