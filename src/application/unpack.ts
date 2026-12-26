import { checkArchive, type UnpackResult } from "../domain/archive";
import type { ArchiveReader } from "../ports/archive-reader";

export function createUnpackUseCase(reader: ArchiveReader) {
	return async (archive: string, overwrite: boolean): Promise<UnpackResult> => {
		checkArchive(await reader.list(archive));
		return reader.extract(archive, overwrite);
	};
}
