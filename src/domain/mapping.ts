import type { MappingEntry, MappingResult, PackageManager } from "./types";

/**
 * Resolves installed packages against the mapping table for a target manager.
 * An installed package is matched to an entry by any of its package names,
 * since the same software has different names under different managers.
 */
export function resolveMapping(
	installedPackages: string[],
	table: MappingEntry[],
	target: PackageManager,
): MappingResult {
	const result: MappingResult = { mapped: [], unmapped: [] };

	for (const packageName of installedPackages) {
		const entry = table.find((candidate) =>
			Object.values(candidate.packages).includes(packageName),
		);
		const targetName = entry?.packages[target];

		if (entry && targetName) {
			result.mapped.push({ name: entry.name, packageName: targetName });
		} else {
			result.unmapped.push(packageName);
		}
	}

	return result;
}
