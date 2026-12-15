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
	const targetNames = new Map<string, string>();
	for (const { [source]: name, [target]: targetName } of table) {
		// The first entry that knows both names wins.
		if (name && targetName && !targetNames.has(name)) {
			targetNames.set(name, targetName);
		}
	}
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

/** Merges hand-written entries into a table: what they say wins, the table completes them. */
export function applyOverrides(
	table: MappingEntry[],
	overrides: MappingEntry[],
): MappingEntry[] {
	const corrected = overrides.map((entry) => ({ ...entry }));
	const names = (entry: MappingEntry) =>
		Object.entries(entry).map(([manager, name]) => `${manager} ${name}`);
	const byName = new Map(
		corrected.flatMap((entry) => names(entry).map((name) => [name, entry])),
	);

	const others = table.filter((entry) => {
		const override = names(entry)
			.map((name) => byName.get(name))
			.find(Boolean);
		if (override) {
			Object.assign(override, { ...entry, ...override });
		}
		return !override;
	});
	return [...corrected, ...others];
}
