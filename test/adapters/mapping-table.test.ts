import { describe, expect, test } from "bun:test";
import { MAPPING_TABLE, parseTable } from "../../src/adapters/mapping-table";
import { isSystemPackage } from "../../src/domain/system-packages";
import { type MappingEntry, PACKAGE_MANAGERS } from "../../src/domain/types";

function fromArch(name: string): MappingEntry | undefined {
	return MAPPING_TABLE.find((entry) => entry.pacman === name);
}

describe("parseTable", () => {
	test("reads one software per line, without the managers that miss it", () => {
		expect(
			parseTable(
				"pacman\tapt\tdnf\ngithub-cli\tgh\tgh\n\tapt-file\nfd\t\tfd\n",
			),
		).toEqual([
			{ pacman: "github-cli", apt: "gh", dnf: "gh" },
			{ apt: "apt-file" },
			{ pacman: "fd", dnf: "fd" },
		]);
	});
});

describe("mapping table", () => {
	test("has the generated names", () => {
		expect(fromArch("github-cli")?.apt).toBe("gh");
		expect(fromArch("networkmanager")?.apt).toBe("network-manager");
		expect(fromArch("imagemagick")?.dnf).toBe("ImageMagick");
	});

	test("lets the hand-written names win, and completes them", () => {
		expect(fromArch("wget")).toEqual({
			pacman: "wget",
			apt: "wget",
			dnf: "wget2-wget",
			zypper: "wget",
			apk: "wget",
			xbps: "wget",
		});
	});

	test("has a name once per manager", () => {
		for (const manager of PACKAGE_MANAGERS) {
			const names = MAPPING_TABLE.flatMap((entry) => entry[manager] ?? []);
			const seen = new Set<string>();
			const repeated = names.filter(
				(name) => seen.size === seen.add(name).size,
			);
			expect(repeated).toEqual([]);
		}
	});

	test("has no system package", () => {
		expect(
			MAPPING_TABLE.flatMap((entry) => Object.values(entry)).filter(
				isSystemPackage,
			),
		).toEqual([]);
	});
});
