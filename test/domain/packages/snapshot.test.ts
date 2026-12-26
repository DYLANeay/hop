import { describe, expect, test } from "bun:test";
import { parseSnapshot } from "../../../src/domain/packages/snapshot";
import type { Snapshot } from "../../../src/domain/packages/types";

const SNAPSHOT: Snapshot = {
	version: 1,
	distro: { id: "arch", name: "Arch Linux", packageManager: "pacman" },
	packages: ["base", "jq"],
};

function parse(value: unknown) {
	return () => parseSnapshot(JSON.stringify(value));
}

describe("parseSnapshot", () => {
	test("reads a snapshot printed by hop export", () => {
		expect(parseSnapshot(JSON.stringify(SNAPSHOT, null, 2))).toEqual(SNAPSHOT);
	});

	test("keeps only the known fields", () => {
		const snapshot = parseSnapshot(
			JSON.stringify({
				...SNAPSHOT,
				extra: true,
				distro: { ...SNAPSHOT.distro, extra: true },
			}),
		);
		expect(snapshot).toEqual(SNAPSHOT);
	});

	test("throws for a file that is not JSON", () => {
		expect(() => parseSnapshot("Distribution: Arch Linux")).toThrow(
			"Invalid snapshot: not JSON",
		);
	});

	test("throws for JSON that is not an object", () => {
		expect(parse(["jq"])).toThrow("Invalid snapshot: not a JSON object");
	});

	test("throws for a newer format, naming both versions", () => {
		expect(parse({ ...SNAPSHOT, version: 2 })).toThrow(
			"Snapshot version 2 is newer than this hop supports (1)",
		);
	});

	test("throws for a missing version", () => {
		expect(parse({ ...SNAPSHOT, version: undefined })).toThrow(
			"Invalid snapshot: missing or unknown version",
		);
	});

	test("throws for an unknown package manager", () => {
		expect(
			parse({
				...SNAPSHOT,
				distro: { ...SNAPSHOT.distro, packageManager: "brew" },
			}),
		).toThrow("Invalid snapshot: bad distro");
	});

	test("throws for a missing distro", () => {
		expect(parse({ ...SNAPSHOT, distro: undefined })).toThrow(
			"Invalid snapshot: bad distro",
		);
	});

	test.each([
		"--config=/tmp/evil",
		"-oDir=/tmp",
		"two words",
		"line\nbreak",
		"",
	])("refuses %p, which a package manager could read as an option", (name) => {
		expect(parse({ ...SNAPSHOT, packages: ["jq", name] })).toThrow(
			`Invalid snapshot: ${JSON.stringify(name)} is not a package name`,
		);
	});

	test("throws when packages are not all names", () => {
		expect(parse({ ...SNAPSHOT, packages: ["jq", 3] })).toThrow(
			"Invalid snapshot: packages must be a list of names",
		);
	});
});
