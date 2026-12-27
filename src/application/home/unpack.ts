import { checkArchive, type UnpackResult } from "../../domain/home/archive";
import type { ArchiveReader } from "../../ports/home/archive-reader";

export function createUnpackUseCase(reader: ArchiveReader) {
	return async (archive: string, overwrite: boolean): Promise<UnpackResult> => {
		checkArchive(await reader.list(archive));
		return reader.extract(archive, overwrite);
	};
}
