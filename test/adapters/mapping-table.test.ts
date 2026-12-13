import { describe, expect, test } from "bun:test";
import { MAPPING_TABLE } from "../../src/adapters/mapping-table";

describe("mapping table", () => {
	test("maps wget to wget2-wget under dnf", () => {
		const entry = MAPPING_TABLE.find((candidate) => candidate.name === "wget");

		expect(entry?.packages.dnf).toBe("wget2-wget");
	});

	test("maps fish to fish-shell under xbps", () => {
		const entry = MAPPING_TABLE.find((candidate) => candidate.name === "fish");

		expect(entry?.packages.xbps).toBe("fish-shell");
	});
});
