import { resolveMapping } from "../domain/mapping";
import type {
	MappingEntry,
	MappingResult,
	PackageManager,
} from "../domain/types";
import type { DistroDetector } from "../ports/distro-detector";
import type { PackageLister } from "../ports/package-lister";

export function createMapUseCase(
	detector: DistroDetector,
	lister: PackageLister,
	table: MappingEntry[],
) {
	return async (target: PackageManager): Promise<MappingResult> => {
		const distro = await detector.detect();
		const packages = await lister.list(distro.packageManager);
		return resolveMapping(packages, table, distro.packageManager, target);
	};
}
