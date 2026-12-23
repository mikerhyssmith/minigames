// A page left open across a deploy asks for game files the site no longer has. When a file will not load, see
// whether the site has moved on to a new version, and if so load the page again: a phone walks straight back
// into its seat, the stage offers to resume. A bad connection looks the same from here, so nothing is
// reloaded unless the site answers.
const scripts = (html: Document): string => [...html.querySelectorAll<HTMLScriptElement>('script[type="module"][src]')].map((s) => s.getAttribute('src')).join();

export function reloadWhenStale(): void {
  let asking = false;
  window.addEventListener('vite:preloadError', () => {
    if (asking) return;
    asking = true;
    fetch(location.pathname, { cache: 'no-store' })
      .then(async (res) => {
        if (!res.ok) return;
        const now = scripts(new DOMParser().parseFromString(await res.text(), 'text/html'));
        if (now && now !== scripts(document)) location.reload();
      })
      .catch(() => {}) // offline: the game's own retry deals with it
      .finally(() => (asking = false));
  });
}
