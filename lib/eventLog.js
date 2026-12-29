"use strict";
const fs = require("node:fs");
const path = require("node:path");
const { CONFIG_DIR } = require("./util");

// Every event `listen` forwards (and every `trigger` delivery) is recorded
// here, one JSON object per line, so a handler that 500s during development
// does not lose the event: `events list` shows what was delivered and
// `events replay` re-delivers it with a fresh signature.
const LOG_PATH = path.join(CONFIG_DIR, "events.jsonl");

function record(entry, file = LOG_PATH) {
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  fs.appendFileSync(file, JSON.stringify(entry) + "\n", { mode: 0o600 });
}

function readAll(file = LOG_PATH) {
  let raw;
  try {
    raw = fs.readFileSync(file, "utf8");
  } catch (e) {
    if (e.code === "ENOENT") return [];
    throw e;
  }
  return raw
    .split("\n")
    .filter(Boolean)
    .map((line) => {
      try {
        return JSON.parse(line);
      } catch {
        return null;
      }
    })
    .filter(Boolean);
}

/** Most recent deliveries first. */
function list(limit = 20, file = LOG_PATH) {
  return readAll(file).slice(-limit).reverse();
}

/**
 * Pick the entry to replay: an explicit id, the last delivery, or the
 * most recent failed one (non-2xx status or a transport error).
 */
function find(selector, file = LOG_PATH) {
  const entries = readAll(file);
  if (selector === "--last") return entries.at(-1) || null;
  if (selector === "--failed") {
    return (
      [...entries].reverse().find((e) => e.error || !(e.status >= 200 && e.status < 300)) || null
    );
  }
  return entries.find((e) => e.id === selector) || null;
}

module.exports = { LOG_PATH, record, readAll, list, find };
