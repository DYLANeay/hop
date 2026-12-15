import generated from "../data/generated-table.tsv" with { type: "text" };
import merged from "../data/merged-packages.tsv" with { type: "text" };
import overrides from "../data/overrides.tsv" with { type: "text" };
import { applyOverrides } from "../domain/mapping";
import type { MappingEntry, PackageManager } from "../domain/types";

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

/**
 * Corrections written by hand: they win over the generated table, which fills in the
 * managers they leave out. For names that the generation misses, or gets only in part.
 */
export const OVERRIDES = parseTable(overrides);

/**
 * Packages that other distributions ship inside a bigger one, also by hand: `bluez-utils`
 * is in `bluez`. The names repeat those of other entries, so they come last in the table.
 */
export const MERGED_PACKAGES = parseTable(merged);

/** Package names under each manager. `bun run table` writes the generated part. */
export const MAPPING_TABLE = [
	...applyOverrides(parseTable(generated), OVERRIDES),
	...MERGED_PACKAGES,
];
