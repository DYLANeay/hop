export interface ArchiveWriter {
	/**
	 * Writes the snapshot and these paths of `~` into a new archive that only the user can
	 * read, encrypted with a passphrase when `encrypt` is set.
	 */
	write(
		archive: string,
		snapshot: string,
		paths: string[],
		encrypt: boolean,
	): Promise<void>;
}
