import type { MappingEntry, MappingResult, PackageManager } from "./types";

/**
 * Resolves packages of one manager to their names under another.
 * A package is only looked up among the names of its own manager:
 * the same name can be another software elsewhere.
 */
export function resolveMapping(
	packages: string[],
	table: MappingEntry[],
	source: PackageManager,
	target: PackageManager,
): MappingResult {
	const targetNames = new Map(
		table.map((entry) => [entry[source], entry[target]]),
	);
	const result: MappingResult = { mapped: [], unmapped: [] };

	for (const name of packages) {
		const packageName = targetNames.get(name);

		if (packageName) {
			result.mapped.push({ name, packageName });
		} else {
			result.unmapped.push(name);
		}
	}

	return result;
}
