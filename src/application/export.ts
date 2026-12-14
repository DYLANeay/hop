import { SNAPSHOT_VERSION, type Snapshot } from "../domain/types";
import type { DistroDetector } from "../ports/distro-detector";
import type { PackageLister } from "../ports/package-lister";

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
