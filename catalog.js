export async function fetchResults(url, options) {
  const response = await fetch(url, options);
  if (!response.ok) throw new Error('Provider unavailable');
  const data = await response.json();
  if (!data || data.error || data.success === false) throw new Error('Search failed');
  return data;
}

export function list(items) {
  if (!Array.isArray(items)) throw new Error('Missing search results');
  return items;
}

export async function searchCatalog(provider, query, signal, { APIs, API_BASE }) {
  if (provider !== 'saavn') return { songs: list(await APIs[provider].search(query, signal)) };
  const sections = ['songs', 'albums', 'artists', 'playlists'];
  const responses = await Promise.allSettled(sections.map(async section => {
    const url = API_BASE + '/search/' + section + '?query=' + encodeURIComponent(query);
    const body = await fetchResults(url, { signal });
    return list(body.data?.results);
  }));
  const result = { missing: [] };
  responses.forEach((res, i) => {
    if (res.status === 'fulfilled') result[sections[i]] = res.value;
    else result.missing.push(sections[i]);
  });
  if (result.missing.length === sections.length) throw new Error('Search unavailable');
  return result;
}
