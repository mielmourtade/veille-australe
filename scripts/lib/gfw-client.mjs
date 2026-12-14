export const GFW_BASE_URL = 'https://gateway.api.globalfishingwatch.org/v3';

export class GfwError extends Error {
  constructor(message, status, body = '') {
    super(message);
    this.name = 'GfwError';
    this.status = status;
    this.body = body;
  }
}

const defaultSleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export function createClient({ token, fetchImpl = globalThis.fetch, sleep = defaultSleep, retries = 3, baseDelayMs = 10000, log = () => {}, record = null } = {}) {
  if (!token) throw new Error('GFW_TOKEN manquant : créez un jeton sur https://globalfishingwatch.org/our-apis/');

  function buildUrl(path, query = {}) {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(query)) {
      if (Array.isArray(value)) value.forEach((item, i) => params.append(`${key}[${i}]`, String(item)));
      else if (value !== undefined && value !== null) params.set(key, String(value));
    }
    const url = new URL(GFW_BASE_URL + path);
    url.search = params.toString().replaceAll('%5B', '[').replaceAll('%5D', ']');
    return url;
  }

  async function request(method, path, { query, body } = {}) {
    const url = buildUrl(path, query);
    const headers = { Authorization: `Bearer ${token}` };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    for (let attempt = 0; ; attempt++) {
      let res;
      try {
        res = await fetchImpl(url, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
      } catch (err) {
        if (attempt < retries) {
          log(`Réseau indisponible (${err.message}), nouvel essai…`);
          await sleep(baseDelayMs * 2 ** attempt);
          continue;
        }
        throw new GfwError(`Réseau indisponible pour ${method} ${path} : ${err.message}`, 0);
      }
      if (res.ok) {
        const json = await res.json();
        if (record) await record(method, path, json);
        return json;
      }
      const text = await res.text().catch(() => '');
      if (res.status === 401 || res.status === 403) {
        throw new GfwError(`Accès refusé par Global Fishing Watch (${res.status}) : vérifiez le jeton GFW_TOKEN.`, res.status, text);
      }
      if ((res.status === 429 || res.status >= 500) && attempt < retries) {
        log(`Réponse ${res.status} pour ${method} ${path}, nouvel essai…`);
        await sleep(baseDelayMs * 2 ** attempt);
        continue;
      }
      throw new GfwError(`Erreur ${res.status} pour ${method} ${path} : ${text.slice(0, 300)}`, res.status, text);
    }
  }

  async function paginate(method, path, { query = {}, body, limit = 100, maxPages = 50 } = {}) {
    const all = [];
    let offset = 0;
    for (let page = 0; page < maxPages; page++) {
      const json = await request(method, path, { query: { ...query, limit, offset }, body });
      const entries = json?.entries ?? [];
      all.push(...entries);
      const next = json?.nextOffset;
      const done = entries.length === 0 || !next || next <= offset || (typeof json?.total === 'number' && all.length >= json.total);
      if (done) return all;
      offset = next;
    }
    throw new GfwError(`Pagination interrompue après ${maxPages} pages pour ${path}`, 0);
  }

  return { request, paginate };
}
