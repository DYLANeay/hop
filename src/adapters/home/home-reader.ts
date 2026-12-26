import {
	accessSync,
	constants,
	type Dirent,
	lstatSync,
	readdirSync,
} from "node:fs";
import { join } from "node:path";
import type { HomeListing } from "../../domain/home/home";
import type { HomeReader } from "../../ports/home/home-reader";

/**
 * Reads the home folder with the file system; links are listed, never followed.
 * A folder or a file that cannot be read is reported, so that the archive never misses it silently.
 */
export function createHomeReader(home: string): HomeReader {
	return {
		async list(skip) {
			const listing: HomeListing = {
				folders: [],
				files: [],
				skipped: [],
				unreadable: [],
			};
			const walk = (folder: string): void => {
				for (const entry of entriesOf(home, folder, listing)) {
					const path = folder === "" ? entry.name : `${folder}/${entry.name}`;
					if (skip(path)) {
						listing.skipped.push(path);
					} else if (entry.isDirectory()) {
						walk(path);
					} else if (entry.isFile() || entry.isSymbolicLink()) {
						const size = sizeOf(join(home, path), entry.isFile());
						if (size === undefined) {
							listing.unreadable.push(path);
						} else {
							listing.files.push({ path, size });
						}
					}
				}
			};
			walk("");
			return listing;
		},
	};
}

/** The entries of a folder sorted by name; an unreadable folder is reported, except `~` itself. */
function entriesOf(
	home: string,
	folder: string,
	listing: HomeListing,
): Dirent[] {
	try {
		const entries = readdirSync(join(home, folder), {
			withFileTypes: true,
		}).sort((a, b) => (a.name < b.name ? -1 : 1));
		if (folder !== "") {
			listing.folders.push(folder);
		}
		return entries;
	} catch {
		if (folder === "") {
			throw new Error(`Cannot read ${home}`);
		}
		listing.unreadable.push(folder);
		return [];
	}
}

/** The size of a file or a link, or undefined when a file cannot be read. */
function sizeOf(path: string, isFile: boolean): number | undefined {
	try {
		if (isFile) {
			accessSync(path, constants.R_OK);
		}
		return lstatSync(path).size;
	} catch {
		return undefined;
	}
}
