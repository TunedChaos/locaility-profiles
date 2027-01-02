# LocAIlity Model Profiles

Open-source, family-first inference parameter profiles for [LocAIlity](https://github.com/TunedChaos/locaility) and other local-first AI gateways.

Each file under `families/local/` or `families/cloud/` defines safe default inference parameters (`max_tokens`, `temperature`, `top_p`, `reasoning_effort`, `max_rounds`), numeric guardrail bounds, per-task and per-posture overrides, execution hints (including Mode B `sharded` first-token/streaming waits and thinking token budgets for 49B to 120B+ models), cloud pricing metadata, structured quirk tags, optional hierarchical specialty `facets` and input/output `modalities`, model licensing metadata, and reproducible benchmark evidence for one model family.

## Design Principles

- **Family-first organization:** One JSON file per model family (`families/{local,cloud}/<family>.json`), with optional per-variant overrides for checkpoints or pricing tiers within the same family.
- **Zero telemetry:** LocAIlity fetches the compiled `profiles-v1.json` + `SHA256SUMS` release bundle only during explicit network commands (`locaility install`, `locaility update`, `llm-find get --download`, or `locaility profile sync`). Normal inference makes zero network calls.
- **Fail-closed anti-poisoning security:** Community profiles can never inject prompts, override agent rules, or mutate request routing:
  - `extra_body` is forbidden in this repository and rejected by LocAIlity's remote loader.
  - Arbitrary free-text `notes` are forbidden; profiles use allowlisted structured `quirks` tokens that LocAIlity renders into concise factual summaries locally.
  - `policy: "enforce"` is forbidden; remote entries may only specify `"fill_missing"` or `"clamp"`.
  - Every file is validated against strict numeric ranges, 512-byte string caps, glob specificity rules, PII scrub checks (home paths, private/loopback/link-local IPs, API tokens, em/en-dashes), and prompt-injection/control-character blocklists in both CI and LocAIlity's client loader.
- **Human-reviewed, immutable, SLSA-attested releases:** Community pull requests are never auto-merged, require `CODEOWNERS` human approval, and external fork PRs are strictly confined to `families/{local,cloud}/*.json`. On merge to `main`, SHA-pinned GitHub Actions deterministically compile `profiles-v1.json` and `SHA256SUMS`, sign a GitHub OIDC SLSA v1 build-provenance attestation (`actions/attest-build-provenance`), and publish an immutable GitHub Release (`vYYYY.MM.DD` or `vYYYY.MM.DD.N`, never overwritten in place).
- **Zero Python:** All validation, compilation, and pricing-drift scripts are zero-dependency Node.js ES modules (`.mjs`).

## Repository Layout

```text
families/
  cloud/           One JSON file per cloud model family
  local/           One JSON file per open-weight local model family
schema/
  family-profile.v1.schema.json
scripts/
  validate-profiles.mjs      Fail-closed schema + anti-poisoning + PII validator
  validate-metadata.mjs      Licensing, harness_hints, specialty facets, and modalities validator
  build-bundle.mjs           Deterministic compiler for dist/profiles-v1.json + SHA256SUMS
  check-pricing-drift.mjs    Weekly OpenRouter public pricing diff helper
  test-validator.mjs         Negative security test suite
.github/workflows/
  validate-pr.yml            PR & push CI gate
  publish-bundle.yml         Builds and publishes profiles-v1.json + SHA256SUMS releases
  weekly-pricing-pr.yml      Opens a human-reviewed PR when cloud pricing drifts >1%
```

## Contributing a New Local Family

If you download a local model whose family is not yet covered here, LocAIlity suggests running:

```sh
locaility profile contribute <model-name>
```

That command benchmarks the model locally (zero cloud calls, zero automatic upload), scrubs hardware details down to a coarse VRAM bracket (such as `gpu-24g` or `cpu-only`), prints the exact JSON on screen for your explicit `[y/N]` review, and opens a draft PR under your own GitHub account via `gh` (or writes the scrubbed file for manual submission).

See [CONTRIBUTING.md](CONTRIBUTING.md) for manual PR instructions and local validation commands.

## Local Validation

Requires Node.js 20+:

```sh
npm run validate
npm test
npm run build
```

## Verifying Release Bundles

Every published release includes `SHA256SUMS` and a GitHub OIDC SLSA v1 build-provenance attestation:

```sh
sha256sum -c SHA256SUMS
gh attestation verify profiles-v1.json \
  --repo TunedChaos/locaility-profiles \
  --signer-workflow TunedChaos/locaility-profiles/.github/workflows/publish-bundle.yml \
  --source-ref refs/heads/main \
  --deny-self-hosted-runners
```
See [SECURITY.md](SECURITY.md) for the full threat model and vulnerability reporting instructions.

## License & Attributions

- **Profile data (`families/**/*.json`, `profiles-v1.json`):** CC0 1.0 Universal (Public Domain)
- **Validation, build, and workflow code (`scripts/`, `schema/`, `.github/`):** MIT License
- **Upstream attributions, trademarks, and informational-only disclaimers:** See [ATTRIBUTIONS.md](ATTRIBUTIONS.md)
