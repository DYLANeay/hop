/** Hosts of many projects: the project is in the path, not in the host. */
const SHARED_HOSTS =
	/(^|\.)(github\.com|gitlab\.[a-z.]+|codeberg\.org|bitbucket\.org|sourceforge\.net|sr\.ht|launchpad\.net|gnu\.org|nongnu\.org|kde\.org|gnome\.org|freedesktop\.org|apache\.org|debian\.org|x\.org|xfce\.org|pypi\.org|crates\.io|npmjs\.com|metacpan\.org|cran\.r-project\.org|ctan\.org|google\.com|rubygems\.org|hackage\.haskell\.org|wikipedia\.org)$/;

/** Path segments that come before the name of the project. */
const PREFIXES = new Set([
	"software",
	"projects",
	"project",
	"p",
	"crates",
	"package",
	"en",
]);

/**
 * Reduces an official site to what identifies the project: its page on a host of many
 * projects, the host otherwise. `https://www.github.com/sharkdp/fd.git` and
 * `http://github.com/sharkdp/fd/` are the same.
 */
export function siteKey(url: string): string | undefined {
	if (!URL.canParse(url)) {
		return undefined;
	}
	const { hostname, pathname } = new URL(url.toLowerCase());
	const host = hostname.replace(/^www\d?\./, "");
	const path = pathname
		.replace(/\.git$/, "")
		.split("/")
		.filter((segment) => segment && !PREFIXES.has(segment));

	const pages = host.match(/^([^.]+)\.(github|gitlab)\.io$/);
	if (pages) {
		return [`${pages[2]}.com`, pages[1], ...path.slice(0, 1)].join("/");
	}
	if (!SHARED_HOSTS.test(host)) {
		return host;
	}
	return path.length > 0 ? [host, ...path.slice(0, 2)].join("/") : undefined;
}
