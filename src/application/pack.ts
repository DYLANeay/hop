import {
	leftOutReason,
	type PackList,
	type PackOptions,
	summarizePack,
} from "../domain/home";
import type { HomeReader } from "../ports/home-reader";

export function createPackListUseCase(home: HomeReader) {
	return async (options: PackOptions): Promise<PackList> => {
		const listing = await home.list(
			(path) => leftOutReason(path, options) !== undefined,
		);
		return summarizePack(listing, options);
	};
}
