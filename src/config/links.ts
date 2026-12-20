/** Used when the address is not a GitHub Pages address (a custom domain, or running locally). */
const FALLBACK_REPO_URL = 'https://github.com/domidx/RhinOwLifts';

/**
 * The project page on GitHub. A GitHub Pages address `https://<user>.github.io/<project>/` maps to
 * `https://github.com/<user>/<project>`; anything else uses the fallback above.
 */
export function repoUrl(loc: Pick<Location, 'hostname' | 'pathname'> = window.location): string {
  const m = /^([a-z0-9-]+)\.github\.io$/i.exec(loc.hostname);
  if (!m) return FALLBACK_REPO_URL;
  const user = m[1]!;
  const project = loc.pathname.split('/').find((s) => s !== '') ?? `${user}.github.io`;
  return `https://github.com/${user}/${project}`;
}
