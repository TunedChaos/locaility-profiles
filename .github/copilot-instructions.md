# Copilot Security & Review Instructions (`locaility-profiles`)

When reviewing pull requests or generating CodeQL Copilot Autofix patches in `TunedChaos/locaility-profiles`, enforce every invariant below:

1. **Fail-closed anti-poisoning model:**
   - Never permit `extra_body`, free-text `notes`, or `"policy": "enforce"` anywhere in `families/**/*.json`, `schema/family-profile.v1.schema.json`, or compiled `profiles-v1.json`.
   - Every string token (`quirks`, `avoid_tasks`, `provider`, `reasoning_effort`, `kind`, `policy`) must come from an explicit schema allowlist.
   - `match_patterns` entries must have `>= 4` non-wildcard characters, `<= 2` `*` wildcards, no `**`, no `..`, and no bare brand catch-alls (`qwen*`, `gpt*`, `claude*`, `gemini*`, `llama*`, `gemma*`, `deepseek*`, `mistral*`, `phi*`, `yi*`, `command*`, `grok*`).
2. **Cross-repo parity with `TunedChaos/locaility`:**
   - Schema or validator changes in `schema/family-profile.v1.schema.json` and `scripts/validate-profiles.mjs` must remain compatible with `gateway/src/profiles/{catalog,sync,sanitize,sanitize_schema,contribute}.rs` in `TunedChaos/locaility`.
3. **Zero dependencies, zero Python, zero secrets:**
   - Keep `scripts/*.mjs` strictly zero-dependency Node.js 20+ ES modules.
   - Never introduce `.py` files, Python shebangs, or cloud API keys.
4. **GitHub Actions supply-chain rules:**
   - Pin every `uses:` reference in `.github/workflows/*.yml` to a full 40-character commit SHA with a trailing version comment.
   - Never interpolate untrusted `${{ github.event... }}` fields directly inside `run:` shell blocks; pass values through `env:` variables.
   - Never use `--clobber` on GitHub Releases; releases are immutable and SLSA-attested.
5. **Prose & local verification hygiene:**
   - Never use em-dashes or en-dashes in JSON, comments, or documentation.
   - Run `llm-use run --errors-only -- npm test` (or `npm test` when LocAIlity is not installed) after each major schema/profile/script change and on the final tree before `git push` or opening/updating a pull request.
