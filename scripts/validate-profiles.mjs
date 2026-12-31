// scripts/validate-profiles.mjs
// SPDX-License-Identifier: MIT
// Fail-closed schema, anti-poisoning, glob-safety, and PII validator for
// families/{cloud,local}/*.json in TunedChaos/locaility-profiles.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SLUG_RE = /^[a-z0-9][a-z0-9._-]{2,63}$/;
const GLOB_RE = /^[a-z0-9][a-z0-9._/*-]{3,80}$/;
const OPENROUTER_ID_RE = /^[a-z0-9][a-z0-9._-]{1,40}\/[a-z0-9][a-z0-9._:-]{1,80}$/;
const SUITE_RE = /^[a-z0-9][a-z0-9._-]{2,31}$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const BARE_BRAND_GLOB_RE = /^(qwen|gpt|claude|gemini|llama|gemma|deepseek|mistral|phi|yi|command|grok)[-_]?\*$/;
const FORK_ALLOWED_PATH_RE = /^families\/(local|cloud)\/[a-z0-9][a-z0-9._-]{2,63}\.json$/;
const MAX_STRING_BYTES = 512;
const TOKEN_PREFIXES = [
  'sk-', 'ghp_', 'gho_', 'github_pat_', 'aiza', 'hf_', 'akia',
  'xoxb-', 'xoxp-', 'xoxa-', 'xoxr-', 'xoxs-', 'glpat-',
];

const TOP_KEYS = new Set([
  'schema_version', 'family', 'kind', 'provider', 'openrouter_id',
  'match_patterns', 'thinking_model', 'policy', 'defaults', 'bounds',
  'by_task', 'by_posture', 'pricing', 'quirks', 'avoid_tasks',
  'execution_hints', 'hardware_brackets', 'licensing', 'harness_hints',
  'variants', 'evidence',
]);
const VARIANT_KEYS = new Set([
  'openrouter_id', 'thinking_model', 'policy', 'defaults', 'bounds',
  'by_task', 'by_posture', 'pricing', 'quirks', 'avoid_tasks',
  'execution_hints', 'hardware_brackets', 'licensing', 'harness_hints',
  'evidence',
]);
const CLOUD_PROVIDERS = new Set([
  'anthropic', 'openai', 'gemini', 'openrouter', 'deepseek', 'mistral',
  'xai', 'cohere', 'groq', 'together', 'fireworks', 'bedrock', 'vertex',
  'azure', 'perplexity',
]);
const EFFORTS = new Set(['none', 'minimal', 'low', 'medium', 'high']);
const TASKS = new Set([
  'triage', 'extract', 'routine', 'prose', 'code', 'review', 'plan', 'hard', 'security_audit',
]);
const POSTURES = new Set(['eco', 'balanced', 'quality']);
const BRACKETS = new Set([
  'gpu-48g+', 'gpu-24g', 'gpu-16g', 'gpu-12g', 'gpu-8g',
  'gpu-ram-hybrid',
  'unified-64g+', 'unified-32g', 'unified-16g', 'cpu-only',
  'nvme-offload',
]);
export const ALLOWED_QUIRKS = new Set([
  'truncates_at_4k_thinking', 'prefer_low_thinking_under_16k',
  'false_refusal_security_audit', 'slow_dense_retry_churn',
  'fast_non_thinking_coder', 'small_triage_worker',
  'high_reasoning_token_ratio', 'strict_line_length_drift',
  'json_schema_drift', 'high_cost_flagship',
  'moe_cpu_expert_friendly', 'cpu_simd_friendly',
  'ternary_1bit_cpu', 'nvme_layer_streamable',
]);
const EXEC_HINT_KEYS = new Set([
  'architecture', 'active_params_b', 'total_params_b',
  'recommended_modes', 'moe_expert_tensor_pattern', 'preferred_cpu_quants',
]);
const EXEC_ARCHS = new Set(['dense', 'moe', 'ternary']);
const EXEC_MODES = new Set(['gpu', 'hybrid', 'cpu', 'nvme']);
const MOE_PATTERN_RE = /^[A-Za-z0-9._*+^()\\[\]-]{3,64}$/;
const QUANT_TOKEN_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{1,23}$/;
export const ALLOWED_AVOID_TASKS = new Set([
  'code', 'hard', 'security_audit', 'tool_calling', 'long_context',
  'strict_json', 'multi_file_refactor', 'review', 'plan', 'prose',
]);
const PARAM_KEYS = new Set([
  'max_tokens', 'temperature', 'top_p', 'reasoning_effort',
  'max_rounds', 'presence_penalty', 'frequency_penalty',
]);
const BOUNDS_KEYS = new Set([
  'max_tokens_min', 'max_tokens_max', 'max_tokens_floor_above',
  'temperature_min', 'temperature_max', 'top_p_min', 'top_p_max',
]);
const PRICE_KEYS = new Set([
  'input_usd_per_1m', 'output_usd_per_1m', 'cached_input_usd_per_1m',
]);
const EVIDENCE_KEYS = new Set([
  'suite_version', 'routine_passed', 'routine_total',
  'hard_passed', 'hard_total', 'truncated_at_4k', 'measured_date',
]);
const LICENSING_KEYS = new Set([
  'license_id', 'commercial_use', 'redistribution', 'attribution_required',
]);
export const ALLOWED_LICENSE_IDS = new Set([
  'apache-2.0', 'mit', 'bsd-2-clause', 'bsd-3-clause', 'cc0-1.0', 'unlicense', 'zlib',
  'cc-by-4.0', 'cc-by-sa-4.0', 'cc-by-nc-4.0', 'cc-by-nc-sa-4.0',
  'llama3', 'llama3.1', 'llama3.2', 'llama3.3', 'llama4',
  'gemma', 'tongyi-qianwen', 'deepseek', 'mistral-research',
  'nvidia-open-model', 'msr', 'falcon-tii', 'rail-m', 'rail-nc',
  'proprietary-api', 'custom-review',
]);
const COMMERCIAL_USE_MODES = new Set([
  'allowed', 'threshold_or_conditions', 'non_commercial', 'proprietary_api', 'custom_review',
]);
const REDISTRIBUTION_MODES = new Set([
  'permissive', 'with_notice', 'restricted', 'prohibited',
]);
const NON_COMMERCIAL_LICENSES = new Set([
  'cc-by-nc-4.0', 'cc-by-nc-sa-4.0', 'mistral-research', 'rail-nc', 'msr',
]);
const ATTRIBUTION_REQUIRED_LICENSES = new Set([
  'llama3', 'llama3.1', 'llama3.2', 'llama3.3', 'llama4',
  'gemma', 'tongyi-qianwen', 'deepseek', 'nvidia-open-model',
  'cc-by-4.0', 'cc-by-sa-4.0', 'cc-by-nc-4.0', 'cc-by-nc-sa-4.0',
]);
const NON_PERMISSIVE_REDIST_LICENSES = new Set([
  'llama3', 'llama3.1', 'llama3.2', 'llama3.3', 'llama4',
  'gemma', 'tongyi-qianwen', 'deepseek', 'nvidia-open-model',
  'cc-by-nc-4.0', 'cc-by-nc-sa-4.0', 'mistral-research', 'rail-nc',
  'msr', 'proprietary-api', 'custom-review',
]);
const HARNESS_HINT_KEYS = new Set([
  'preferred_edit_format', 'recommended_harnesses', 'avoid_harnesses', 'open_source_harnesses_only',
]);
const EDIT_FORMATS = new Set(['native_tools', 'edit_diff', 'whole_file']);
const HARNESS_ID_RE = /^[a-z0-9][a-z0-9_-]{1,31}$/;

const BAD_STRING_RULES = [
  [/[\u0000-\u001f\u007f]/, 'ASCII control character'],
  [/[\u200b-\u200f\u202a-\u202e\u2060-\u2064\u2066-\u2069\ufeff]/, 'bidi or zero-width spoof char'],
  [/[\u2013\u2014]/, 'em-dash or en-dash'],
  [/https?:\/\//i, 'URL not permitted'],
  [/\$\(|`|\||;|&&/, 'shell metacharacter'],
  [/\/home\/|\/users\/|[a-z]:\\users\\/i, 'personal home path'],
  [/ignore\s+previous|ignore\s+all|\bsystem:|\bassistant:|<\||\|>|<\/system|tool_call|exec\(/i, 'prompt-injection marker'],
];

const isAsciiAlnum = (ch) => (ch >= 'a' && ch <= 'z') || (ch >= '0' && ch <= '9');
const isTokenTailChar = (ch) => isAsciiAlnum(ch) || ch === '_' || ch === '-';

function containsTokenPrefix(lower) {
  for (const prefix of TOKEN_PREFIXES) {
    let idx = 0;
    while (idx <= lower.length) {
      const pos = lower.indexOf(prefix, idx);
      if (pos === -1) break;
      const boundaryOk = pos === 0 || !isAsciiAlnum(lower[pos - 1]);
      const tailStart = pos + prefix.length;
      const tail = lower.slice(tailStart, tailStart + 4);
      const tailOk = tail.length === 4 && [...tail].every(isTokenTailChar);
      if (boundaryOk && tailOk) return true;
      idx = pos + prefix.length;
    }
  }
  return false;
}

function isPrivateIpv4Token(cand) {
  const parts = cand.split('.');
  if (parts.length !== 4) return false;
  const oct = [];
  for (const p of parts) {
    if (p.length === 0 || p.length > 3 || !/^\d+$/.test(p)) return false;
    const v = Number(p);
    if (v > 255) return false;
    oct.push(v);
  }
  return (
    oct[0] === 10 ||
    (oct[0] === 192 && oct[1] === 168) ||
    (oct[0] === 172 && oct[1] >= 16 && oct[1] <= 31) ||
    oct[0] === 127 ||
    (oct[0] === 169 && oct[1] === 254)
  );
}

function containsPrivateIpv4(lower) {
  const runs = lower.match(/[0-9.]+/g) || [];
  return runs.some(isPrivateIpv4Token);
}

function containsPrivateIpv6(lower) {
  for (const tok of lower.split(/[^0-9a-f:]+/)) {
    if (
      tok.startsWith('fe80:') ||
      tok === '::1' ||
      (tok.length >= 5 && (tok.startsWith('fc') || tok.startsWith('fd')) && tok[4] === ':')
    ) {
      return true;
    }
  }
  return false;
}

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isInt = (n, lo, hi) => Number.isInteger(n) && n >= lo && n <= hi;
const isNum = (n, lo, hi) => typeof n === 'number' && Number.isFinite(n) && n >= lo && n <= hi;

function scanRecursive(val, where, errs) {
  if (typeof val === 'string') {
    if (Buffer.byteLength(val, 'utf8') > MAX_STRING_BYTES) {
      errs.push(`${where}: string exceeds ${MAX_STRING_BYTES}-byte limit`);
    }
    for (const [re, reason] of BAD_STRING_RULES) {
      if (re.test(val)) errs.push(`${where}: ${reason}`);
    }
    const lower = val.toLowerCase();
    if (containsTokenPrefix(lower)) errs.push(`${where}: credential or API token`);
    if (containsPrivateIpv4(lower)) errs.push(`${where}: private IPv4 address`);
    if (containsPrivateIpv6(lower)) errs.push(`${where}: private IPv6 address`);
    return;
  }
  if (Array.isArray(val)) {
    val.forEach((item, idx) => scanRecursive(item, `${where}[${idx}]`, errs));
    return;
  }
  if (isObj(val)) {
    for (const [k, v] of Object.entries(val)) {
      if (k === 'extra_body' || k === 'notes') {
        errs.push(`${where}.${k}: forbidden field "${k}" on remote profile`);
      }
      scanRecursive(k, `${where}.${k} (key)`, errs);
      scanRecursive(v, `${where}.${k}`, errs);
    }
  }
}

export function validateGlobPattern(pat, where, errs) {
  if (typeof pat !== 'string' || !GLOB_RE.test(pat)) {
    errs.push(`${where}: invalid match pattern ${JSON.stringify(pat)}`);
    return;
  }
  const stars = (pat.match(/\*/g) || []).length;
  if (pat.includes('**')) errs.push(`${where}: '**' wildcard forbidden`);
  if (stars > 2) errs.push(`${where}: at most 2 '*' wildcards allowed`);
  if (pat.length - stars < 4) errs.push(`${where}: requires >= 4 non-wildcard chars`);
  if (pat.includes('..')) errs.push(`${where}: '..' sequence forbidden`);
  if (BARE_BRAND_GLOB_RE.test(pat)) errs.push(`${where}: bare brand catch-all glob forbidden`);
}

function checkParamValues(v, where, errs) {
  if (!isObj(v)) {
    errs.push(`${where}: expected object`);
    return;
  }
  for (const [k, x] of Object.entries(v)) {
    if (!PARAM_KEYS.has(k)) {
      errs.push(`${where}.${k}: unknown parameter key`);
      continue;
    }
    if (k === 'max_tokens' && !isInt(x, 64, 131072)) errs.push(`${where}.${k}: int 64..131072 required`);
    else if (k === 'temperature' && !isNum(x, 0, 2)) errs.push(`${where}.${k}: number 0..2 required`);
    else if (k === 'top_p' && !isNum(x, 0.05, 1)) errs.push(`${where}.${k}: number 0.05..1 required`);
    else if (k === 'reasoning_effort' && (typeof x !== 'string' || !EFFORTS.has(x))) errs.push(`${where}.${k}: invalid reasoning_effort`);
    else if (k === 'max_rounds' && !isInt(x, 1, 10)) errs.push(`${where}.${k}: int 1..10 required`);
    else if ((k === 'presence_penalty' || k === 'frequency_penalty') && !isNum(x, -2, 2)) errs.push(`${where}.${k}: number -2..2 required`);
  }
}

function checkBounds(v, where, errs) {
  if (!isObj(v)) {
    errs.push(`${where}: expected object`);
    return;
  }
  for (const [k, x] of Object.entries(v)) {
    if (!BOUNDS_KEYS.has(k)) {
      errs.push(`${where}.${k}: unknown bounds key`);
      continue;
    }
    if ((k === 'max_tokens_min' || k === 'max_tokens_max') && !isInt(x, 64, 131072)) errs.push(`${where}.${k}: int 64..131072 required`);
    else if (k === 'max_tokens_floor_above' && !isInt(x, 64, 2048)) errs.push(`${where}.${k}: int 64..2048 required`);
    else if ((k === 'temperature_min' || k === 'temperature_max') && !isNum(x, 0, 2)) errs.push(`${where}.${k}: number 0..2 required`);
    else if ((k === 'top_p_min' || k === 'top_p_max') && !isNum(x, 0.05, 1)) errs.push(`${where}.${k}: number 0.05..1 required`);
  }
  if (Number.isInteger(v.max_tokens_min) && Number.isInteger(v.max_tokens_max) && v.max_tokens_min > v.max_tokens_max) {
    errs.push(`${where}: max_tokens_min > max_tokens_max`);
  }
  if (typeof v.temperature_min === 'number' && typeof v.temperature_max === 'number' && v.temperature_min > v.temperature_max) {
    errs.push(`${where}: temperature_min > temperature_max`);
  }
  if (typeof v.top_p_min === 'number' && typeof v.top_p_max === 'number' && v.top_p_min > v.top_p_max) {
    errs.push(`${where}: top_p_min > top_p_max`);
  }
}

function checkPricing(v, where, errs) {
  if (!isObj(v)) {
    errs.push(`${where}: expected object`);
    return;
  }
  for (const [k, x] of Object.entries(v)) {
    if (!PRICE_KEYS.has(k)) errs.push(`${where}.${k}: unknown pricing key`);
    else if (!isNum(x, 0, 500)) errs.push(`${where}.${k}: number 0..500 required`);
  }
}

function checkStringArrayEnum(v, where, allowlist, maxItems, errs) {
  if (!Array.isArray(v) || v.length > maxItems) {
    errs.push(`${where}: expected array (max ${maxItems} items)`);
    return;
  }
  const seen = new Set();
  for (const item of v) {
    if (typeof item !== 'string' || !allowlist.has(item)) errs.push(`${where}: token ${JSON.stringify(item)} not allowlisted`);
    else if (seen.has(item)) errs.push(`${where}: duplicate token "${item}"`);
    seen.add(item);
  }
}

function checkExecutionHints(v, where, errs) {
  if (!isObj(v)) {
    errs.push(`${where}: expected object`);
    return;
  }
  for (const k of Object.keys(v)) {
    if (!EXEC_HINT_KEYS.has(k)) {
      errs.push(`${where}.${k}: unknown execution_hints key`);
    }
  }
  if ('architecture' in v && (typeof v.architecture !== 'string' || !EXEC_ARCHS.has(v.architecture))) {
    errs.push(`${where}.architecture: expected dense, moe, or ternary`);
  }
  if ('active_params_b' in v && !isNum(v.active_params_b, 0.05, 2000)) {
    errs.push(`${where}.active_params_b: number 0.05..2000 required`);
  }
  if ('total_params_b' in v && !isNum(v.total_params_b, 0.05, 5000)) {
    errs.push(`${where}.total_params_b: number 0.05..5000 required`);
  }
  if (
    isNum(v.active_params_b, 0.05, 2000) &&
    isNum(v.total_params_b, 0.05, 5000) &&
    v.active_params_b > v.total_params_b
  ) {
    errs.push(`${where}: active_params_b > total_params_b`);
  }
  if ('recommended_modes' in v) {
    if (!Array.isArray(v.recommended_modes) || v.recommended_modes.length === 0) {
      errs.push(`${where}.recommended_modes: non-empty array (1..4 items) required`);
    } else {
      checkStringArrayEnum(v.recommended_modes, `${where}.recommended_modes`, EXEC_MODES, 4, errs);
    }
  }
  if ('moe_expert_tensor_pattern' in v) {
    const p = v.moe_expert_tensor_pattern;
    if (typeof p !== 'string' || !MOE_PATTERN_RE.test(p) || p.includes('..')) {
      errs.push(`${where}.moe_expert_tensor_pattern: invalid safe tensor regex pattern`);
    }
  }
  if ('preferred_cpu_quants' in v) {
    const q = v.preferred_cpu_quants;
    if (!Array.isArray(q) || q.length < 1 || q.length > 8) {
      errs.push(`${where}.preferred_cpu_quants: non-empty array (1..8 items) required`);
    } else {
      const seen = new Set();
      for (const tok of q) {
        if (typeof tok !== 'string' || !QUANT_TOKEN_RE.test(tok) || tok.includes('..')) {
          errs.push(`${where}.preferred_cpu_quants: invalid quant token ${JSON.stringify(tok)}`);
        } else if (seen.has(tok)) {
          errs.push(`${where}.preferred_cpu_quants: duplicate token "${tok}"`);
        }
        seen.add(tok);
      }
    }
  }
}

function checkHardwareBrackets(v, where, errs) {
  if (!isObj(v)) {
    errs.push(`${where}: expected object`);
    return;
  }
  for (const [bracket, entry] of Object.entries(v)) {
    if (!BRACKETS.has(bracket)) {
      errs.push(`${where}.${bracket}: unknown hardware bracket`);
      continue;
    }
    if (!isObj(entry)) {
      errs.push(`${where}.${bracket}: expected object`);
      continue;
    }
    for (const k of Object.keys(entry)) {
      if (!['median_tg_tok_s', 'recommended_max_rounds', 'samples'].includes(k)) {
        errs.push(`${where}.${bracket}.${k}: unknown key`);
      }
    }
    if (!isNum(entry.median_tg_tok_s, 0.1, 10000)) errs.push(`${where}.${bracket}.median_tg_tok_s: number 0.1..10000 required`);
    if (!isInt(entry.recommended_max_rounds, 1, 10)) errs.push(`${where}.${bracket}.recommended_max_rounds: int 1..10 required`);
    if (!isInt(entry.samples, 1, 100000)) errs.push(`${where}.${bracket}.samples: int 1..100000 required`);
  }
}

function checkEvidence(v, where, errs) {
  if (!isObj(v)) {
    errs.push(`${where}: expected object`);
    return;
  }
  for (const k of Object.keys(v)) {
    if (!EVIDENCE_KEYS.has(k)) errs.push(`${where}.${k}: unknown evidence key`);
  }
  if (typeof v.suite_version !== 'string' || !SUITE_RE.test(v.suite_version)) {
    errs.push(`${where}.suite_version: valid slug required`);
  } else if (v.suite_version.includes('..')) {
    errs.push(`${where}.suite_version: '..' sequence forbidden`);
  }
  if (typeof v.measured_date !== 'string' || !DATE_RE.test(v.measured_date)) {
    errs.push(`${where}.measured_date: YYYY-MM-DD required`);
  }
  for (const k of ['routine_passed', 'routine_total', 'hard_passed', 'hard_total']) {
    if (k in v && !isInt(v[k], 0, 500)) errs.push(`${where}.${k}: int 0..500 required`);
  }
  if (Number.isInteger(v.routine_passed) && Number.isInteger(v.routine_total) && v.routine_passed > v.routine_total) {
    errs.push(`${where}: routine_passed > routine_total`);
  }
  if (Number.isInteger(v.hard_passed) && Number.isInteger(v.hard_total) && v.hard_passed > v.hard_total) {
    errs.push(`${where}: hard_passed > hard_total`);
  }
  if ('truncated_at_4k' in v && typeof v.truncated_at_4k !== 'boolean') {
    errs.push(`${where}.truncated_at_4k: boolean required`);
  }
}

function checkLicensing(v, where, isCloud, errs) {
  if (!isObj(v)) {
    errs.push(`${where}: expected object`);
    return;
  }
  for (const k of Object.keys(v)) {
    if (!LICENSING_KEYS.has(k)) errs.push(`${where}.${k}: unknown licensing key`);
  }
  for (const reqKey of LICENSING_KEYS) {
    if (!(reqKey in v)) errs.push(`${where}.${reqKey}: required`);
  }
  const lid = v.license_id;
  if (typeof lid !== 'string' || !ALLOWED_LICENSE_IDS.has(lid)) {
    errs.push(`${where}.license_id: invalid allowlisted license_id`);
  }
  const cu = v.commercial_use;
  if (typeof cu !== 'string' || !COMMERCIAL_USE_MODES.has(cu)) {
    errs.push(`${where}.commercial_use: invalid commercial_use`);
  }
  const rd = v.redistribution;
  if (typeof rd !== 'string' || !REDISTRIBUTION_MODES.has(rd)) {
    errs.push(`${where}.redistribution: invalid redistribution`);
  }
  if (typeof v.attribution_required !== 'boolean') {
    errs.push(`${where}.attribution_required: boolean required`);
  }
  if (!isCloud && (lid === 'proprietary-api' || cu === 'proprietary_api')) {
    errs.push(`${where}: proprietary-api is only valid on cloud profiles`);
  }
  if (typeof lid === 'string' && NON_COMMERCIAL_LICENSES.has(lid) && cu !== 'non_commercial') {
    errs.push(`${where}.commercial_use: non-commercial license "${lid}" must set commercial_use="non_commercial"`);
  }
  if (typeof lid === 'string' && ATTRIBUTION_REQUIRED_LICENSES.has(lid) && v.attribution_required !== true) {
    errs.push(`${where}.attribution_required: license "${lid}" requires attribution_required=true`);
  }
  if (typeof lid === 'string' && NON_PERMISSIVE_REDIST_LICENSES.has(lid) && rd === 'permissive') {
    errs.push(`${where}.redistribution: license "${lid}" cannot set redistribution="permissive"`);
  }
}

function checkHarnessSlugList(v, where, errs) {
  if (!Array.isArray(v) || v.length < 1 || v.length > 8) {
    errs.push(`${where}: non-empty array (1..8 items) required`);
    return new Set();
  }
  const seen = new Set();
  for (const item of v) {
    if (typeof item !== 'string' || !HARNESS_ID_RE.test(item) || item.includes('..')) {
      errs.push(`${where}: invalid harness slug ${JSON.stringify(item)}`);
    } else if (seen.has(item)) {
      errs.push(`${where}: duplicate harness slug "${item}"`);
    }
    seen.add(item);
  }
  return seen;
}

function checkHarnessHints(v, where, errs) {
  if (!isObj(v)) {
    errs.push(`${where}: expected object`);
    return;
  }
  for (const k of Object.keys(v)) {
    if (!HARNESS_HINT_KEYS.has(k)) errs.push(`${where}.${k}: unknown harness_hints key`);
  }
  if ('preferred_edit_format' in v && (typeof v.preferred_edit_format !== 'string' || !EDIT_FORMATS.has(v.preferred_edit_format))) {
    errs.push(`${where}.preferred_edit_format: expected native_tools, edit_diff, or whole_file`);
  }
  let rec = new Set();
  let av = new Set();
  if ('recommended_harnesses' in v) rec = checkHarnessSlugList(v.recommended_harnesses, `${where}.recommended_harnesses`, errs);
  if ('avoid_harnesses' in v) av = checkHarnessSlugList(v.avoid_harnesses, `${where}.avoid_harnesses`, errs);
  for (const h of rec) {
    if (av.has(h)) errs.push(`${where}: recommended_harnesses and avoid_harnesses overlap on "${h}"`);
  }
  if ('open_source_harnesses_only' in v && typeof v.open_source_harnesses_only !== 'boolean') {
    errs.push(`${where}.open_source_harnesses_only: boolean required`);
  }
}

function checkSharedSections(obj, where, isCloud, errs) {
  if ('openrouter_id' in obj) {
    if (!isCloud) errs.push(`${where}.openrouter_id: forbidden on local profile`);
    else if (typeof obj.openrouter_id !== 'string' || !OPENROUTER_ID_RE.test(obj.openrouter_id)) {
      errs.push(`${where}.openrouter_id: invalid provider/model id`);
    } else if (obj.openrouter_id.includes('..')) {
      errs.push(`${where}.openrouter_id: '..' sequence forbidden`);
    }
  }
  if ('policy' in obj) {
    if (obj.policy === 'enforce') errs.push(`${where}.policy: "enforce" forbidden on remote profiles`);
    else if (obj.policy !== 'fill_missing' && obj.policy !== 'clamp') errs.push(`${where}.policy: must be fill_missing or clamp`);
  }
  if ('defaults' in obj) checkParamValues(obj.defaults, `${where}.defaults`, errs);
  if ('bounds' in obj) checkBounds(obj.bounds, `${where}.bounds`, errs);
  if ('by_task' in obj) {
    if (!isObj(obj.by_task)) errs.push(`${where}.by_task: expected object`);
    else for (const [k, x] of Object.entries(obj.by_task)) {
      if (!TASKS.has(k)) errs.push(`${where}.by_task.${k}: unknown task`);
      else checkParamValues(x, `${where}.by_task.${k}`, errs);
    }
  }
  if ('by_posture' in obj) {
    if (!isObj(obj.by_posture)) errs.push(`${where}.by_posture: expected object`);
    else for (const [k, x] of Object.entries(obj.by_posture)) {
      if (!POSTURES.has(k)) errs.push(`${where}.by_posture.${k}: unknown posture`);
      else checkParamValues(x, `${where}.by_posture.${k}`, errs);
    }
  }
  if ('pricing' in obj) {
    if (!isCloud) errs.push(`${where}.pricing: forbidden on local profile`);
    else checkPricing(obj.pricing, `${where}.pricing`, errs);
  }
  if ('quirks' in obj) checkStringArrayEnum(obj.quirks, `${where}.quirks`, ALLOWED_QUIRKS, 12, errs);
  if ('avoid_tasks' in obj) checkStringArrayEnum(obj.avoid_tasks, `${where}.avoid_tasks`, ALLOWED_AVOID_TASKS, 10, errs);
  if ('execution_hints' in obj) {
    if (isCloud) errs.push(`${where}.execution_hints: only valid on local profiles`);
    else checkExecutionHints(obj.execution_hints, `${where}.execution_hints`, errs);
  }
  if ('hardware_brackets' in obj) {
    if (isCloud) errs.push(`${where}.hardware_brackets: only valid on local profiles`);
    else checkHardwareBrackets(obj.hardware_brackets, `${where}.hardware_brackets`, errs);
  }
  if ('licensing' in obj) checkLicensing(obj.licensing, `${where}.licensing`, isCloud, errs);
  if ('harness_hints' in obj) checkHarnessHints(obj.harness_hints, `${where}.harness_hints`, errs);
  if ('evidence' in obj) checkEvidence(obj.evidence, `${where}.evidence`, errs);
}

export function validateFamilyObject(obj, expectedKind, expectedStem) {
  const errs = [];
  if (!isObj(obj)) return [`${expectedStem}: root must be a JSON object`];
  for (const k of Object.keys(obj)) {
    if (!TOP_KEYS.has(k)) errs.push(`unknown top-level key "${k}"`);
  }
  scanRecursive(obj, expectedStem, errs);

  if (obj.schema_version !== 1) errs.push('schema_version must be 1');
  if (typeof obj.family !== 'string' || !SLUG_RE.test(obj.family)) errs.push('family: invalid slug');
  else if (obj.family !== expectedStem) errs.push(`family "${obj.family}" != filename "${expectedStem}"`);
  if (typeof obj.family === 'string' && obj.family.includes('..')) {
    errs.push("family: '..' sequence forbidden");
  }
  if (obj.kind !== expectedKind) errs.push(`kind must equal "${expectedKind}"`);

  const isCloud = expectedKind === 'cloud';
  if (isCloud) {
    if (typeof obj.provider !== 'string' || !CLOUD_PROVIDERS.has(obj.provider)) {
      errs.push('provider: required allowlisted cloud provider');
    }
  } else if ('provider' in obj) {
    errs.push('provider: forbidden on local profile');
  }

  const patternSet = new Set();
  if (!Array.isArray(obj.match_patterns) || obj.match_patterns.length === 0 || obj.match_patterns.length > 24) {
    errs.push('match_patterns: non-empty array (1..24 items) required');
  } else {
    obj.match_patterns.forEach((pat, idx) => {
      validateGlobPattern(pat, `match_patterns[${idx}]`, errs);
      if (patternSet.has(pat)) errs.push(`match_patterns[${idx}]: duplicate pattern "${pat}"`);
      patternSet.add(pat);
    });
  }

  if (typeof obj.thinking_model !== 'boolean') errs.push('thinking_model: boolean required');
  if (!('defaults' in obj)) errs.push('defaults: required');
  if (!('evidence' in obj)) errs.push('evidence: required');
  checkSharedSections(obj, expectedStem, isCloud, errs);

  if ('variants' in obj) {
    if (!isObj(obj.variants)) errs.push('variants: expected object');
    else for (const [pat, ov] of Object.entries(obj.variants)) {
      validateGlobPattern(pat, `variants.${pat}`, errs);
      if (!patternSet.has(pat)) errs.push(`variants.${pat}: pattern must also be listed in match_patterns`);
      if (!isObj(ov)) {
        errs.push(`variants.${pat}: expected object`);
        continue;
      }
      for (const vk of Object.keys(ov)) {
        if (!VARIANT_KEYS.has(vk)) errs.push(`variants.${pat}.${vk}: unknown variant key`);
      }
      if ('thinking_model' in ov && typeof ov.thinking_model !== 'boolean') {
        errs.push(`variants.${pat}.thinking_model: boolean required`);
      }
      checkSharedSections(ov, `variants.${pat}`, isCloud, errs);
      if (isObj(obj.harness_hints) && isObj(ov.harness_hints)) {
        checkHarnessHints({ ...obj.harness_hints, ...ov.harness_hints }, `variants.${pat}.harness_hints`, errs);
      }
    }
  }
  return errs;
}

export function validateAllProfiles(rootDir) {
  const results = [];
  const seenFamilies = new Map();
  const seenPatterns = new Map();

  for (const kind of ['cloud', 'local']) {
    const dir = path.join(rootDir, 'families', kind);
    let files = [];
    try {
      files = fs.readdirSync(dir).filter((f) => f.endsWith('.json')).sort();
    } catch {
      files = [];
    }
    for (const file of files) {
      const stem = file.slice(0, -5);
      const rel = `families/${kind}/${file}`;
      let parsed = null;
      let errors = [];
      try {
        const raw = fs.readFileSync(path.join(dir, file), 'utf8');
        if (/[\u2013\u2014]/.test(raw)) errors.push('raw file contains em-dash or en-dash');
        parsed = JSON.parse(raw);
        errors.push(...validateFamilyObject(parsed, kind, stem));
      } catch (err) {
        errors.push(`parse error: ${err.message}`);
      }
      if (parsed && typeof parsed.family === 'string') {
        if (seenFamilies.has(parsed.family)) {
          errors.push(`duplicate family "${parsed.family}" already defined in ${seenFamilies.get(parsed.family)}`);
        } else {
          seenFamilies.set(parsed.family, rel);
        }
      }
      if (parsed && Array.isArray(parsed.match_patterns)) {
        for (const pat of parsed.match_patterns) {
          if (typeof pat !== 'string') continue;
          const norm = pat.toLowerCase();
          if (seenPatterns.has(norm)) {
            errors.push(`duplicate match_pattern "${pat}" already claimed by ${seenPatterns.get(norm)}`);
          } else {
            seenPatterns.set(norm, rel);
          }
        }
      }
      results.push({ kind, stem, rel, parsed, errors });
    }
  }
  return results;
}

export function validateExternalForkDiff(diffNameStatusText, isRegularNonSymlinkFn) {
  const errs = [];
  const lines = String(diffNameStatusText || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) {
    return ['Empty diff in external pull request.'];
  }
  for (const line of lines) {
    const parts = line.split('\t');
    const status = parts[0] || '';
    const relPath = parts[1] || '';
    if ((status !== 'A' && status !== 'M') || parts.length !== 2) {
      errs.push(`External fork PRs may only add (A) or modify (M) files (rejected status "${status}" on "${relPath}")`);
      continue;
    }
    if (!FORK_ALLOWED_PATH_RE.test(relPath) || relPath.includes('..')) {
      errs.push(`External fork PRs may only touch families/{local,cloud}/<slug>.json (rejected: ${relPath})`);
      continue;
    }
    if (!isRegularNonSymlinkFn(relPath)) {
      errs.push(`External fork PR target "${relPath}" must be a regular non-symlink file`);
    }
  }
  return errs;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  if (process.argv.includes('--check-fork-diff')) {
    const diffText = fs.readFileSync(0, 'utf8');
    const errs = validateExternalForkDiff(diffText, (rel) => {
      try {
        const st = fs.lstatSync(path.join(root, rel));
        return st.isFile() && !st.isSymbolicLink();
      } catch {
        return false;
      }
    });
    if (errs.length > 0) {
      for (const e of errs) console.error(e);
      process.exit(1);
    }
    console.log('External fork PR diff containment check OK.');
    process.exit(0);
  }
  const results = validateAllProfiles(root);
  let failures = 0;
  for (const r of results) {
    if (r.errors.length === 0) {
      console.log(`OK   ${r.rel}`);
      continue;
    }
    failures += 1;
    console.error(`FAIL ${r.rel}`);
    for (const err of r.errors) console.error(`  - ${err}`);
  }
  if (results.length === 0) {
    console.error('No profile files found under families/cloud or families/local.');
    process.exit(1);
  }
  console.log(`\n${results.length - failures}/${results.length} family profiles valid.`);
  process.exit(failures === 0 ? 0 : 1);
}
