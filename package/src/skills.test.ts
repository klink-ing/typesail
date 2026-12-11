/**
 * typesail's agent skills, each in `skills/<name>/SKILL.md`. Each skill works installed
 * alone, so a step several of them use is repeated in each one, between
 * `<!-- shared:<block> -->` and `<!-- /shared:<block> -->`. These tests fail when two
 * copies of a block differ, and when a skill links a heading that isn't there.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { assert, test } from "vitest";

const root = path.resolve(import.meta.dirname, "../..");
const skillsDir = path.join(root, "skills");
const readme = readFileSync(path.join(root, "README.md"), "utf8");

interface Skill {
  /** Its folder. */
  name: string;
  text: string;
}

const skills: Skill[] = readdirSync(skillsDir, { withFileTypes: true })
  .filter((d) => d.isDirectory() && existsSync(path.join(skillsDir, d.name, "SKILL.md")))
  .map((d) => ({
    name: d.name,
    text: readFileSync(path.join(skillsDir, d.name, "SKILL.md"), "utf8"),
  }));

/** A skill's shared blocks, by name. Throws on markers that don't pair up. */
function sharedBlocks(skill: Skill): Map<string, string> {
  const out = new Map<string, string>();
  let open: { name: string; from: number } | undefined;
  for (const m of skill.text.matchAll(/<!-- (\/?)shared:([\w-]+) -->/g)) {
    const [marker, close, name] = m as unknown as [string, string, string];
    const where = `skills/${skill.name}/SKILL.md`;
    if (!close) {
      if (open) throw new Error(`${where}: shared:${name} opens inside shared:${open.name}`);
      if (out.has(name)) throw new Error(`${where}: shared:${name} appears twice`);
      open = { name, from: m.index + marker.length };
    } else {
      if (open?.name !== name) {
        throw new Error(
          `${where}: /shared:${name} closes ${open ? `shared:${open.name}` : "no block"}`,
        );
      }
      out.set(name, skill.text.slice(open.from, m.index));
      open = undefined;
    }
  }
  if (open) throw new Error(`skills/${skill.name}/SKILL.md: shared:${open.name} never closes`);
  return out;
}

/** The anchors GitHub gives a piece of Markdown's headings. */
function anchors(md: string): Set<string> {
  const out = new Set<string>();
  const seen = new Map<string, number>();
  let fenced = false;
  for (const line of md.split("\n")) {
    if (line.startsWith("```")) fenced = !fenced;
    const heading = !fenced && /^#{1,6} (.+)$/.exec(line)?.[1];
    if (!heading) continue;
    const slug = heading
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s_-]/gu, "")
      .replace(/\s/g, "-");
    const n = seen.get(slug) ?? 0;
    seen.set(slug, n + 1);
    out.add(n ? `${slug}-${n}` : slug);
  }
  return out;
}

test("each shared block is the same in every skill that carries it", () => {
  const copies = new Map<string, { skill: string; body: string }[]>();
  for (const skill of skills) {
    for (const [name, body] of sharedBlocks(skill)) {
      copies.set(name, [...(copies.get(name) ?? []), { skill: skill.name, body }]);
    }
  }
  assert.isNotEmpty(copies, "no skill has a shared block");
  for (const [name, [first, ...rest]] of copies) {
    assert.isNotEmpty(rest, `shared:${name} is only in ${first!.skill}, so nothing checks it`);
    const want = first!.body.split("\n");
    for (const { skill, body } of rest) {
      const got = body.split("\n");
      const i = want.findIndex((l, j) => l !== got[j]);
      const line = i === -1 ? want.length : i;
      assert.strictEqual(
        got[line],
        want[line],
        `shared:${name} in ${skill} differs from ${first!.skill}'s at its line ${line + 1}`,
      );
    }
  }
});

test("each link into the README names one of its headings", () => {
  // `#readme` is GitHub's anchor for the README as a whole.
  const headings = new Set([...anchors(readme), "readme"]);
  for (const skill of skills) {
    for (const [, anchor] of skill.text.matchAll(
      /\(https:\/\/github\.com\/klink-ing\/typesail#([^)]+)\)/g,
    )) {
      assert.isTrue(
        headings.has(anchor!),
        `${skill.name} links README#${anchor}, which isn't a heading`,
      );
    }
  }
});

test("each link to a heading in the same skill names one it has", () => {
  for (const skill of skills) {
    const headings = anchors(skill.text);
    for (const [, anchor] of skill.text.matchAll(/\]\(#([^)]+)\)/g)) {
      assert.isTrue(headings.has(anchor!), `${skill.name} links #${anchor}, which isn't a heading`);
    }
  }
});
