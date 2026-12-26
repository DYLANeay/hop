import {
	leftOutReason,
	type PackList,
	type PackOptions,
	summarizePack,
} from "../domain/home";
import type { Snapshot } from "../domain/types";
import type { ArchiveWriter } from "../ports/archive-writer";
import type { HomeReader } from "../ports/home-reader";

export function createPackListUseCase(home: HomeReader) {
	return async (options: PackOptions): Promise<PackList> => {
		const listing = await home.list(
			(path) => leftOutReason(path, options) !== undefined,
		);
		return summarizePack(listing, options);
	};
}

export function createPackUseCase(
	exportSnapshot: () => Promise<Snapshot>,
	packList: (options: PackOptions) => Promise<PackList>,
	writer: ArchiveWriter,
) {
	return async (archive: string, options: PackOptions): Promise<PackList> => {
		const snapshot = await exportSnapshot();
		const list = await packList(options);
		await writer.write(
			archive,
			`${JSON.stringify(snapshot, null, 2)}\n`,
			list.members,
		);
		return list;
	};
}
