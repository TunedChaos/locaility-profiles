// scripts/build-bundle.mjs
// SPDX-License-Identifier: MIT
// Deterministically compiles validated families/{cloud,local}/*.json into
// dist/profiles-v1.json and dist/SHA256SUMS.

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateAllProfiles } from './validate-profiles.mjs';

const MERGE_PARAM_FIELDS = ['defaults', 'bounds', 'pricing'];
const MERGE_MAP_FIELDS = ['by_task', 'by_posture', 'hardware_brackets'];

function deepSort(value) {
  if (Array.isArray(value)) return value.map(deepSort);
  if (value !== null && typeof value === 'object') {
    const out = {};
    for (const key of Object.keys(value).sort()) {
      out[key] = deepSort(value[key]);
    }
    return out;
  }
  return value;
}

function mergeParamMap(baseMap, overrideMap) {
  if (!baseMap && !overrideMap) return undefined;
  const out = {};
  for (const [k, v] of Object.entries(baseMap || {})) out[k] = { ...v };
  for (const [k, v] of Object.entries(overrideMap || {})) {
    out[k] = { ...(out[k] || {}), ...v };
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

function compilePatternEntry(familyObj, pattern) {
  const variant = (familyObj.variants && familyObj.variants[pattern]) || {};
  const entry = {
    family: familyObj.family,
    kind: familyObj.kind,
    thinking_model: 'thinking_model' in variant ? variant.thinking_model : familyObj.thinking_model,
    policy: variant.policy || familyObj.policy || 'fill_missing',
  };
  if (familyObj.provider) entry.provider = familyObj.provider;

  for (const field of MERGE_PARAM_FIELDS) {
    const merged = { ...(familyObj[field] || {}), ...(variant[field] || {}) };
    if (Object.keys(merged).length > 0) entry[field] = merged;
  }
  for (const field of MERGE_MAP_FIELDS) {
    const merged = mergeParamMap(familyObj[field], variant[field]);
    if (merged) entry[field] = merged;
  }

  const quirks = variant.quirks || familyObj.quirks;
  if (Array.isArray(quirks) && quirks.length > 0) entry.quirks = [...quirks];
  const avoid = variant.avoid_tasks || familyObj.avoid_tasks;
  if (Array.isArray(avoid) && avoid.length > 0) entry.avoid_tasks = [...avoid];

  const execHints = { ...(familyObj.execution_hints || {}), ...(variant.execution_hints || {}) };
  if (Object.keys(execHints).length > 0) entry.execution_hints = execHints;

  const licensing = variant.licensing || familyObj.licensing;
  if (licensing) entry.licensing = { ...licensing };

  const harnessHints = { ...(familyObj.harness_hints || {}), ...(variant.harness_hints || {}) };
  if (Object.keys(harnessHints).length > 0) entry.harness_hints = harnessHints;

  const facets = variant.facets || familyObj.facets;
  if (Array.isArray(facets) && facets.length > 0) entry.facets = [...facets];
  const modalities = variant.modalities || familyObj.modalities;
  if (Array.isArray(modalities) && modalities.length > 0) entry.modalities = [...modalities];

  const evidence = variant.evidence || familyObj.evidence;
  if (evidence) entry.evidence = { ...evidence };

  return deepSort(entry);
}

export function compileBundle(rootDir, versionOverride) {
  const results = validateAllProfiles(rootDir);
  const failed = results.filter((r) => r.errors.length > 0);
  if (failed.length > 0) {
    const lines = failed.flatMap((r) => [
      `FAIL ${r.rel}`,
      ...r.errors.map((e) => `  - ${e}`),
    ]);
    throw new Error(`Validation failed before bundle build:\n${lines.join('\n')}`);
  }
  if (results.length === 0) {
    throw new Error('No family profile files found.');
  }

  let latestDate = '2026-01-01';
  const profiles = {};
  for (const r of results) {
    const obj = r.parsed;
    const d = obj.evidence && obj.evidence.measured_date;
    if (typeof d === 'string' && d > latestDate) latestDate = d;
    for (const pat of obj.match_patterns) {
      profiles[pat] = compilePatternEntry(obj, pat);
    }
  }

  const bundleVersion = versionOverride || latestDate.replace(/-/g, '.');
  const sortedProfiles = deepSort(profiles);
  const bundle = {
    schema_version: 1,
    bundle_version: bundleVersion,
    generated_from: 'TunedChaos/locaility-profiles',
    family_count: results.length,
    pattern_count: Object.keys(sortedProfiles).length,
    profiles: sortedProfiles,
  };

  const jsonText = `${JSON.stringify(bundle, null, 2)}\n`;
  const sha256 = crypto.createHash('sha256').update(jsonText, 'utf8').digest('hex');
  const checksumsText = `${sha256}  profiles-v1.json\n`;
  return { bundle, jsonText, sha256, checksumsText };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const args = process.argv.slice(2);
  const checkOnly = args.includes('--check');
  const versionIdx = args.indexOf('--version');
  const versionOverride = versionIdx >= 0 ? args[versionIdx + 1] : undefined;
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

  const first = compileBundle(root, versionOverride);
  if (checkOnly) {
    const second = compileBundle(root, versionOverride);
    if (first.sha256 !== second.sha256) {
      console.error('Non-deterministic bundle output detected!');
      process.exit(1);
    }
    console.log(
      `Bundle check OK: ${first.bundle.family_count} families, ` +
      `${first.bundle.pattern_count} patterns, sha256=${first.sha256.slice(0, 16)}...`,
    );
    process.exit(0);
  }

  const distDir = path.join(root, 'dist');
  fs.mkdirSync(distDir, { recursive: true });
  fs.writeFileSync(path.join(distDir, 'profiles-v1.json'), first.jsonText, 'utf8');
  fs.writeFileSync(path.join(distDir, 'SHA256SUMS'), first.checksumsText, 'utf8');
  console.log(
    `Built dist/profiles-v1.json (${first.bundle.family_count} families, ` +
    `${first.bundle.pattern_count} patterns, v${first.bundle.bundle_version})`,
  );
  console.log(`SHA256: ${first.sha256}`);
}
