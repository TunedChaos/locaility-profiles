<!-- AGENTS.md -->
# LocAIlity Profiles Agent & Contributor Rules

This repository (`TunedChaos/locaility-profiles`) maintains the community per-model parameter and pricing profile registry (`families/*.json`), JSON Schema (`schema/family-profile.v1.schema.json`), fail-closed validator, and bundle compiler (`dist/profiles-v1.json` + `dist/SHA256SUMS`).

## Strict Invariants

1. **Zero Python Policy:** Do not add or execute any Python files (`*.py`), Python shebangs (`#!...python`), or Python dependencies in this repository. All tooling and tests are pure Node.js ES modules (`scripts/*.mjs`) and JSON Schema.
2. **Cross-Repository Schema Parity:** Any change to `schema/family-profile.v1.schema.json` or `families/*.json` fields must remain compatible with `locaility/gateway/src/profiles/{catalog,sync,sanitize,sanitize_schema,contribute}.rs`.
3. **Security & Privacy:**
   - Never store API keys, tokens, credentials, or personal/host identifiers anywhere in this repository.
   - Preserve fail-closed sanitization: forbid `extra_body`, raw `notes` overrides that bypass schema limits, and `policy: "enforce"` in remote bundles.
4. **Code & Prose Hygiene:**
   - Start every code file (`scripts/*.mjs`) with a comment containing its relative path from the repository root.
   - Keep code files concise (well under 750 lines) with return-early guard clauses and zero duplicated helpers.
   - Never use em-dashes or en-dashes in comments, prose, or docs; use colons, semicolons, parentheses, or ASCII hyphens.
5. **Local Verification (After Major Changes & Before PRs):** Run `llm-use run --errors-only -- npm test` (or `npm test` if LocAIlity is not installed; runs schema validation, negative security tests, deterministic bundle build, and pricing check) after each major schema/profile/script change and on the final code tree before `git push` or opening/updating a pull request. Wrapping with `llm-use run` cleanly drains and unloads idle local-host models so system resources are free for test runs.
