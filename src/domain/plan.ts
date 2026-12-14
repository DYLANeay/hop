import { resolveMapping } from "./mapping";
import type {
	Distro,
	MappedPackage,
	MappingEntry,
	MappingResult,
	Plan,
	Snapshot,
} from "./types";

/**
 * Maps the snapshot packages to this machine's manager and splits them by what it already has.
 * Under the same manager, every package keeps its name, even one the table does not know.
 */
export function planMove(
	snapshot: Snapshot,
	to: Distro,
	installed: string[],
	table: MappingEntry[],
): Plan {
	const { mapped, unmapped }: MappingResult =
		snapshot.distro.packageManager === to.packageManager
			? {
					mapped: snapshot.packages.map((name) => ({
						name,
						packageName: name,
					})),
					unmapped: [],
				}
			: resolveMapping(snapshot.packages, table, to.packageManager);

	const present = new Set(installed);
	const isInstalled = ({ packageName }: MappedPackage) =>
		present.has(packageName);

	return {
		from: snapshot.distro,
		to,
		toInstall: mapped.filter((entry) => !isInstalled(entry)),
		alreadyInstalled: mapped.filter(isInstalled),
		unmapped,
	};
}
