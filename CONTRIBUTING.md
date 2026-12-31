# Contributing Model Profiles

Thank you for helping improve local-first inference defaults!

## Before Opening a PR

1. **Check existing families first:** Look under `families/local/` and `families/cloud/`. If your model family is already covered, you do not need to submit a new file unless you are adding an explicit checkpoint variant, correcting a verified quirk, or updating stale cloud pricing.
2. **One file per family:** Name your file `families/local/<family-slug>.json` or `families/cloud/<family-slug>.json`, where `<family-slug>` matches `^[a-z0-9][a-z0-9._-]{2,63}$` and equals the `"family"` field inside the JSON.
3. **Include reproducible evidence:** Fill in the `"evidence"` object with the benchmark suite version, routine/hard pass counts, whether 4096-token truncation occurred, and the measurement date (`YYYY-MM-DD`).

## Fast Path via LocAIlity CLI

For a newly downloaded local model family:

```sh
locaility profile contribute <model-name>
```

LocAIlity runs a local benchmark, scrubs any machine-identifying fields, runs the same fail-closed validator used by CI, shows you the entire JSON payload verbatim, and submits a draft PR only after you confirm `[y/N]`.

## Strict Security and Schema Rules (Auto-Enforced by CI)

Pull requests fail CI automatically if any of the following rules are violated:

- **No unknown fields:** Every object uses strict `additionalProperties: false`.
- **Forbidden fields:** Never include `extra_body`, raw prose `notes`, or `"policy": "enforce"`.
- **Structured quirks only:** Use only allowlisted tokens in `"quirks"` and `"avoid_tasks"` (see `schema/family-profile.v1.schema.json`).
- **Safe globs:** Each entry in `match_patterns` must have at least 4 non-wildcard characters, at most 2 `*` wildcards (no `**`), no `..`, and may not be a bare brand catch-all (`qwen*`, `gpt*`, `claude*`, `gemini*`, `llama*`, `gemma*`, `deepseek*`, `mistral*`).
- **Bounded numbers:** `max_tokens` in `64..131072`, `max_tokens_floor_above` in `64..2048`, `temperature` in `0.0..2.0`, `top_p` in `0.05..1.0`, `max_rounds` in `1..10`, pricing in `0.0..500.0`.
- **Zero PII or injection payloads:** Strings over 512 bytes, home directory paths, private/loopback/link-local IPs, API key prefixes, URLs, shell syntax, control or bidi characters, em/en-dashes, and prompt-injection markers are automatically rejected.
- **External fork path containment:** Pull requests from external forks may only add or update files matching `families/{local,cloud}/<family-slug>.json`; changes to `scripts/`, `schema/`, or `.github/` are rejected by CI.
- **No Python:** Keep repository tooling strictly Node.js (`.mjs`), JSON, and POSIX shell.

## Running Checks Locally

Run the full verification suite after each major profile, schema, or script change and on the final tree before pushing or opening a pull request (wrap in `llm-use run --errors-only --` when LocAIlity is installed so idle local models unload cleanly first):

```sh
llm-use run --errors-only -- npm test
# Or directly when LocAIlity is not installed:
npm test
```

## Review and Licensing

All PRs require passing CI and human maintainer review (there is no auto-merge). By submitting profile data under `families/`, you agree to dedicate those data contributions under CC0 1.0 Universal (Public Domain).
