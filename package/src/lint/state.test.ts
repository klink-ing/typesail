import { createHash } from "node:crypto";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { afterEach, assert, beforeEach, test, vi } from "vitest";
import type { Manifest } from "../manifest";
import { stateFor } from "./state";

const dir = fileURLToPath(new URL("../../tests/.tmp/lint-state/", import.meta.url));
const manifest = (m: Partial<Manifest> = {}): Manifest => ({
  format: 1,
  styles: ["type-body"],
  elements: [],
  mods: [],
  rich: [],
  boundaries: [],
  legacy: {},
  reset: [],
  ...m,
});
const write = (name: string, m: object) => writeFileSync(dir + name, JSON.stringify(m));
const settings = (file: string) => ({ typesail: { manifest: file } });
const hash = (s: string) => createHash("sha256").update(s).digest("hex").slice(0, 16);

beforeEach(() => {
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
});
afterEach(() => vi.restoreAllMocks());

test("settings must name a manifest that exists, in the format this lint reads", () => {
  assert.throws(() => stateFor({}, dir), /set settings.typesail.manifest/);
  assert.throws(() => stateFor(settings("missing.json"), dir), /no manifest at .*missing\.json/);
  write("old.json", manifest({ format: 0 }));
  assert.throws(
    () => stateFor(settings("old.json"), dir),
    /manifest format 0, and this lint reads format 1/,
  );
  write("ok.json", manifest());
  assert.throws(
    () => stateFor({ typesail: { manifest: "ok.json", callees: "cn" } }, dir),
    /settings.typesail.callees must be a list/,
  );
});

test("warns once when the Tailwind CSS changed since generate", () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  writeFileSync(`${dir}app.css`, "@import 'tailwindcss';");
  const tailwind = { classes: {}, removed: [] };
  write(
    "fresh.json",
    manifest({ tailwind: { ...tailwind, files: { "app.css": hash("@import 'tailwindcss';") } } }),
  );
  stateFor(settings("fresh.json"), dir);
  assert.equal(warn.mock.calls.length, 0);

  write(
    "stale.json",
    manifest({ tailwind: { ...tailwind, files: { "app.css": "0", "gone.css": "0" } } }),
  );
  stateFor(settings("stale.json"), dir);
  stateFor(settings("stale.json"), dir);
  assert.equal(warn.mock.calls.length, 1);
  assert.match(
    String(warn.mock.calls[0]![0]),
    /app\.css, gone\.css changed since typesail generate wrote stale\.json/,
  );
});

test("rereads the manifest when it changes, so an editor's lint server stays current", () => {
  write("m.json", manifest());
  const first = stateFor(settings("m.json"), dir);
  assert.equal(stateFor(settings("m.json"), dir), first);
  write("m.json", manifest({ styles: ["type-body", "type-title"] }));
  assert.isTrue(stateFor(settings("m.json"), dir).styles.has("type-title"));
});

test("derives which tags and classes set each type property", () => {
  write(
    "m.json",
    manifest({
      elements: [
        {
          name: "em",
          tags: ["i", "em"],
          class: "type-mod-em",
          properties: ["font-style", "color"],
        },
        { name: "code", tags: ["code:not(pre *)"], class: null, properties: ["font-family"] },
      ],
      mods: [
        {
          class: "type-mod-link",
          properties: ["&:hover text-decoration-color"],
          parentRelativeSize: [],
        },
      ],
    }),
  );
  const s = stateFor(settings("m.json"), dir);
  assert.deepEqual(s.setters.get("font-style"), ["<i>", "<em>", "type-mod-em"]);
  assert.deepEqual(s.setters.get("font-family"), ["<code>"]);
  assert.isFalse(s.setters.has("color"));
  assert.isTrue(s.ownsDecoration);
});
