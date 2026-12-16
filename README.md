# AirHelper Pages

Public GitHub Pages entry point for AirHelper status, downloads, announcements, and source indexes.

## Configuration snapshot

This repository is a static recovery and publication site, not a second configuration service.
Run `node scripts/publish-snapshot.mjs` with `AIRHELPER_API_ORIGIN` and comma-separated
`AIRHELPER_LOCALES` during the release workflow. When that variable is omitted, the publisher
discovers every locale from the published `site-config`; an explicitly incomplete locale list is
rejected unless `AIRHELPER_ALLOW_PARTIAL_LOCALES=true` is set for a deliberate non-production preview.
The included manual GitHub Actions workflow
reads `AIRHELPER_API_ORIGIN` from an organization/repository variable and commits the generated
public artifact. The script reads the published
`/api/public/v1/bootstrap` response from Xboard's AirHelper module and writes the public
`snapshots/{locale}.json` artifacts and an index. It refuses to generate an artifact from the validation/default response.
`AIRHELPER_API_ORIGIN` must be a bare HTTPS origin without credentials, query, fragment, or path;
the publisher rejects HTTP and malformed origins before making a request.
Each artifact carries the server-provided `snapshot_hash`, resource revisions, resource `content_hash` values and ETag;
`snapshots/index.json` records the same metadata so an operator can verify which published
revision was copied to the recovery site.
The workflow runs `scripts/validate-snapshots.mjs` before committing; it rejects missing locales,
hash/ETag mismatches, unpublished/partial resources, or a snapshot that is not present in the published locale registry.
The same workflow runs `scripts/test-publisher-origin.mjs` without network access to ensure the
publisher rejects HTTP, credentials, paths, query strings and fragments in `AIRHELPER_API_ORIGIN`.

The publishing workflow has `contents: write` because it commits generated snapshots. Protect the
workflow with GitHub environment reviewers and restrict `AIRHELPER_API_ORIGIN` to an organization or
environment variable; do not move it into a repository file or accept it as an arbitrary workflow
input. A successful snapshot validation is a content-integrity check, not production release approval.

The committed HTML remains usable if the snapshot is unavailable, but its fallback links are only
technical recovery links. Production brand, content, and entry URLs must come from the generated
snapshot. Each locale snapshot includes the same public i18n catalog and validated brand tokens used
by the main Website, so the recovery site does not become a second translation or theme source.
The runtime repeats the published-resource checks before rendering; a tampered or partial snapshot
falls back to a minimal technical recovery shell instead of showing product claims.
Never put credentials, subscription URLs, internal hostnames, or admin links in it.

Snapshot-provided external links are HTTPS-only. Same-origin links may use the current protocol
for local preview, but an external `http://` value is rejected. GitHub Pages should also send
equivalent response headers through the hosting configuration where possible:

```text
Content-Security-Policy: default-src 'self'; base-uri 'self'; object-src 'none'; frame-ancestors 'none'; form-action 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: https://<approved-image-origin>; connect-src 'self'
Referrer-Policy: strict-origin-when-cross-origin
X-Content-Type-Options: nosniff
Permissions-Policy: camera=(), microphone=(), geolocation=()
```
