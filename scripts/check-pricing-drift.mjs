// scripts/check-pricing-drift.mjs
// SPDX-License-Identifier: MIT
// Compares cloud family pricing against public OpenRouter /api/v1/models rates
// (no API key required) and updates files when drift exceeds --threshold (1%).

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateFamilyObject } from './validate-profiles.mjs';

const OPENROUTER_MODELS_URL = 'https://openrouter.ai/api/v1/models';
const FETCH_TIMEOUT_MS = 15_000;
const MAX_PAYLOAD_BYTES = 10 * 1024 * 1024;

function parsePerMillion(raw) {
  if (raw === undefined || raw === null || raw === '') return null;
  const num = Number(raw);
  if (!Number.isFinite(num) || num < 0) return null;
  const per1m = Math.round(num * 1_000_000 * 1_000_000) / 1_000_000;
  return per1m <= 500 ? per1m : null;
}

function relativeDrift(oldVal, newVal) {
  if (oldVal === newVal) return 0;
  if (!Number.isFinite(oldVal) || oldVal === 0) return newVal === 0 ? 0 : 1;
  return Math.abs(newVal - oldVal) / Math.abs(oldVal);
}

function updatePricingBlock(target, livePricing, threshold, label, changes) {
  if (!target.pricing) target.pricing = {};
  const fields = [
    ['input_usd_per_1m', livePricing.input],
    ['output_usd_per_1m', livePricing.output],
    ['cached_input_usd_per_1m', livePricing.cached],
  ];
  let modified = false;
  for (const [key, liveVal] of fields) {
    if (liveVal === null) continue;
    const curVal = target.pricing[key];
    if (curVal === undefined || relativeDrift(curVal, liveVal) > threshold) {
      changes.push({ label, key, from: curVal ?? null, to: liveVal });
      target.pricing[key] = liveVal;
      modified = true;
    }
  }
  return modified;
}

async function fetchLivePricing() {
  const res = await fetch(OPENROUTER_MODELS_URL, {
    headers: { 'User-Agent': 'locaility-profiles-pricing-check/1.0' },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (!res.ok) {
    throw new Error(`OpenRouter models API returned HTTP ${res.status}`);
  }
  const declared = Number(res.headers.get('content-length'));
  if (Number.isFinite(declared) && declared > MAX_PAYLOAD_BYTES) {
    throw new Error(`OpenRouter models payload too large (${declared} bytes > ${MAX_PAYLOAD_BYTES})`);
  }
  const chunks = [];
  let totalBytes = 0;
  if (res.body) {
    for await (const chunk of res.body) {
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      totalBytes += buf.byteLength;
      if (totalBytes > MAX_PAYLOAD_BYTES) {
        throw new Error(`OpenRouter models payload exceeded ${MAX_PAYLOAD_BYTES} bytes`);
      }
      chunks.push(buf);
    }
  }
  const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  if (!body || !Array.isArray(body.data)) {
    throw new Error('Unexpected OpenRouter models payload');
  }
  const map = new Map();
  for (const m of body.data) {
    if (!m || typeof m.id !== 'string' || !m.pricing) continue;
    map.set(m.id, {
      input: parsePerMillion(m.pricing.prompt),
      output: parsePerMillion(m.pricing.completion),
      cached: parsePerMillion(m.pricing.input_cache_read),
    });
  }
  return map;
}

async function main() {
  const args = process.argv.slice(2);
  const dryRun = args.includes('--dry-run');
  const threshIdx = args.indexOf('--threshold');
  const threshold = threshIdx >= 0 ? Number(args[threshIdx + 1]) : 0.01;
  const summaryIdx = args.indexOf('--summary-out');
  const summaryOut = summaryIdx >= 0 ? args[summaryIdx + 1] : null;

  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const cloudDir = path.join(root, 'families', 'cloud');
  const liveMap = await fetchLivePricing();
  const files = fs.readdirSync(cloudDir).filter((f) => f.endsWith('.json')).sort();

  const changes = [];
  let filesUpdated = 0;

  for (const file of files) {
    const filePath = path.join(cloudDir, file);
    const stem = file.slice(0, -5);
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    let fileChanged = false;

    if (parsed.openrouter_id && liveMap.has(parsed.openrouter_id)) {
      if (updatePricingBlock(parsed, liveMap.get(parsed.openrouter_id), threshold, `${stem}`, changes)) {
        fileChanged = true;
      }
    }
    if (parsed.variants && typeof parsed.variants === 'object') {
      for (const [pat, ov] of Object.entries(parsed.variants)) {
        if (ov && ov.openrouter_id && liveMap.has(ov.openrouter_id)) {
          if (updatePricingBlock(ov, liveMap.get(ov.openrouter_id), threshold, `${stem} (${pat})`, changes)) {
            fileChanged = true;
          }
        }
      }
    }

    if (fileChanged) {
      const errs = validateFamilyObject(parsed, 'cloud', stem);
      if (errs.length > 0) {
        throw new Error(`Post-update validation failed for ${file}:\n${errs.join('\n')}`);
      }
      filesUpdated += 1;
      if (!dryRun) {
        fs.writeFileSync(filePath, `${JSON.stringify(parsed, null, 2)}\n`, 'utf8');
      }
    }
  }

  const lines = [
    changes.length === 0
      ? 'No cloud pricing drift above threshold detected.'
      : `Detected ${changes.length} pricing change(s) across ${filesUpdated} file(s):`,
  ];
  if (changes.length > 0) {
    lines.push('', '| Target | Field | Previous (USD/1M) | Updated (USD/1M) |', '| :--- | :--- | ---: | ---: |');
    for (const c of changes) {
      lines.push(`| \`${c.label}\` | \`${c.key}\` | ${c.from === null ? 'none' : c.from} | ${c.to} |`);
    }
  }
  const report = `${lines.join('\n')}\n`;
  console.log(report);
  if (summaryOut) fs.writeFileSync(summaryOut, report, 'utf8');
}

main().catch((err) => {
  console.error(err.message || err);
  process.exit(1);
});
