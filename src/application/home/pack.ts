import {
	leftOutReason,
	type PackList,
	type PackOptions,
	relativeToHome,
	summarizePack,
} from "../../domain/home/home";
import type { Snapshot } from "../../domain/packages/types";
import type { ArchiveWriter } from "../../ports/home/archive-writer";
import type { HomeReader } from "../../ports/home/home-reader";

/** Lists what `hop pack` takes from `home`; `options.exclude` may hold absolute paths inside it. */
export function createPackListUseCase(reader: HomeReader, home: string) {
	return async (options: PackOptions): Promise<PackList> => {
		const relative = {
			...options,
			exclude: options.exclude.map((path) => relativeToHome(home, path)),
		};
		const listing = await reader.list(
			(path) => leftOutReason(path, relative) !== undefined,
		);
		return summarizePack(listing, relative);
	};
}

export function createPackUseCase(
	exportSnapshot: () => Promise<Snapshot>,
	packList: (options: PackOptions) => Promise<PackList>,
	writer: ArchiveWriter,
) {
	return async (
		archive: string,
		options: PackOptions,
		encrypt: boolean,
	): Promise<PackList> => {
		const snapshot = await exportSnapshot();
		const list = await packList(options);
		await writer.write(
			archive,
			`${JSON.stringify(snapshot, null, 2)}\n`,
			list.members,
			encrypt,
		);
		return list;
	};
}
