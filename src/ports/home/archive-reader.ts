import type { ArchiveEntry, UnpackResult } from "../../domain/home/archive";

export interface ArchiveReader {
	/** The members of an archive, in order, as their headers describe them. */
	list(archive: string): Promise<ArchiveEntry[]>;
	/** Writes the `home/` members into `~`; what exists is kept unless `overwrite`. */
	extract(archive: string, overwrite: boolean): Promise<UnpackResult>;
}
