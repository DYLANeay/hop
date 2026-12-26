import { SNAPSHOT_VERSION, type Snapshot } from "../../domain/packages/types";
import type { DistroDetector } from "../../ports/packages/distro-detector";
import type { PackageLister } from "../../ports/packages/package-lister";

export function createExportUseCase(
	detector: DistroDetector,
	lister: PackageLister,
) {
	return async (): Promise<Snapshot> => {
		const distro = await detector.detect();
		const packages = await lister.list(distro.packageManager);
		return { version: SNAPSHOT_VERSION, distro, packages };
	};
}
