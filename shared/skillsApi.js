// ── Skills API ────────────────────────────────────────────────
// Fetches skill suggestions from public APIs (no keys required).
// Primary: ESCO (European Skills/Competences) API
// Fallback: Lightcast Open Skills API

const SkillsAPI = (() => {

  let cache = {};

  /**
   * Search for skills by query string.
   * Returns array of { label, category? }
   */
  async function search(query) {
    if (!query || query.length < 2) return [];

    const cacheKey = query.toLowerCase().trim();
    if (cache[cacheKey]) return cache[cacheKey];

    // Try ESCO first, then Lightcast, then O*NET
    let results = await searchESCO(query);
    if (!results || results.length === 0) {
      results = await searchLightcast(query);
    }
    if (!results || results.length === 0) {
      results = await searchONET(query);
    }

    if (results && results.length > 0) {
      cache[cacheKey] = results;
    }
    return results || [];
  }

  /**
   * ESCO API — European Commission Skills/Competences
   * Free, no API key, CORS-friendly
   * Docs: https://esco.ec.europa.eu/en/api
   */
  async function searchESCO(query) {
    try {
      const encoded = encodeURIComponent(query);
      const resp = await fetch(
        `https://ec.europa.eu/esco/api/search?text=${encoded}&type=skill&language=en&limit=15`
      );
      if (!resp.ok) return null;
      const data = await resp.json();

      if (data._embedded && data._embedded.results) {
        return data._embedded.results.map(r => ({
          label: r.title,
          category: r.referenceLanguage || 'ESCO'
        }));
      }
    } catch (e) {
      console.warn('App Filler: ESCO API unavailable', e);
    }
    return null;
  }

  /**
   * Lightcast Open Skills API
   * Free tier, no auth for basic search
   * Docs: https://docs.lightcast.dev/apis/skills
   */
  async function searchLightcast(query) {
    try {
      const encoded = encodeURIComponent(query);
      const resp = await fetch(
        `https://emsiservices.com/skills/versions/latest/skills?q=${encoded}&limit=15`
      );
      if (!resp.ok) return null;
      const data = await resp.json();

      if (data.data && data.data.length > 0) {
        return data.data.map(s => ({
          label: s.name,
          category: s.type ? s.type.name : 'Lightcast'
        }));
      }
    } catch (e) {
      console.warn('App Filler: Lightcast API unavailable', e);
    }
    return null;
  }

  /**
   * O*NET Web Services — US Department of Labor
   * Free for keyword search (no auth for basic)
   * Returns occupational skills
   */
  async function searchONET(query) {
    try {
      const encoded = encodeURIComponent(query);
      const resp = await fetch(
        `https://services.onetcenter.org/ws/online/search?keyword=${encoded}&end=15`,
        { headers: { 'Accept': 'application/json' } }
      );
      if (!resp.ok) return null;
      const data = await resp.json();

      if (data.occupation && data.occupation.length > 0) {
        // O*NET returns occupations not skills directly,
        // extract relevant skill-like terms from titles
        return data.occupation.slice(0, 10).map(o => ({
          label: o.title,
          category: 'O*NET'
        }));
      }
    } catch (e) {
      console.warn('App Filler: O*NET API unavailable', e);
    }
    return null;
  }

  return { search };
})();
