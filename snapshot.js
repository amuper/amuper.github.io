(async function () {
  const requiredResources = [
    'site', 'i18n', 'content', 'capabilities', 'flags', 'releases', 'notices',
    'service_status', 'service_locations',
  ];
  const fallback = {
    site: { name: 'AirHelper' },
    content: { blocks: {} },
    links: {
      client: 'https://github.com/amuper/FlClash',
      notices: 'https://github.com/amuper/Notices',
      docs: 'https://github.com/amuper/Docs',
      organization: 'https://github.com/amuper'
    }
  };

  function safeUrl(value, fallbackValue) {
    try {
      const url = new URL(value, window.location.href);
      const sameOrigin = url.origin === window.location.origin;
      const sameOriginProtocol = sameOrigin && url.protocol === window.location.protocol;
      return url.protocol === 'https:' || sameOriginProtocol ? url.href : fallbackValue;
    } catch (_) { return fallbackValue; }
  }

  function readContentValue(content, key) {
    if (!content || typeof content !== 'object' || typeof key !== 'string') return undefined;
    if (Object.prototype.hasOwnProperty.call(content, key)) return content[key];
    const read = (parts) => parts.reduce((value, part) => (
      value && typeof value === 'object' ? value[part] : undefined
    ), content);
    const direct = read(key.split('.'));
    if (direct !== undefined) return direct;
    return read(key.split('.').slice(1));
  }

  function apply(snapshot) {
    const data = snapshot || fallback;
    const site = data.site || fallback.site;
    const messages = (data.i18n && data.i18n.messages) || {};
    const translate = (key, fallback = key) => messages[key] || fallback;
    const blocks = (data.content && data.content.blocks) || {};
    const links = data.links || {
      client: site.download_url,
      notices: site.status_url,
      docs: site.support_url,
      organization: null
    };
    const tokens = site.brand_tokens || {};
    const tokenNames = {
      primary_color: '--airhelper-primary',
      secondary_color: '--airhelper-secondary',
      surface_color: '--airhelper-surface',
      text_color: '--airhelper-text',
      muted_text_color: '--airhelper-muted',
      radius: '--airhelper-radius'
    };
    Object.entries(tokenNames).forEach(([source, target]) => {
      const value = tokens[source];
      if (typeof value === 'string' && value.trim() !== '' && !/[;{}]/.test(value)) {
        document.documentElement.style.setProperty(target, value);
      }
    });
    if (typeof tokens.font_family === 'string' && !/[;{}]/.test(tokens.font_family)) {
      document.body.style.fontFamily = tokens.font_family;
    }
    document.documentElement.lang = data.locale || document.documentElement.lang;
    document.title = site.name || 'AirHelper';
    document.querySelectorAll('[data-site-name]').forEach((node) => { node.textContent = site.name || 'AirHelper'; });
    document.querySelectorAll('[data-i18n]').forEach((node) => {
      const key = node.dataset.i18n;
      if (messages[key]) node.textContent = messages[key];
    });
    if (site.seo?.title_key && messages[site.seo.title_key]) document.title = messages[site.seo.title_key];
    document.querySelectorAll('[data-content]').forEach((node) => {
      const value = readContentValue(blocks, node.dataset.content);
      if (typeof value === 'string') node.textContent = value;
    });
    if (typeof blocks.description === 'string') document.querySelector('#site-description').content = blocks.description;
    if (site.seo?.description_key && messages[site.seo.description_key]) {
      document.querySelector('#site-description').content = messages[site.seo.description_key];
    }
    const navigation = document.querySelector('nav[aria-label="Primary links"]');
    if (navigation && Array.isArray(site.navigation) && site.navigation.length) {
      navigation.replaceChildren(...site.navigation.filter((item) => item && item.visible !== false).map((item) => {
        const link = document.createElement('a');
        link.className = 'button';
        link.textContent = translate(item.label_key || item.key || '', item.label_key || item.key || '');
        link.href = safeUrl(item.url || item.anchor, '#');
        if (item.external) { link.target = '_blank'; link.rel = 'noopener noreferrer'; }
        return link;
      }));
    }
    const footer = document.querySelector('#footer-links');
    if (footer && Array.isArray(site.footer?.links)) {
      const footerItems = site.footer.links.filter((item) => item && item.visible !== false)
        .sort((left, right) => (left.sort_order || 0) - (right.sort_order || 0));
      footer.replaceChildren(...footerItems.map((item) => {
        const link = document.createElement('a');
        link.textContent = translate(item.label_key || item.key || '', item.label_key || item.key || '');
        link.href = safeUrl(item.url, '#');
        if (item.external) { link.target = '_blank'; link.rel = 'noopener noreferrer'; }
        return link;
      }));
    }
    [['#client-link', links.client], ['#tile-client', links.client], ['#tile-notices', links.notices],
      ['#tile-docs', links.docs], ['#tile-org', links.organization]].forEach(([selector, value]) => {
      const node = document.querySelector(selector);
      if (node) node.href = safeUrl(value, node.href);
    });
    const status = data.service_status || {};
    const statusKey = `status.${status.overall || 'unknown'}`;
    document.querySelector('#status-value').textContent = translate(statusKey, status.overall || 'unknown');
    document.querySelector('#status-detail').textContent = status.summary || '';
    const notices = (data.notices && data.notices.items) || [];
    const noticeList = document.querySelector('#notice-list');
    noticeList.replaceChildren(...(notices.length ? notices : [{ title: translate('empty.notices', 'No published notices.') }]).map((notice) => {
      const item = document.createElement('p'); item.textContent = notice.title || notice.summary || ''; return item;
    }));
    const releases = (data.releases && data.releases.items) || [];
    const releaseList = document.querySelector('#release-list');
    releaseList.replaceChildren(...(releases.length ? releases : [{ platform: translate('empty.releases', 'No published releases.') }]).map((release) => {
      const item = document.createElement('p');
      item.textContent = [release.platform, release.version, release.architecture].filter(Boolean).join(' · ');
      return item;
    }));
  }

  function validSnapshot(snapshot) {
    if (!snapshot || snapshot.schema_version !== 1 || typeof snapshot.locale !== 'string'
      || !/^[a-f0-9]{64}$/i.test(String(snapshot.snapshot_hash || ''))
      || typeof snapshot.etag !== 'string' || snapshot.etag.trim() === ''
      || !snapshot.revisions || typeof snapshot.revisions !== 'object') return false;
    const localeKey = snapshot.locale.replace(/_/g, '-').toLowerCase();
    if (!Array.isArray(snapshot.site?.supported_locales)
      || !snapshot.site.supported_locales.some((candidate) => (
        String(candidate).replace(/_/g, '-').toLowerCase() === localeKey
      ))) return false;
    return requiredResources.every((resource) => {
      const revision = snapshot.revisions[resource];
      return revision?.source === 'published'
        && Number.isInteger(revision.config_revision)
        && revision.config_revision > 0
        && /^[a-f0-9]{64}$/i.test(String(revision.content_hash || ''));
    });
  }

  try {
    const params = new URLSearchParams(window.location.search);
    const requested = params.get('locale') || navigator.language || 'en-US';
    let path = 'snapshot.json';
    const indexResponse = await fetch('snapshots/index.json', { cache: 'no-cache' });
    if (indexResponse.ok) {
      const index = await indexResponse.json();
      const locales = Array.isArray(index.locales) ? index.locales : [];
      const normalized = requested.replace(/_/g, '-').toLowerCase();
      const exact = locales.find((item) => String(item).replace(/_/g, '-').toLowerCase() === normalized);
      const language = locales.find((item) => String(item).replace(/_/g, '-').split('-')[0].toLowerCase() === normalized.split('-')[0]);
      if (exact || language || locales[0]) path = `snapshots/${exact || language || locales[0]}.json`;
    }
    const response = await fetch(path, { cache: 'no-cache' });
    if (!response.ok) throw new Error('snapshot unavailable');
    const snapshot = await response.json();
    if (!validSnapshot(snapshot)) throw new Error('invalid recovery snapshot');
    apply(snapshot);
  } catch (_) {
    apply(fallback);
  }
}());
