import {
	type MappingEntry,
	type MappingResult,
	PACKAGE_MANAGERS,
	type PackageManager,
} from "./types";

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

/** In an override, a manager that has no package for the software, whatever the table says. */
export const NO_PACKAGE = "-";

/** Merges hand-written entries into a table: what they say wins, the table completes them. */
export function applyOverrides(
	table: MappingEntry[],
	overrides: MappingEntry[],
): MappingEntry[] {
	const corrected = overrides.map((entry) => ({ ...entry }));
	const byName = new Map<string, Map<string, MappingEntry>>();
	for (const entry of corrected) {
		for (const [manager, name] of Object.entries(entry)) {
			byName.set(manager, (byName.get(manager) ?? new Map()).set(name, entry));
		}
	}

	const others: MappingEntry[] = [];
	for (const entry of table) {
		let override: MappingEntry | undefined;
		for (const manager of PACKAGE_MANAGERS) {
			const name = entry[manager];
			override ??= name ? byName.get(manager)?.get(name) : undefined;
		}
		if (override) {
			Object.assign(override, { ...entry, ...override });
		} else {
			others.push(entry);
		}
	}
	for (const entry of corrected) {
		for (const manager of PACKAGE_MANAGERS) {
			if (entry[manager] === NO_PACKAGE) {
				delete entry[manager];
			}
		}
	}
	return [...corrected, ...others];
}

/** Reads a table: one column per manager, one software per line. */
export function parseTable(content: string): MappingEntry[] {
	const [header = "", ...lines] = content.trimEnd().split("\n");
	const managers = header.split("\t") as PackageManager[];

	return lines.map((line) => {
		const entry: MappingEntry = {};
		line.split("\t").forEach((name, column) => {
			const manager = managers[column];
			if (name && manager) {
				entry[manager] = name;
			}
		});
		return entry;
	});
}
