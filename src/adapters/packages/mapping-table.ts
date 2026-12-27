import extraNames from "../../data/extra-names.tsv" with { type: "text" };
import generated from "../../data/generated-table.tsv" with { type: "text" };
import overrides from "../../data/overrides.tsv" with { type: "text" };
import { applyOverrides, parseTable } from "../../domain/packages/mapping";

/**
 * Corrections written by hand: they win over the generated table, which fills in the
 * managers they leave out. For names that the generation misses, or gets only in part.
 */
export const OVERRIDES = parseTable(overrides);

/**
 * More names for packages, also by hand, tried after those of the other entries:
 * `bluez-utils` is part of `bluez` elsewhere, `firefox` is `firefox-esr` on Debian.
 */
export const EXTRA_NAMES = parseTable(extraNames);

/** Package names under each manager. `bun run table` writes the generated part. */
export const MAPPING_TABLE = [
	...applyOverrides(parseTable(generated), OVERRIDES),
	...EXTRA_NAMES,
];
