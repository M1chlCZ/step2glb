import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import {
  buildSource,
  embedTextures,
  inspectSource,
  normalizeMappings,
} from "../src/step2glb.mjs";

const cli = fileURLToPath(new URL("../src/cli.mjs", import.meta.url));
const fixture = fileURLToPath(new URL("./fixtures/two-tetrahedra.step", import.meta.url));
const fixtureBytes = readFileSync(fixture);
const fixtureHash = createHash("sha256").update(fixtureBytes).digest("hex");

const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

function glbDocument(bytes) {
  return JSON.parse(bytes.toString("utf8", 20, 20 + bytes.readUInt32LE(12)));
}

function run(args) {
  return spawnSync(process.execPath, [cli, ...args], {
    encoding: "utf8",
    timeout: 120_000,
    maxBuffer: 4 << 20,
  });
}

async function source() {
  return inspectSource(fixtureBytes, fixtureHash);
}

test("normalizeMappings accepts a relative texture path", () => {
  const mappings = normalizeMappings([{
    occurrence_id: "occ_a",
    texture_path: "textures/wood.png",
  }], new Set(["occ_a"]));
  assert.equal(mappings.get("occ_a").texture_path, "textures/wood.png");
});

test("normalizeMappings rejects unsafe texture paths and formats", () => {
  const accept = (texturePath) => normalizeMappings([{
    occurrence_id: "occ_a",
    texture_path: texturePath,
  }], new Set(["occ_a"]));
  assert.throws(() => accept("../secret.png"), /texture directory/);
  assert.throws(() => accept("a/../../secret.png"), /texture directory/);
  assert.throws(() => accept("/etc/secret.png"), /texture directory/);
  assert.throws(() => accept("textures\\wood.png"), /texture directory/);
  assert.throws(() => accept("textures/wood.gif"), /unsupported texture format/);
  assert.throws(() => accept(""), /invalid texture path/);
});

test("buildSource embeds a texture and generates box texture coordinates", async () => {
  const inspected = await source();
  const part = inspected.inspection.occurrences.find(({ node_kind: kind }) => kind === "part");
  const directory = mkdtempSync(join(tmpdir(), "step2glb-texture-"));
  writeFileSync(join(directory, "wood.png"), PNG);

  const bytes = await buildSource(inspected, [{
    occurrence_id: part.id,
    display_name: "Body",
    texture_path: "wood.png",
  }], { textureDir: directory });

  assert.ok(bytes.includes(PNG), "the PNG bytes are embedded");
  const document = glbDocument(bytes);
  assert.equal(document.images.length, 1);
  assert.equal(document.images[0].mimeType, "image/png");
  assert.equal(document.textures.length, 1);
  const textured = document.materials.filter(
    (material) => material.pbrMetallicRoughness?.baseColorTexture,
  );
  assert.equal(textured.length, 1);
  assert.deepEqual(textured[0].pbrMetallicRoughness.baseColorFactor ?? [1, 1, 1, 1], [1, 1, 1, 1]);
  const uvPrimitives = document.meshes.flatMap((mesh) => mesh.primitives)
    .filter((primitive) => primitive.attributes.TEXCOORD_0 !== undefined);
  assert.ok(uvPrimitives.length >= 1);
  const uvAccessor = document.accessors[uvPrimitives[0].attributes.TEXCOORD_0];
  assert.equal(uvAccessor.type, "VEC2");
  assert.equal(uvAccessor.componentType, 5126);
});

test("one texture file is shared by two occurrences", async () => {
  const inspected = await source();
  const parts = inspected.inspection.occurrences.filter(({ node_kind: kind }) => kind === "part");
  const directory = mkdtempSync(join(tmpdir(), "step2glb-texture-"));
  writeFileSync(join(directory, "wood.png"), PNG);

  const bytes = await buildSource(inspected, parts.map((part) => ({
    occurrence_id: part.id,
    texture_path: "wood.png",
  })), { textureDir: directory });

  const document = glbDocument(bytes);
  assert.equal(document.images.length, 1);
  assert.equal(document.textures.length, 1);
  const textured = document.materials.filter(
    (material) => material.pbrMetallicRoughness?.baseColorTexture,
  );
  assert.equal(textured.length, parts.length);
});

test("the same inputs produce the same textured bytes", async () => {
  const inspected = await source();
  const part = inspected.inspection.occurrences.find(({ node_kind: kind }) => kind === "part");
  const directory = mkdtempSync(join(tmpdir(), "step2glb-texture-"));
  writeFileSync(join(directory, "wood.png"), PNG);
  const mappings = [{ occurrence_id: part.id, texture_path: "wood.png" }];

  const first = await buildSource(inspected, mappings, { textureDir: directory });
  const second = await buildSource(inspected, mappings, { textureDir: directory });
  assert.deepEqual(first, second);
});

test("a missing or undecodable texture is rejected", async () => {
  const inspected = await source();
  const part = inspected.inspection.occurrences.find(({ node_kind: kind }) => kind === "part");
  const directory = mkdtempSync(join(tmpdir(), "step2glb-texture-"));
  writeFileSync(join(directory, "notes.png"), "not an image");

  await assert.rejects(
    () => buildSource(inspected, [{ occurrence_id: part.id, texture_path: "missing.png" }], { textureDir: directory }),
    /texture not found/,
  );
  await assert.rejects(
    () => buildSource(inspected, [{ occurrence_id: part.id, texture_path: "notes.png" }], { textureDir: directory }),
    /unsupported texture image/,
  );
  await assert.rejects(
    () => buildSource(inspected, [{ occurrence_id: part.id, texture_path: "wood.png" }]),
    /textureDir is required/,
  );
});

test("embedTextures returns the input unchanged without texture mappings", async () => {
  const inspected = await source();
  const part = inspected.inspection.occurrences.find(({ node_kind: kind }) => kind === "part");
  const bytes = await buildSource(inspected, [{ occurrence_id: part.id, semantic_role: "body" }]);
  const mappings = normalizeMappings(
    [{ occurrence_id: part.id, semantic_role: "body" }],
    new Set(inspected.inspection.occurrences.map(({ id }) => id)),
  );
  assert.equal(await embedTextures(bytes, mappings), bytes);
});

test("the CLI reads textures from --texture-dir", () => {
  const directory = mkdtempSync(join(tmpdir(), "step2glb-texture-"));
  const textures = mkdtempSync(join(tmpdir(), "step2glb-textures-"));
  writeFileSync(join(textures, "wood.png"), PNG);
  const manifest = JSON.parse(run(["inspect", fixture]).stdout);
  const part = manifest.occurrences.find(({ node_kind: kind }) => kind === "part");
  const mapping = join(directory, "mapping.json");
  writeFileSync(mapping, JSON.stringify([{ occurrence_id: part.id, texture_path: "wood.png" }]));

  const output = join(directory, "textured.glb");
  const result = run(["build", fixture, "--out", output, "--mapping", mapping, "--texture-dir", textures]);
  assert.equal(result.status, 0, result.stderr);
  const document = glbDocument(readFileSync(output));
  assert.equal(document.images.length, 1);

  const missing = run(["build", fixture, "--out", join(directory, "plain.glb"), "--mapping", mapping]);
  assert.equal(missing.status, 2);
  assert.match(missing.stderr, /--texture-dir/);
});
