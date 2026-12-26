/** Where `hop pack` puts the snapshot and the home folder inside the archive. */
export const ARCHIVE_SNAPSHOT = "hop.json";
export const ARCHIVE_HOME = "home";

/** A member of an archive, as its headers describe it. */
export interface ArchiveEntry {
	path: string;
	type: "file" | "folder" | "link" | "hardlink" | "other";
	/** What a link or a hard link points to; empty for the other types. */
	target: string;
}

/** What `hop unpack` did. */
export interface UnpackResult {
	/** Files and links written into `~`. */
	written: number;
	/** Paths of `~` that exist and were kept. */
	skipped: string[];
}

/**
 * Refuses an archive that is not from `hop pack`, or that could write outside `~`:
 * an absolute path, a `..`, a member inside a link of the archive, or a hard link
 * to something that is not a file or a link of `home/` before it.
 */
export function checkArchive(entries: ArchiveEntry[]): void {
	const links = new Set(
		entries
			.filter(({ type }) => type === "link")
			.map(({ path }) => trimSlashes(path)),
	);
	/** The files and links of `home/` so far, which a hard link may point to. */
	const linkable = new Set<string>();
	let snapshot = false;
	for (const entry of entries) {
		const path = trimSlashes(entry.path);
		const parts = path.split("/");
		if (entry.path.startsWith("/")) {
			throw unsafe(`${entry.path} is absolute`);
		}
		if (parts.includes("..")) {
			throw unsafe(`${entry.path} goes up with ..`);
		}
		if (path !== ARCHIVE_SNAPSHOT && parts[0] !== ARCHIVE_HOME) {
			throw new Error(
				`Invalid archive: ${entry.path} is outside ${ARCHIVE_HOME}/`,
			);
		}
		if (entry.type === "other") {
			throw unsafe(`${entry.path} is not a file, a folder or a link`);
		}
		const link = parts
			.slice(1)
			.map((_, index) => parts.slice(0, index + 1).join("/"))
			.find((parent) => links.has(parent));
		if (link !== undefined) {
			throw unsafe(`${entry.path} is inside the link ${link}`);
		}
		if (entry.type === "hardlink" && !linkable.has(entry.target)) {
			throw unsafe(
				`${entry.path} is a hard link to ${entry.target}, which is not a file or a link of ${ARCHIVE_HOME}/ before it`,
			);
		}
		if (path === ARCHIVE_SNAPSHOT) {
			snapshot = true;
		} else if (entry.type !== "folder") {
			linkable.add(path);
		}
	}
	if (!snapshot) {
		throw new Error(`Invalid archive: it holds no ${ARCHIVE_SNAPSHOT}`);
	}
}

function trimSlashes(path: string): string {
	return path.replace(/\/+$/, "");
}

function unsafe(reason: string): Error {
	return new Error(`Unsafe archive: ${reason}`);
}
