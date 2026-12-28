## Summary

- Model family (`families/local/<slug>.json` or `families/cloud/<slug>.json`):
- Benchmark suite / measurement source:

## Security & Quality Checklist

- [ ] Only modifies `families/{local,cloud}/<slug>.json` (unless opened by a repository maintainer)
- [ ] `npm run validate`, `npm test`, and `npm run build:check` pass locally
- [ ] Contains zero PII, hostnames, home paths, private IPs, URLs, or API keys
- [ ] Uses only allowlisted `quirks` / `avoid_tasks` tokens (no `extra_body`, `notes`, or `policy: "enforce"`)
- [ ] Profile data under `families/` is dedicated under CC0 1.0 Universal (Public Domain)
