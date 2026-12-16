import { describe, expect, test } from "bun:test";
import {
	MAPPING_TABLE,
	EXTRA_NAMES,
	parseTable,
} from "../../src/adapters/mapping-table";
import { resolveMapping } from "../../src/domain/mapping";
import { isSystemPackage } from "../../src/domain/system-packages";
import {
	type MappingEntry,
	PACKAGE_MANAGERS,
	type PackageManager,
} from "../../src/domain/types";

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

	test("has a name once per manager, extra names aside", () => {
		const table = MAPPING_TABLE.slice(0, -EXTRA_NAMES.length);
		for (const manager of PACKAGE_MANAGERS) {
			const names = table.flatMap((entry) => entry[manager] ?? []);
			const seen = new Set<string>();
			const repeated = names.filter(
				(name) => seen.size === seen.add(name).size,
			);
			expect(repeated).toEqual([]);
		}
	});

	test("tries the extra names last, in both directions", () => {
		const map = (name: string, from: PackageManager, to: PackageManager) =>
			resolveMapping([name], MAPPING_TABLE, from, to).mapped[0]?.packageName;

		expect(map("bluez-utils", "pacman", "apt")).toBe("bluez");
		expect(map("bluez", "apt", "pacman")).toBe("bluez");
		expect(map("gvfs-smb", "pacman", "apt")).toBe("gvfs-backends");
		expect(map("firefox-esr", "apt", "pacman")).toBe("firefox");
		expect(map("firefox", "apt", "dnf")).toBe("firefox");
	});

	test("has no system package", () => {
		expect(
			MAPPING_TABLE.flatMap((entry) => Object.values(entry)).filter(
				isSystemPackage,
			),
		).toEqual([]);
	});
});
