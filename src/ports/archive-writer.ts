export interface ArchiveWriter {
	/** Writes the snapshot and these paths of `~` into a new archive that only the user can read. */
	write(archive: string, snapshot: string, paths: string[]): Promise<void>;
}
