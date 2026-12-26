/** What `hop pack` takes from the home folder besides the configuration. */
export interface PackOptions {
	/** The visible entries of `~`, like `Documents`. */
	documents: boolean;
	/** The SSH and GPG private keys. */
	secrets: boolean;
	/** Files and folders to leave out, relative to `~`. */
	exclude: string[];
}

/** Why a path of `~` stays out of the archive. */
export type LeftOutReason =
	"excluded" | "rebuilt" | "name" | "documents" | "secrets";

/** A file under `~`, its path relative to it. */
export interface HomeFile {
	path: string;
	size: number;
}

/** The folders and files under `~`, and the paths left out or that could not be read. */
export interface HomeListing {
	/** Each folder before the folders it holds. */
	folders: string[];
	files: HomeFile[];
	skipped: string[];
	unreadable: string[];
}

/** What `hop pack` takes, and what `--dry-run` shows. */
export interface PackList {
	/** The paths that go into the archive, each folder before what it holds. */
	members: string[];
	files: number;
	size: number;
	/** Sizes by entry of `~`, one level deeper inside `.config` and `.local/share`, biggest first. */
	groups: HomeFile[];
	leftOut: { path: string; reason: LeftOutReason }[];
	unreadable: string[];
}

/** Folders the programs fill again on their own. */
const REBUILT = [
	".cache",
	".local/share/Trash",
	".local/share/Steam",
	".var",
	"snap",
	".npm",
	".bun/install/cache",
];

/** Cache folders that Chromium and Electron apps keep inside their configuration. */
const CACHE_NAMES = new Set([
	"Cache",
	"Code Cache",
	"GPUCache",
	"GPUPersistentCache",
	"DawnGraphiteCache",
	"DawnWebGPUCache",
]);

/** The files of `.ssh` that hold no private key. */
const PUBLIC_SSH =
	/^\.ssh\/(?:[^/]+\.pub|config|known_hosts[^/]*|authorized_keys)$/;

const GPG_SECRETS = [".gnupg/private-keys-v1.d", ".gnupg/secring.gpg"];

/** Folders whose sizes are shown one level deeper. */
const GROUPED = [".config", ".local/share"];

/** Why `path`, relative to `~`, stays out of the archive, or undefined when it goes in. */
export function leftOutReason(
	path: string,
	options: PackOptions,
): LeftOutReason | undefined {
	if (options.exclude.some((excluded) => isUnder(path, excluded))) {
		return "excluded";
	}
	if (
		REBUILT.some((folder) => isUnder(path, folder)) ||
		CACHE_NAMES.has(path.slice(path.lastIndexOf("/") + 1))
	) {
		return "rebuilt";
	}
	// tar reads its list of names one per line, and GNU tar reads backslashes as escapes.
	if (/[\n\\]/.test(path)) {
		return "name";
	}
	if (!options.documents && !path.startsWith(".")) {
		return "documents";
	}
	if (!options.secrets && isSecret(path)) {
		return "secrets";
	}
	return undefined;
}

/** `path`, relative to `home` or absolute inside it, as a path relative to `home`. */
export function relativeToHome(home: string, path: string): string {
	const full = path.startsWith("/") ? path : `${home}/${path}`;
	const parts: string[] = [];
	for (const part of full.split("/")) {
		if (part === "..") {
			parts.pop();
		} else if (part !== "" && part !== ".") {
			parts.push(part);
		}
	}
	const homeParts = home.split("/").filter((part) => part !== "");
	if (
		parts.length <= homeParts.length ||
		homeParts.some((part, index) => parts[index] !== part)
	) {
		throw new Error(`Cannot exclude ${path}: it is not inside ${home}`);
	}
	return parts.slice(homeParts.length).join("/");
}

/** Totals the listing, groups the sizes and says why each skipped path stays out. */
export function summarizePack(
	{ folders, files, skipped, unreadable }: HomeListing,
	options: PackOptions,
): PackList {
	const sizes = new Map<string, number>();
	for (const { path, size } of files) {
		const group = groupOf(path);
		sizes.set(group, (sizes.get(group) ?? 0) + size);
	}
	return {
		members: [...folders, ...files.map(({ path }) => path)],
		files: files.length,
		size: files.reduce((total, { size }) => total + size, 0),
		groups: [...sizes]
			.map(([path, size]) => ({ path, size }))
			.sort((a, b) => b.size - a.size || (a.path < b.path ? -1 : 1)),
		leftOut: skipped.flatMap((path) => {
			const reason = leftOutReason(path, options);
			return reason === undefined ? [] : [{ path, reason }];
		}),
		unreadable,
	};
}

function isUnder(path: string, folder: string): boolean {
	return path === folder || path.startsWith(`${folder}/`);
}

function isSecret(path: string): boolean {
	if (path.startsWith(".ssh/")) {
		return !PUBLIC_SSH.test(path);
	}
	return GPG_SECRETS.some((secret) => isUnder(path, secret));
}

function groupOf(path: string): string {
	const parent = GROUPED.find((folder) => path.startsWith(`${folder}/`));
	const depth = parent === undefined ? 1 : parent.split("/").length + 1;
	return path.split("/").slice(0, depth).join("/");
}
