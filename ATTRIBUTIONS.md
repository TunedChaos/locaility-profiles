# Attributions, Data Sources & Legal Disclaimers

`TunedChaos/locaility-profiles` is maintained by Tuned Chaos LLC and community contributors under a dual-license split (CC0 1.0 Universal for profile JSON data and compiled `profiles-v1.json` bundles; MIT License for validation, compilation, and CI scripts; see [LICENSE](LICENSE)).

## Upstream Data & Pricing Attributions

- **OpenRouter Public Models Catalog (`https://openrouter.ai/api/v1/models`):** Used by `scripts/check-pricing-drift.mjs` solely to verify public cloud token pricing (`USD per 1M tokens`) and context capabilities. No API keys or user telemetry are stored or transmitted.
- **Upstream Model Creators & Technical Reports:** Default inference parameters (`temperature`, `top_p`, `max_tokens`, `reasoning_effort`), architecture hints (`dense`, `moe`, `ternary`), and structured `licensing` classifications are compiled from public model cards, technical reports, and release repositories published by the respective model creators (including Alibaba Cloud / Qwen, Anthropic, DeepSeek, Google, Meta, Microsoft, Mistral AI, NVIDIA, OpenAI, and community quantization publishers on Hugging Face).
- **Empirical LocAIlity Benchmark Evidence:** `evidence` and `hardware_brackets` statistics are measured using the deterministic open-source LocAIlity benchmark harness (`TunedChaos/locaility` and `TunedChaos/locaility-benchmarks`) and dedicated to the public domain under CC0 1.0 Universal by their respective contributors.

## Trademarks & Non-Affiliation

All third-party company names, model family names (including Claude, DeepSeek, Gemini, Gemma, GPT, Llama, Mistral, Phi, and Qwen), and product identifiers referenced in `families/**/*.json` and `profiles-v1.json` are trademarks or registered trademarks of their respective owners. Their inclusion here is strictly nominative and factual to identify compatible inference parameters and pricing baselines, and implies no affiliation with, sponsorship by, or endorsement from any third-party vendor.

## Liability Shield & Informational-Only License Metadata (Not Legal Advice)

1. **No Model Weights Hosted or Redistributed:** Neither `TunedChaos/locaility-profiles` nor Tuned Chaos LLC hosts, mirrors, bundles, sells, or redistributes any third-party model weights, tokenizers, or proprietary software.
2. **Informational Metadata Only (Not Legal Advice):** The structured `licensing` fields (`license_id`, `commercial_use`, `redistribution`, `attribution_required`) and `pricing` fields in this registry are best-effort informational metadata provided "AS IS" without warranty of accuracy, completeness, or currency. Model publishers may update license terms, Monthly Active User (MAU) thresholds, Acceptable Use Policies, or API pricing at any time. Nothing in this repository constitutes legal advice or grants any license to third-party model weights or cloud APIs.
3. **End-User Compliance Responsibility:** Before downloading, deploying, commercially using, or transferring any model across machines, you are solely responsible for reviewing and complying with the authoritative license agreement, Acceptable Use Policy, attribution notice (such as `"Built with Llama"` under Meta Llama Community Licenses), and Terms of Service published directly by the upstream model creator or API provider. In no event shall Tuned Chaos LLC or contributors be liable for any claim, damages, API charges, or license compliance obligations arising out of your use of third-party models or services.
