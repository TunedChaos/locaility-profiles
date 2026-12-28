# Security Policy

## Reporting a Vulnerability

Please report suspected security vulnerabilities, schema-bypass vectors, or supply-chain issues **privately** using GitHub Private Vulnerability Reporting:

- https://github.com/TunedChaos/locaility-profiles/security/advisories/new

Please do not open public issues or pull requests containing live exploit payloads or unredacted credentials.

## Threat Model & Fail-Closed Guarantees

`TunedChaos/locaility-profiles` distributes pure, non-executable JSON parameter and pricing metadata consumed by [LocAIlity](https://github.com/TunedChaos/locaility). Both this repository's CI and the `locaility` Rust client enforce identical fail-closed defenses so a community profile can never execute code, inject prompts, exfiltrate secrets, or hijack routing:

1. **Zero executable or prose injection fields:** `extra_body`, free-text `notes`, and `"policy": "enforce"` are forbidden in `families/**/*.json`, stripped from the schema, and rejected by `locaility` on both download and cache read.
2. **Allowlisted enums & bounded numbers:** Every quirk tag, task name, posture, reasoning effort, provider, hardware bracket, and numeric parameter (`max_tokens`, `temperature`, `top_p`, `max_rounds`, penalties, pricing) is validated against strict allowlists and finite ranges.
3. **Anti-spoofing & PII/credential rejection:** Strings exceeding 512 bytes, control characters, Unicode bidi/zero-width spoof characters, URLs, shell metacharacters, home paths, private/loopback/link-local IP addresses, API tokens, and prompt-injection markers fail closed.
4. **External fork containment:** External pull requests require maintainer approval before GitHub Actions run, must pass `CODEOWNERS` human review, and fail CI if any file outside `families/{local,cloud}/<slug>.json` is modified.
5. **Immutable, SLSA-attested releases:** All workflow actions are pinned to full 40-character commit SHAs. Published releases are immutable (never overwritten in place) and signed with GitHub OIDC SLSA v1 build-provenance attestations.

## Verifying a Downloaded Bundle

Verify both the SHA-256 digest and cryptographic SLSA build provenance of any downloaded `profiles-v1.json`:

```sh
sha256sum -c SHA256SUMS

gh attestation verify profiles-v1.json \
  --repo TunedChaos/locaility-profiles \
  --signer-workflow TunedChaos/locaility-profiles/.github/workflows/publish-bundle.yml \
  --source-ref refs/heads/main \
  --deny-self-hosted-runners
```
