import { resolveMapping } from "../../domain/packages/mapping";
import type {
	MappingEntry,
	MappingResult,
	PackageManager,
} from "../../domain/packages/types";
import type { DistroDetector } from "../../ports/packages/distro-detector";
import type { PackageLister } from "../../ports/packages/package-lister";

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
