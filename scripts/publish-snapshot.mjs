import { mkdir, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';

const origin = String(process.env.AIRHELPER_API_ORIGIN || '').replace(/\/$/, '');
const configuredLocales = String(process.env.AIRHELPER_LOCALES || process.env.AIRHELPER_LOCALE || '')
  .split(',').map((value) => value.trim()).filter(Boolean);
const allowPartialLocales = process.env.AIRHELPER_ALLOW_PARTIAL_LOCALES === 'true';
const explicitOutput = process.env.AIRHELPER_SNAPSHOT_OUTPUT || '';

if (origin) {
  let parsedOrigin;
  try { parsedOrigin = new URL(origin); } catch { throw new Error('AIRHELPER_API_ORIGIN must be a valid HTTPS origin.'); }
  if (parsedOrigin.protocol !== 'https:' || parsedOrigin.username || parsedOrigin.password
    || parsedOrigin.pathname !== '/' || parsedOrigin.search || parsedOrigin.hash) {
    throw new Error('AIRHELPER_API_ORIGIN must be a bare HTTPS origin without credentials or a path.');
  }
}
const requiredResources = [
  'site', 'i18n', 'content', 'capabilities', 'flags', 'releases', 'notices',
  'service_status', 'service_locations',
];

const normalizeLocale = (value) => String(value || '').replace(/_/g, '-').toLowerCase();
const localeMatches = (left, right) => {
  const a = normalizeLocale(left);
  const b = normalizeLocale(right);
  return a === b || a.split('-')[0] === b.split('-')[0];
};

const assertPublishedBootstrap = (body, locale) => {
  const resources = body?.meta?.resources;
  if (!resources || typeof resources !== 'object') {
    throw new Error(`AirHelper bootstrap for ${locale} has no resource revision metadata.`);
  }
  for (const resource of requiredResources) {
    const metadata = resources[resource];
    if (metadata?.source !== 'published' || !Number.isInteger(metadata?.config_revision) || metadata.config_revision <= 0
      || !/^[a-f0-9]{64}$/i.test(String(metadata?.content_hash || ''))) {
      throw new Error(`AirHelper bootstrap for ${locale} is incomplete: ${resource} is not a published resource.`);
    }
  }
};

if (!origin) {
  throw new Error('AIRHELPER_API_ORIGIN is required; refusing to create a local fallback snapshot.');
}

async function fetchSnapshot(locale) {
  const response = await fetch(`${origin}/api/public/v1/bootstrap?locale=${encodeURIComponent(locale)}`, {
    headers: { Accept: 'application/json' }
  });
  if (!response.ok) throw new Error(`AirHelper bootstrap returned HTTP ${response.status} for ${locale}`);
  const body = await response.json();
  const data = body.data || {};
  const snapshotHash = body.meta?.snapshot_hash;
  if (!/^[a-f0-9]{64}$/i.test(String(snapshotHash || ''))) {
    throw new Error(`AirHelper bootstrap for ${locale} has no valid snapshot_hash.`);
  }
  assertPublishedBootstrap(body, locale || 'default');
  if (data.site?.status === 'validation' || !data.site?.name) {
    throw new Error(`AirHelper bootstrap for ${locale} is not a published site snapshot.`);
  }
  const site = data.site;
  const supportedLocales = Array.isArray(site.supported_locales) ? site.supported_locales : [];
  const localeSupported = supportedLocales.some((candidate) => localeMatches(candidate, locale));
  if (locale && supportedLocales.length > 0 && !localeSupported) {
    throw new Error(`Requested locale ${locale} is not enabled by the published site configuration.`);
  }
  const content = data.content || {};
  return {
    schema_version: 1,
    generated_at: new Date().toISOString(),
    source: 'airhelper-public-bootstrap',
    etag: response.headers.get('etag'),
    snapshot_hash: snapshotHash,
    locale: body.meta?.locale || locale,
    revisions: body.meta?.resources || {},
    site: {
      name: site.name,
      logo_url: site.logo_url || null,
      favicon_url: site.favicon_url || null,
      brand_tokens: site.brand_tokens || {},
      navigation: site.navigation || [],
      footer: site.footer || { links: [] },
      seo: site.seo || {},
      social_links: site.social_links || [],
      supported_locales: site.supported_locales || [],
      download_url: site.download_url || null,
      status_url: site.status_url || null,
      support_url: site.support_url || null,
      backup_site_url: site.backup_site_url || null,
      legal: site.legal || {},
      analytics: site.analytics || {},
    },
    i18n: data.i18n || { messages: {} },
    content: { blocks: content.blocks || {}, seo: content.seo || {} },
    service_status: data.service_status || { overall: 'unknown' },
    notices: data.notices || { items: [] },
    releases: data.releases || { items: [] },
    links: {
      client: site.download_url || null,
      notices: site.status_url || null,
      docs: site.support_url || null,
      organization: null
    }
  };
}

// Discover the complete locale registry from a published seed snapshot unless a
// caller explicitly supplied a locale set. A partial set must never replace the
// last complete recovery snapshot without an explicit override.
let requestedLocales = configuredLocales;
if (requestedLocales.length === 0) {
  const seed = await fetchSnapshot('');
  requestedLocales = Array.isArray(seed.site.supported_locales) && seed.site.supported_locales.length
    ? seed.site.supported_locales
    : [seed.locale];
}
requestedLocales = [...new Map(requestedLocales.map((locale) => [normalizeLocale(locale), locale])).values()];
const snapshots = await Promise.all(requestedLocales.map(fetchSnapshot));
const supportedLocales = [...new Set(snapshots.flatMap((snapshot) => snapshot.site.supported_locales || []))];
const requestedLocaleKeys = new Set(requestedLocales.map(normalizeLocale));
const missingLocales = supportedLocales.filter((locale) => !requestedLocaleKeys.has(normalizeLocale(locale)));
if (missingLocales.length > 0 && !allowPartialLocales) {
  throw new Error(`Requested locale set is incomplete; missing published locales: ${missingLocales.join(', ')}`);
}
for (const snapshot of snapshots) {
  const output = explicitOutput && requestedLocales.length === 1 ? explicitOutput : `snapshots/${snapshot.locale}.json`;
  await mkdir(dirname(output), { recursive: true });
  await writeFile(output, `${JSON.stringify(snapshot, null, 2)}\n`, 'utf8');
  console.log(`Wrote ${output} from ${origin}, locale=${snapshot.locale}`);
}
if (snapshots.length > 1 || !explicitOutput) {
  await mkdir('snapshots', { recursive: true });
  await writeFile('snapshots/index.json', `${JSON.stringify({
    schema_version: 2,
    generated_at: new Date().toISOString(),
    source: 'airhelper-public-bootstrap',
    locales: snapshots.map((item) => item.locale),
    snapshots: snapshots.map((item) => ({
      locale: item.locale,
      snapshot_hash: item.snapshot_hash,
      etag: item.etag,
      revisions: item.revisions,
    })),
  }, null, 2)}\n`, 'utf8');
}
