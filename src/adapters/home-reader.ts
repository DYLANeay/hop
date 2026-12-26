import { type Dirent, lstatSync, readdirSync } from "node:fs";
import { join } from "node:path";
import type { HomeListing } from "../domain/home";
import type { HomeReader } from "../ports/home-reader";

/** Reads the home folder with the file system; links are listed, never followed. */
export function createHomeReader(home: string): HomeReader {
	return {
		async list(skip) {
			const listing: HomeListing = { files: [], skipped: [], unreadable: [] };
			const walk = (folder: string): void => {
				for (const entry of entriesOf(home, folder, listing)) {
					const path = folder === "" ? entry.name : `${folder}/${entry.name}`;
					if (skip(path)) {
						listing.skipped.push(path);
					} else if (entry.isDirectory()) {
						walk(path);
					} else if (entry.isFile() || entry.isSymbolicLink()) {
						listing.files.push({ path, size: sizeOf(join(home, path)) });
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
		return readdirSync(join(home, folder), { withFileTypes: true }).sort(
			(a, b) => (a.name < b.name ? -1 : 1),
		);
	} catch {
		if (folder === "") {
			throw new Error(`Cannot read ${home}`);
		}
		listing.unreadable.push(folder);
		return [];
	}
}

function sizeOf(path: string): number {
	try {
		return lstatSync(path).size;
	} catch {
		return 0;
	}
}
