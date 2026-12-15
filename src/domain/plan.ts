import { resolveMapping } from "./mapping";
import { isSystemPackage } from "./system-packages";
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
 * System packages are set apart first, whatever the manager.
 */
export function planMove(
	snapshot: Snapshot,
	to: Distro,
	installed: string[],
	table: MappingEntry[],
): Plan {
	const system = snapshot.packages.filter(isSystemPackage);
	const packages = snapshot.packages.filter((name) => !isSystemPackage(name));
	const { mapped, unmapped }: MappingResult =
		snapshot.distro.packageManager === to.packageManager
			? {
					mapped: packages.map((name) => ({
						name,
						packageName: name,
					})),
					unmapped: [],
				}
			: resolveMapping(
					packages,
					table,
					snapshot.distro.packageManager,
					to.packageManager,
				);

	const present = new Set(installed);
	const isInstalled = ({ packageName }: MappedPackage) =>
		present.has(packageName);

	return {
		from: snapshot.distro,
		to,
		toInstall: mapped.filter((entry) => !isInstalled(entry)),
		alreadyInstalled: mapped.filter(isInstalled),
		unmapped,
		system,
	};
}
