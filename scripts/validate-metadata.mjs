// scripts/validate-metadata.mjs
// SPDX-License-Identifier: MIT
// Structured validator helpers for model licensing, harness_hints, hierarchical
// specialty facets, and input/output modalities in TunedChaos/locaility-profiles.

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
const FACET_PATH_RE = /^[a-z0-9][a-z0-9_-]{0,47}(\/[a-z0-9][a-z0-9_-]{0,47}){0,3}$/;
export const ALLOWED_MODALITIES = new Set([
  'text', 'image_in', 'audio_in', 'video_in', 'mesh_3d_in',
  'image_out', 'audio_out', 'video_out', 'mesh_3d_out', 'action_out',
  'tool_calling', 'gui_grounding', 'structured_json',
  'embeddings', 'rerank',
]);

const isObj = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);

export function checkLicensing(v, where, isCloud, errs) {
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

export function checkHarnessHints(v, where, errs) {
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

export function checkFacets(v, where, errs) {
  if (!Array.isArray(v) || v.length === 0 || v.length > 32) {
    errs.push(`${where}: non-empty array (1..32 items) required`);
    return;
  }
  const seen = new Set();
  v.forEach((f, idx) => {
    if (typeof f !== 'string' || !FACET_PATH_RE.test(f) || f.includes('..')) {
      errs.push(`${where}[${idx}]: invalid canonical facet path`);
    } else if (seen.has(f)) {
      errs.push(`${where}[${idx}]: duplicate facet "${f}"`);
    } else {
      seen.add(f);
    }
  });
}

export function checkModalities(v, where, errs) {
  if (!Array.isArray(v) || v.length === 0 || v.length > 15) {
    errs.push(`${where}: non-empty array (1..15 items) required`);
    return;
  }
  const seen = new Set();
  v.forEach((m, idx) => {
    if (typeof m !== 'string' || !ALLOWED_MODALITIES.has(m)) {
      errs.push(`${where}[${idx}]: invalid modality token`);
    } else if (seen.has(m)) {
      errs.push(`${where}[${idx}]: duplicate modality "${m}"`);
    } else {
      seen.add(m);
    }
  });
}
