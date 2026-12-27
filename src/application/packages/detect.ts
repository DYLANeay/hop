import type { Distro } from "../../domain/packages/types";
import type { DistroDetector } from "../../ports/packages/distro-detector";
import type { PackageLister } from "../../ports/packages/package-lister";

export interface DetectResult {
	distro: Distro;
	explicitPackageCount: number;
}

export function createDetectUseCase(
	detector: DistroDetector,
	lister: PackageLister,
) {
	return async (): Promise<DetectResult> => {
		const distro = await detector.detect();
		const packages = await lister.list(distro.packageManager);
		return { distro, explicitPackageCount: packages.length };
	};
}
