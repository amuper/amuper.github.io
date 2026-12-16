import { readFile } from 'node:fs/promises';

const indexPath = process.argv[2] || 'snapshots/index.json';
const index = JSON.parse(await readFile(indexPath, 'utf8'));

if (index.schema_version !== 2 || !Array.isArray(index.locales) || !Array.isArray(index.snapshots)) {
  throw new Error('Snapshot index must use schema_version 2 with locales and snapshots.');
}
if (index.locales.length === 0 || index.locales.length !== index.snapshots.length) {
  throw new Error('Snapshot index must describe a non-empty, one-to-one locale set.');
}

const hashPattern = /^[a-f0-9]{64}$/i;
const requiredResources = [
  'site', 'i18n', 'content', 'capabilities', 'flags', 'releases', 'notices',
  'service_status', 'service_locations',
];
const listedLocaleKeys = index.locales.map((locale) => String(locale).replace(/_/g, '-').toLowerCase());
if (new Set(listedLocaleKeys).size !== listedLocaleKeys.length) {
  throw new Error('Snapshot index contains duplicate locales.');
}
const localeKeys = new Set();
for (const entry of index.snapshots) {
  if (!entry || typeof entry.locale !== 'string' || !entry.locale.trim()) {
    throw new Error('Snapshot index contains an invalid locale entry.');
  }
  const localeKey = entry.locale.replace(/_/g, '-').toLowerCase();
  if (!listedLocaleKeys.includes(localeKey)) throw new Error(`Snapshot locale is missing from index.locales: ${entry.locale}`);
  if (localeKeys.has(localeKey)) throw new Error(`Duplicate snapshot locale: ${entry.locale}`);
  localeKeys.add(localeKey);
  if (!hashPattern.test(String(entry.snapshot_hash || ''))) {
    throw new Error(`Invalid snapshot_hash in index for ${entry.locale}.`);
  }
  if (typeof entry.etag !== 'string' || entry.etag.trim() === '') {
    throw new Error(`Missing ETag in index for ${entry.locale}.`);
  }

  const snapshot = JSON.parse(await readFile(`snapshots/${entry.locale}.json`, 'utf8'));
  if (snapshot.schema_version !== 1 || snapshot.locale !== entry.locale) {
    throw new Error(`Snapshot metadata mismatch for ${entry.locale}.`);
  }
  if (!hashPattern.test(String(snapshot.snapshot_hash || '')) || snapshot.snapshot_hash !== entry.snapshot_hash) {
    throw new Error(`Snapshot hash mismatch for ${entry.locale}.`);
  }
  if (snapshot.etag !== entry.etag || !snapshot.revisions || typeof snapshot.revisions !== 'object') {
    throw new Error(`Snapshot revision metadata mismatch for ${entry.locale}.`);
  }
  for (const resource of requiredResources) {
    const metadata = snapshot.revisions[resource];
    if (metadata?.source !== 'published' || !Number.isInteger(metadata?.config_revision) || metadata.config_revision <= 0
      || !hashPattern.test(String(metadata?.content_hash || ''))) {
      throw new Error(`Snapshot ${entry.locale} contains an unpublished resource: ${resource}.`);
    }
  }
  if (snapshot.site?.status === 'validation' || !snapshot.site?.name) {
    throw new Error(`Snapshot ${entry.locale} is not a published site snapshot.`);
  }
  if (!Array.isArray(snapshot.site?.supported_locales) ||
      !snapshot.site.supported_locales.some((candidate) => String(candidate).replace(/_/g, '-').toLowerCase() === localeKey)) {
    throw new Error(`Snapshot ${entry.locale} is not present in its published locale registry.`);
  }
}

console.log(`Validated ${index.snapshots.length} AirHelper recovery snapshots.`);
