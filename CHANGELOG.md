# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.4.0] - 2026-12-17

### Added

- `check <mapping.json> [--textures <dir>]` validates the mapping field
  contract, occurrence IDs, duplicates, texture paths, formats and file sizes
  without exporting a GLB. It prints a JSON report on stdout and exits with
  code 1 when the mapping has errors.
- `checkMapping(mapping, options)` and `buildManifest(result)` for library
  users. `checkMapping` returns `{ valid, errors, warnings }` and reports
  invalid input instead of throwing.
- `--manifest <file>` for `build` and `batch` writes `{ source, output, bytes,
  meshes, materials, textures }` per converted GLB. Existing output stays
  unchanged when the flag is absent.

## [0.3.0] - 2026-12-01

### Added

- `texture_path` mapping field and `--texture-dir` flag to embed a base color
  texture per occurrence into the GLB.
- Box projected `TEXCOORD_0` generation for STEP meshes, which carry no UVs.
  Existing texture coordinates are kept, and occurrences that share a texture
  file share one embedded image.
- PNG, JPEG and WebP textures up to 8 MiB; paths must stay inside the texture
  directory.

## [0.2.0] - 2026-10-13

### Added

- `batch` command that converts files and directories in one run. Sources are
  processed in sorted order and each one writes `<out-dir>/<basename>.glb`.
  `--mapping-dir` picks up `<basename>.json` mapping files, `--recursive` walks
  directories, and a JSON summary is printed on stdout. The run continues after
  a failed file.
- `--preset web` and `--preset high` for `build` and `batch`, plus the
  `--linear-deflection`, `--angular-deflection`, `--quantize-position` and
  `--quantize-normal` flags that override the preset values.
- `--progress` for `build` and `batch`. The per-file stage lines go to stderr.
- Exported `PRESETS`, `DEFAULT_QUANTIZATION` and `resolveBuildOptions` for
  library users.

### Changed

- Usage errors now exit with code 2. Runtime errors keep exit code 1, and
  `batch` exits with code 1 when any file failed.
- STEP reader messages now go to stderr so stdout stays valid JSON for the
  summaries and the worker protocol.
