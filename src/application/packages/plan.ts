import { findMoveNames, planMove } from "../../domain/packages/plan";
import { parseSnapshot } from "../../domain/packages/snapshot";
import type { MappingEntry, Plan } from "../../domain/packages/types";
import type { DistroDetector } from "../../ports/packages/distro-detector";
import type { PackageLister } from "../../ports/packages/package-lister";

export function createPlanUseCase(
	detector: DistroDetector,
	lister: PackageLister,
	table: MappingEntry[],
) {
	return async (snapshotContent: string): Promise<Plan> => {
		const snapshot = parseSnapshot(snapshotContent);
		const distro = await detector.detect();
		const names = findMoveNames(snapshot, distro, table);
		const installed = await lister.list(distro.packageManager);
		const available = await lister.available(
			distro.packageManager,
			[...names.values()].flat(),
		);
		return planMove(snapshot, distro, names, installed, available);
	};
}
