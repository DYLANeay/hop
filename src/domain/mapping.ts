import type { MappingEntry, MappingResult, PackageManager } from "./types";

/**
 * Finds the names that packages of one manager have under another, the best first.
 * A package is only looked up among the names of its own manager:
 * the same name can be another software elsewhere.
 */
export function findNames(
	packages: string[],
	table: MappingEntry[],
	source: PackageManager,
	target: PackageManager,
): Map<string, string[]> {
	const found = new Map<string, string[]>(packages.map((name) => [name, []]));
	for (const { [source]: name, [target]: targetName } of table) {
		if (name && targetName) {
			found.get(name)?.push(targetName);
		}
	}
	return found;
}

/** Resolves packages of one manager to their best names under another. */
export function resolveMapping(
	packages: string[],
	table: MappingEntry[],
	source: PackageManager,
	target: PackageManager,
): MappingResult {
	const result: MappingResult = { mapped: [], unmapped: [] };

	for (const [name, [packageName]] of findNames(
		packages,
		table,
		source,
		target,
	)) {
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

/** Reads a table: one column per manager, one software per line. */
export function parseTable(content: string): MappingEntry[] {
	const [header = "", ...lines] = content.trimEnd().split("\n");
	const managers = header.split("\t") as PackageManager[];

	return lines.map((line) => {
		const names = line.split("\t");
		return Object.fromEntries(
			managers.flatMap((manager, column) =>
				names[column] ? [[manager, names[column]]] : [],
			),
		);
	});
}
