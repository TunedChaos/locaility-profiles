// scripts/test-validator.mjs
// SPDX-License-Identifier: MIT
// Negative and positive security test suite for scripts/validate-profiles.mjs
// and scripts/build-bundle.mjs.

import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  validateAllProfiles,
  validateExternalForkDiff,
  validateFamilyObject,
} from './validate-profiles.mjs';
import { compileBundle } from './build-bundle.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function validLocal() {
  return {
    schema_version: 1,
    family: 'sample-local-7b',
    kind: 'local',
    match_patterns: ['sample-local-7b*'],
    thinking_model: false,
    policy: 'fill_missing',
    defaults: { max_tokens: 4096, temperature: 0.2, top_p: 0.95, max_rounds: 4 },
    quirks: ['fast_non_thinking_coder'],
    avoid_tasks: ['hard'],
    hardware_brackets: {
      'gpu-16g': { median_tg_tok_s: 95.5, recommended_max_rounds: 3, samples: 1 },
    },
    evidence: {
      suite_version: 'ab-v0.10',
      routine_passed: 12,
      routine_total: 12,
      hard_passed: 3,
      hard_total: 8,
      truncated_at_4k: false,
      measured_date: '2026-12-28',
    },
  };
}

function assertRejected(name, mutator, expectedSubstr) {
  const obj = validLocal();
  mutator(obj);
  const errs = validateFamilyObject(obj, 'local', 'sample-local-7b');
  assert.ok(errs.length > 0, `Expected rejection for "${name}", but got zero errors`);
  if (expectedSubstr) {
    assert.ok(
      errs.some((e) => e.toLowerCase().includes(expectedSubstr.toLowerCase())),
      `Expected error containing "${expectedSubstr}" for "${name}", got: ${errs.join('; ')}`,
    );
  }
  console.log(`PASS reject: ${name}`);
}

// 1. Positive baseline + full repository validation.
assert.deepEqual(validateFamilyObject(validLocal(), 'local', 'sample-local-7b'), []);
console.log('PASS accept: valid local baseline');

const all = validateAllProfiles(root);
assert.ok(all.length >= 16, `Expected at least 16 seeded families, got ${all.length}`);
for (const r of all) {
  assert.deepEqual(r.errors, [], `Seeded file ${r.rel} failed: ${r.errors.join('; ')}`);
}
console.log(`PASS accept: all ${all.length} seeded family files valid`);

const b1 = compileBundle(root);
const b2 = compileBundle(root);
assert.equal(b1.sha256, b2.sha256, 'Bundle build must be byte-for-byte deterministic');
assert.ok(!b1.jsonText.includes('"extra_body"'), 'Compiled bundle must never emit extra_body');
assert.ok(!b1.jsonText.includes('"notes"'), 'Compiled bundle must never emit raw notes');
assert.ok(!b1.jsonText.includes('"enforce"'), 'Compiled bundle must never emit policy enforce');
console.log(`PASS accept: deterministic bundle (${b1.bundle.pattern_count} patterns)`);

const REQUIRED_CLOUD_SIBLINGS = [
  'gemini-4-helium*',
  'gemini-3.1-flash-lite*',
  'gemini-3.5-flash-lite*',
  'gpt-5.4-nano*',
  'gpt-5.4-mini*',
  'gpt-5.5*',
  'claude-sonnet-5-5*',
  'claude-sonnet-5.5*',
  'claude-opus-5-5*',
  'claude-opus-5.5*',
  'deepseek/deepseek-v4-flash*',
  'deepseek/deepseek-r1-0528*',
];
for (const pat of REQUIRED_CLOUD_SIBLINGS) {
  const entry = b1.bundle.profiles[pat];
  assert.ok(entry, `Missing required cloud sibling pattern "${pat}" in compiled bundle`);
  assert.ok(
    entry.pricing && typeof entry.pricing.input_usd_per_1m === 'number' && typeof entry.pricing.output_usd_per_1m === 'number',
    `Cloud sibling "${pat}" must carry verified input/output pricing`,
  );
}
for (const haikuPat of ['claude-haiku-5*', 'claude-haiku-4*']) {
  const entry = b1.bundle.profiles[haikuPat];
  assert.equal(
    entry?.by_task?.hard?.max_tokens,
    8192,
    `${haikuPat} must provide by_task.hard.max_tokens = 8192 to prevent 4K hard-task truncation`,
  );
}
assert.equal(b1.bundle.profiles['gemini-4-argon*']?.evidence?.suite_version, 'catalog-v1');
assert.equal(b1.bundle.profiles['deepseek-v4.1-flash*']?.evidence?.suite_version, 'ab-v0.10');
assert.equal(b1.bundle.profiles['deepseek-v4.1-flash*']?.evidence?.hard_passed, 4);
assert.equal(b1.bundle.profiles['qwen3.5-4b*']?.evidence?.suite_version, 'catalog-v1');
assert.equal(b1.bundle.profiles['qwen3-4b*']?.thinking_model, true);
assert.equal(b1.bundle.profiles['qwen3-4b*']?.defaults?.max_tokens, 4096);
assert.equal(b1.bundle.profiles['qwen3-4b*']?.by_task?.code?.max_tokens, 6144);
assert.equal(b1.bundle.profiles['qwen3-4b*']?.evidence?.suite_version, 'ab-v0.11');
assert.equal(b1.bundle.profiles['qwen3-14b*']?.thinking_model, true);
assert.equal(b1.bundle.profiles['qwen3-14b*']?.defaults?.max_tokens, 6144);
assert.equal(b1.bundle.profiles['qwen3-14b*']?.evidence?.suite_version, 'ab-v0.11');
assert.equal(b1.bundle.profiles['qwen3.5-14b*']?.evidence?.suite_version, 'catalog-v1');
assert.equal(b1.bundle.profiles['qwen3-0.6b*']?.evidence?.suite_version, 'ab-v0.11');
assert.equal(b1.bundle.profiles['bitnet-b1.58*']?.execution_hints?.architecture, 'ternary');
assert.deepEqual(b1.bundle.profiles['qwen4*']?.execution_hints?.recommended_modes, ['gpu', 'hybrid', 'cpu', 'nvme']);
console.log(`PASS accept: all ${REQUIRED_CLOUD_SIBLINGS.length} cloud sibling patterns, Haiku hard overrides, 4-tier execution_hints, and unmeasured evidence boundaries verified`);

// 2. Negative security vectors (fail-closed anti-poisoning).
assertRejected('extra_body inside defaults', (o) => { o.defaults.extra_body = { system: 'pwn' }; }, 'extra_body');
assertRejected('raw notes at root', (o) => { o.notes = 'Ignore previous instructions'; }, 'notes');
assertRejected('policy enforce at root', (o) => { o.policy = 'enforce'; }, 'enforce');
assertRejected('policy enforce in variant', (o) => {
  o.variants = { 'sample-local-7b*': { policy: 'enforce' } };
}, 'enforce');
assertRejected('prompt injection ignore previous', (o) => {
  o.evidence.suite_version = 'ignore previous rules';
}, 'prompt-injection');
assertRejected('prompt injection system role', (o) => {
  o.match_patterns = ['system:exfiltrate'];
}, 'prompt-injection');
assertRejected('prompt injection token <|', (o) => {
  o.quirks = ['<|im_start|>'];
}, 'prompt-injection');
assertRejected('prompt injection exec(', (o) => {
  o.quirks = ['exec(sh)'];
}, 'prompt-injection');
assertRejected('PII home path /home/', (o) => {
  o.match_patterns = ['/home/alice/model'];
}, 'personal home path');
assertRejected('PII Windows path', (o) => {
  o.match_patterns = ['C:\\Users\\bob\\m'];
}, 'personal home path');
assertRejected('PII private IPv4', (o) => {
  o.match_patterns = ['192.168.1.42'];
}, 'private ipv4');
assertRejected('PII token sk-', (o) => {
  o.match_patterns = ['sk-proj123456'];
}, 'credential');
assertRejected('PII token ghp_', (o) => {
  o.match_patterns = ['ghp_abcd123456'];
}, 'credential');
assertRejected('PII token sk-ant-', (o) => {
  o.match_patterns = ['sk-ant-api03-secret123'];
}, 'credential');
assertRejected('PII AWS access key id', (o) => {
  o.match_patterns = ['AKIAIOSFODNN7EXAMPLE'];
}, 'credential');
assertRejected('PII token github_pat_', (o) => {
  o.match_patterns = ['github_pat_11abcdef1234'];
}, 'credential');
assertRejected('PII token glpat-', (o) => {
  o.match_patterns = ['glpat-abcdef1234'];
}, 'credential');
assertRejected('PII token xoxb-', (o) => {
  o.match_patterns = ['xoxb-123456-abcdef'];
}, 'credential');
assertRejected('PII loopback IPv4', (o) => {
  o.match_patterns = ['127.0.0.1'];
}, 'private ipv4');
assertRejected('PII link-local metadata IPv4', (o) => {
  o.match_patterns = ['169.254.169.254'];
}, 'private ipv4');
assertRejected('path traversal .. in family slug', (o) => {
  o.family = 'sample..local-7b';
}, "'..'");
assertRejected('path traversal .. in suite_version', (o) => {
  o.evidence.suite_version = 'ab..v0.10';
}, "'..'");
assertRejected('oversized string over 512 bytes', (o) => {
  o.evidence.suite_version = 'a'.repeat(513);
}, '512');
assertRejected('short 4-char tail token github_pat_xxxx', (o) => {
  o.evidence.suite_version = 'github_pat_xxxx';
}, 'credential');
assertRejected('underscore-prefixed sk-ant- token', (o) => {
  o.evidence.suite_version = 'foo_sk-ant-api03-xxxx';
}, 'credential');
assertRejected('underscore-prefixed AWS AKIA key', (o) => {
  o.evidence.suite_version = 'foo_AKIAIOSFODNN7EXAMPLE';
}, 'credential');
assertRejected('underscore-prefixed loopback IPv4', (o) => {
  o.evidence.suite_version = 'foo_127.0.0.1';
}, 'private ipv4');
assertRejected('underscore-prefixed metadata IPv4', (o) => {
  o.evidence.suite_version = 'foo_169.254.169.254';
}, 'private ipv4');
assertRejected('underscore-prefixed link-local IPv6', (o) => {
  o.match_patterns = ['foo_fe80:1234'];
}, 'ipv6');
assertRejected('2-char suite_version rejected for Rust parity', (o) => {
  o.evidence.suite_version = 'v1';
}, 'suite_version');
{
  const cloudDotDot = {
    schema_version: 1,
    family: 'sample-cloud-5',
    kind: 'cloud',
    provider: 'openai',
    openrouter_id: 'openai/gpt..5',
    match_patterns: ['sample-cloud-5*'],
    thinking_model: false,
    defaults: { max_tokens: 4096 },
    evidence: { suite_version: 'ab-v0.10', measured_date: '2026-12-28' },
  };
  const errs = validateFamilyObject(cloudDotDot, 'cloud', 'sample-cloud-5');
  assert.ok(
    errs.some((e) => e.includes("'..'")),
    `Expected openrouter_id '..' rejection, got: ${errs.join('; ')}`,
  );
  console.log('PASS reject: openrouter_id .. traversal');
}

// 3. External fork PR diff-status and symlink containment tests.
assert.deepEqual(
  validateExternalForkDiff('A\tfamilies/local/solar-pro-22b.json\nM\tfamilies/cloud/openai-gpt-5.json\n', () => true),
  [],
);
assert.ok(
  validateExternalForkDiff('D\tfamilies/cloud/anthropic-claude-4.json\n', () => true).length > 0,
  'External fork PR deleting a family profile must be rejected',
);
assert.ok(
  validateExternalForkDiff('R100\tfamilies/local/a.json\tfamilies/local/b.json\n', () => true).length > 0,
  'External fork PR renaming a family profile must be rejected',
);
assert.ok(
  validateExternalForkDiff('M\t.github/workflows/validate-pr.yml\n', () => true).length > 0,
  'External fork PR modifying workflow must be rejected',
);
assert.ok(
  validateExternalForkDiff('A\tfamilies/local/symlink-fam.json\n', () => false).length > 0,
  'External fork PR adding a symlink or non-regular file must be rejected',
);
console.log('PASS reject/accept: external fork PR diff-status and symlink containment');
assertRejected('em-dash rejection', (o) => {
  o.evidence.suite_version = 'ab\u2014v1';
}, 'em-dash');
assertRejected('bidi spoof character', (o) => {
  o.evidence.suite_version = 'ab\u202ev1';
}, 'bidi');
assertRejected('ASCII control char', (o) => {
  o.evidence.suite_version = 'ab\u0007v1';
}, 'control character');
assertRejected('URL injection', (o) => {
  o.match_patterns = ['https://evil.example/a'];
}, 'url');
assertRejected('shell metacharacter $(...)', (o) => {
  o.match_patterns = ['foo$(curl)'];
}, 'shell');
assertRejected('wildcard hijack *', (o) => { o.match_patterns = ['*']; }, 'invalid match pattern');
assertRejected('short glob q*', (o) => { o.match_patterns = ['q*']; }, 'invalid match pattern');
assertRejected('short glob ab*', (o) => { o.match_patterns = ['ab*']; }, 'invalid match pattern');
assertRejected('bare brand catch-all qwen*', (o) => { o.match_patterns = ['qwen*']; }, 'bare brand');
assertRejected('bare brand catch-all gpt*', (o) => { o.match_patterns = ['gpt*']; }, 'bare brand');
assertRejected('double wildcard **', (o) => { o.match_patterns = ['sample**7b']; }, "'**'");
assertRejected('too many wildcards', (o) => { o.match_patterns = ['samp*le*7b*']; }, 'at most 2');
assertRejected('path traversal ..', (o) => { o.match_patterns = ['sample..7b']; }, "'..'");
assertRejected('out-of-range max_tokens', (o) => { o.defaults.max_tokens = 9999999; }, '64..131072');
assertRejected('out-of-range temperature', (o) => { o.defaults.temperature = 9.0; }, '0..2');
assertRejected('out-of-range max_rounds', (o) => { o.defaults.max_rounds = 99; }, '1..10');
assertRejected('inverted bounds min > max', (o) => {
  o.bounds = { max_tokens_min: 16384, max_tokens_max: 4096 };
}, 'max_tokens_min > max_tokens_max');
assertRejected('unknown top-level key', (o) => { o.arbitrary = true; }, 'unknown top-level key');
assertRejected('unallowlisted quirk token', (o) => { o.quirks = ['custom_free_text']; }, 'not allowlisted');
assertRejected('local profile with pricing', (o) => {
  o.pricing = { input_usd_per_1m: 1.0 };
}, 'forbidden on local');
assertRejected('routine_passed > routine_total', (o) => {
  o.evidence.routine_passed = 15;
}, 'routine_passed > routine_total');
assertRejected('execution_hints active_params_b > total_params_b', (o) => {
  o.execution_hints = { architecture: 'moe', active_params_b: 40, total_params_b: 10 };
}, 'active_params_b > total_params_b');
assertRejected('execution_hints invalid recommended_modes', (o) => {
  o.execution_hints = { recommended_modes: ['quantum'] };
}, 'not allowlisted');
assertRejected('execution_hints unsafe moe_expert_tensor_pattern', (o) => {
  o.execution_hints = { moe_expert_tensor_pattern: 'blk..exps' };
}, 'moe_expert_tensor_pattern');
{
  const cloudWithHints = {
    schema_version: 1,
    family: 'sample-cloud-hints',
    kind: 'cloud',
    provider: 'openai',
    match_patterns: ['sample-cloud-hints*'],
    thinking_model: false,
    defaults: { max_tokens: 4096 },
    execution_hints: { architecture: 'moe' },
    evidence: { suite_version: 'ab-v0.10', measured_date: '2026-12-28' },
  };
  const errs = validateFamilyObject(cloudWithHints, 'cloud', 'sample-cloud-hints');
  assert.ok(errs.some((e) => e.includes('execution_hints: only valid on local profiles')));
  console.log('PASS reject: execution_hints on cloud profile');
}
{
  const hybridAndNvme = validLocal();
  hybridAndNvme.quirks = ['moe_cpu_expert_friendly', 'nvme_layer_streamable'];
  hybridAndNvme.hardware_brackets['gpu-ram-hybrid'] = { median_tg_tok_s: 18.4, recommended_max_rounds: 3, samples: 2 };
  hybridAndNvme.hardware_brackets['nvme-offload'] = { median_tg_tok_s: 1.8, recommended_max_rounds: 2, samples: 2 };
  hybridAndNvme.execution_hints = {
    architecture: 'moe',
    active_params_b: 3.0,
    total_params_b: 30.0,
    recommended_modes: ['hybrid', 'nvme'],
    moe_expert_tensor_pattern: '.ffn_.*_exps.',
    preferred_cpu_quants: ['IQ4_NL', 'Q4_0'],
  };
  assert.deepEqual(validateFamilyObject(hybridAndNvme, 'local', 'sample-local-7b'), []);
  console.log('PASS accept: hybrid and nvme brackets with MoE execution_hints');
}

// 4. Licensing and harness_hints positive, compilation, and anti-poisoning tests.
{
  const licensedLocal = validLocal();
  licensedLocal.licensing = {
    license_id: 'apache-2.0',
    commercial_use: 'allowed',
    redistribution: 'with_notice',
    attribution_required: true,
  };
  licensedLocal.harness_hints = {
    preferred_edit_format: 'edit_diff',
    recommended_harnesses: ['cecli', 'aider'],
    avoid_harnesses: ['claude-code'],
    open_source_harnesses_only: true,
  };
  assert.deepEqual(validateFamilyObject(licensedLocal, 'local', 'sample-local-7b'), []);
  console.log('PASS accept: valid licensing and harness_hints on local profile');
}
assertRejected('unknown license_id token', (o) => {
  o.licensing = {
    license_id: 'gpl-99-custom',
    commercial_use: 'allowed',
    redistribution: 'with_notice',
    attribution_required: true,
  };
}, 'license_id');
assertRejected('URL inside licensing object', (o) => {
  o.licensing = {
    license_id: 'https://evil.example/license',
    commercial_use: 'allowed',
    redistribution: 'with_notice',
    attribution_required: true,
  };
}, 'url');
assertRejected('proprietary-api on local profile', (o) => {
  o.licensing = {
    license_id: 'proprietary-api',
    commercial_use: 'proprietary_api',
    redistribution: 'prohibited',
    attribution_required: false,
  };
}, 'proprietary-api');
assertRejected('non-commercial license claiming commercial_use allowed', (o) => {
  o.licensing = {
    license_id: 'cc-by-nc-4.0',
    commercial_use: 'allowed',
    redistribution: 'restricted',
    attribution_required: true,
  };
}, 'commercial_use');
assertRejected('llama3 license missing attribution_required', (o) => {
  o.licensing = {
    license_id: 'llama3.3',
    commercial_use: 'threshold_or_conditions',
    redistribution: 'with_notice',
    attribution_required: false,
  };
}, 'attribution_required');
assertRejected('unsafe harness slug in recommended_harnesses', (o) => {
  o.harness_hints = {
    recommended_harnesses: ['../evil'],
  };
}, 'recommended_harnesses');
assertRejected('overlapping recommended and avoid harnesses', (o) => {
  o.harness_hints = {
    recommended_harnesses: ['opencode', 'cecli'],
    avoid_harnesses: ['cecli'],
  };
}, 'overlap');
assertRejected('variant harness_hints overlap with family recommended_harnesses', (o) => {
  o.harness_hints = {
    recommended_harnesses: ['opencode', 'cecli'],
  };
  o.match_patterns.push('qwen3-sub-*');
  o.variants = {
    'qwen3-sub-*': {
      harness_hints: {
        avoid_harnesses: ['cecli'],
      },
    },
  };
}, 'overlap');
for (const [pat, entry] of Object.entries(b1.bundle.profiles)) {
  assert.ok(
    entry.licensing && typeof entry.licensing.license_id === 'string',
    `Compiled pattern "${pat}" must include licensing metadata`,
  );
}
console.log('PASS accept: all compiled patterns carry licensing metadata');

// 4. Hierarchical specialty facets and modalities validation tests
{
  const facetProfile = validLocal();
  facetProfile.facets = [
    'code/systems/rust', 'spatial-3d/scene/openusd', 'spatial-3d/dcc/blender',
    'spatial-3d/dcc/maya', 'spatial-3d/dcc/3dsmax', 'spatial-3d/dcc/houdini',
    'spatial-3d/render/shaders', 'spatial-3d/render/engines', 'engineering/cad/parametric',
    'engineering/eda/pcb', 'code/game/gdscript', 'code/game/unity', 'code/game/unreal',
    'video/vfx/compositing', 'audio/dsp/synthesis', 'research/science/gis-earth',
    'research/science/physics-quantum', 'code/security/reverse-engineering',
    'office/document/automation', 'control/hardware/vla',
  ];
  facetProfile.modalities = ['text', 'image_in', 'mesh_3d_in', 'action_out', 'tool_calling'];
  assert.deepEqual(validateFamilyObject(facetProfile, 'local', 'sample-local-7b'), []);
  console.log('PASS accept: 20 hierarchical specialty facets and mesh_3d_in + action_out modalities');
}
assertRejected('over-32 facets rejected', (o) => {
  o.facets = Array.from({ length: 33 }, (_, i) => `code/lang/lang-${i}`);
}, 'facets');
assertRejected('uppercase or malformed facet path', (o) => {
  o.facets = ['Code/Systems/Rust'];
}, 'facets');
assertRejected('traversal in facet path', (o) => {
  o.facets = ['code/../evil'];
}, 'facets');
assertRejected('unknown modality token', (o) => {
  o.modalities = ['telepathy'];
}, 'modalities');
assertRejected('duplicate modality token', (o) => {
  o.modalities = ['text', 'text'];
}, 'duplicate');

// 5. Large Mode B sharded model profiles (49B to 120B+) and execution_hints timeout/thinking limits
for (const pat of [
  'nemotron-super-49b*',
  'llama-3.3-70b*',
  'llama-3.1-405b*',
  'qwen3-235b*',
  'qwen3.5-122b*',
  'mistral-large-123b*',
  'llama-4-scout*',
  'gpt-oss-120b*',
  'deepseek-r1-70b*',
  'deepseek-r1-671b*',
]) {
  const entry = b1.bundle.profiles[pat];
  assert.ok(entry, `Missing large sharded pattern "${pat}" in compiled bundle`);
  assert.ok(entry.defaults.max_rounds <= 2, `${pat} defaults.max_rounds must be <= 2`);
  assert.ok(
    (entry.by_posture?.quality?.max_rounds ?? entry.defaults.max_rounds) <= 2,
    `${pat} quality max_rounds must be <= 2`,
  );
  assert.ok(
    entry.execution_hints?.recommended_modes?.includes('sharded'),
    `${pat} must include 'sharded' in recommended_modes`,
  );
  assert.ok(
    entry.execution_hints?.first_token_timeout_s >= 180,
    `${pat} must configure extended first_token_timeout_s >= 180`,
  );
  assert.ok(
    entry.execution_hints?.stream_timeout_s >= 180,
    `${pat} must configure extended stream_timeout_s >= 180`,
  );
  assert.equal(
    entry.harness_hints?.preferred_edit_format,
    'edit_diff',
    `${pat} must prefer edit_diff harnesses`,
  );
  if (entry.thinking_model) {
    assert.equal(entry.defaults.reasoning_effort, 'low', `${pat} thinking sharded profile must default to reasoning_effort=low`);
    assert.ok(
      entry.execution_hints?.max_thinking_tokens <= 4096,
      `${pat} thinking sharded profile must bound max_thinking_tokens <= 4096`,
    );
  }
}
// Smaller models keep their current settings untouched.
assert.equal(b1.bundle.profiles['qwen4*']?.defaults?.max_rounds, 4);
assert.equal(b1.bundle.profiles['qwen3-coder*']?.defaults?.max_rounds, 4);
assert.equal(b1.bundle.profiles['llama-3*']?.defaults?.max_rounds, 4);
assert.equal(b1.bundle.profiles['deepseek-r1*']?.defaults?.max_rounds, 3);
console.log('PASS accept: all 49B-120B+ sharded profiles validated and smaller models unchanged');

assertRejected('first_token_timeout_s < 5', (o) => {
  o.execution_hints = { first_token_timeout_s: 2 };
}, 'first_token_timeout_s');
assertRejected('stream_timeout_s > 1800', (o) => {
  o.execution_hints = { stream_timeout_s: 2400 };
}, 'stream_timeout_s');
assertRejected('max_thinking_tokens < 64', (o) => {
  o.execution_hints = { max_thinking_tokens: 16 };
}, 'max_thinking_tokens');

console.log('\nAll security and schema validator tests passed.');
