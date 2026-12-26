import { describe, expect, test } from "bun:test";
import {
	applyOverrides,
	parseTable,
	resolveMapping,
} from "../../../src/domain/packages/mapping";
import type { MappingEntry } from "../../../src/domain/packages/types";

const TABLE: MappingEntry[] = [
	{ pacman: "fd", apt: "fd-find", dnf: "fd-find" },
	{ pacman: "ripgrep", apt: "ripgrep" },
	{ pacman: "fish", apt: "fish" },
];

describe("resolveMapping", () => {
	test("maps the installed packages the table knows for the target", () => {
		expect(
			resolveMapping(["fd", "ripgrep", "fish"], TABLE, "pacman", "apt").mapped,
		).toEqual([
			{ name: "fd", packageName: "fd-find" },
			{ name: "ripgrep", packageName: "ripgrep" },
			{ name: "fish", packageName: "fish" },
		]);
	});

	test("reports the packages the table does not know as unmapped", () => {
		expect(
			resolveMapping(["fd", "7zip", "adw-gtk-theme"], TABLE, "pacman", "apt")
				.unmapped,
		).toEqual(["7zip", "adw-gtk-theme"]);
	});

	test("reports a package as unmapped when the entry has no name for the target", () => {
		const result = resolveMapping(["fd", "fish"], TABLE, "pacman", "dnf");

		expect(result.mapped).toEqual([{ name: "fd", packageName: "fd-find" }]);
		expect(result.unmapped).toEqual(["fish"]);
	});

	test("reports everything as unmapped when the target is absent from the table", () => {
		const result = resolveMapping(["fd", "fish"], TABLE, "pacman", "apk");

		expect(result.mapped).toEqual([]);
		expect(result.unmapped).toEqual(["fd", "fish"]);
	});

	test("looks a package up only among the names of its own manager", () => {
		const table: MappingEntry[] = [
			{ pacman: "python", apt: "python3" },
			{ pacman: "python2", apt: "python" },
		];

		expect(resolveMapping(["python"], table, "pacman", "apt").mapped).toEqual([
			{ name: "python", packageName: "python3" },
		]);
		expect(
			resolveMapping(["python3"], table, "pacman", "apt").unmapped,
		).toEqual(["python3"]);
		expect(resolveMapping(["python3"], table, "apt", "pacman").mapped).toEqual([
			{ name: "python3", packageName: "python" },
		]);
	});

	test("takes the first entry that knows the target when a name is in several", () => {
		const table: MappingEntry[] = [
			{ apt: "bluez", dnf: "bluez" },
			{ pacman: "bluez", apt: "bluez" },
			{ pacman: "bluez-utils", apt: "bluez" },
		];

		expect(resolveMapping(["bluez"], table, "apt", "pacman").mapped).toEqual([
			{ name: "bluez", packageName: "bluez" },
		]);
	});

	test("returns nothing for no packages", () => {
		expect(resolveMapping([], TABLE, "pacman", "apt")).toEqual({
			mapped: [],
			unmapped: [],
		});
	});

	test("matches package names with unusual characters exactly", () => {
		const table: MappingEntry[] = [
			{ pacman: "docker", apt: "docker.io" },
			{ pacman: "gtk3", apt: "gtk+3" },
		];

		const result = resolveMapping(
			["docker.io", "gtk+3", "g++"],
			table,
			"apt",
			"pacman",
		);

		expect(result.mapped).toEqual([
			{ name: "docker.io", packageName: "docker" },
			{ name: "gtk+3", packageName: "gtk3" },
		]);
		expect(result.unmapped).toEqual(["g++"]);
	});
});

describe("applyOverrides", () => {
	test("lets the override win and keeps the other names of the entry", () => {
		expect(
			applyOverrides(
				[{ pacman: "wget", apt: "wget", dnf: "wget1-wget" }],
				[{ pacman: "wget", dnf: "wget2-wget" }],
			),
		).toEqual([{ pacman: "wget", apt: "wget", dnf: "wget2-wget" }]);
	});

	test("joins the entries that an override says are the same software", () => {
		expect(
			applyOverrides(
				[
					{ pacman: "fd", apk: "fd" },
					{ apt: "fd-find", dnf: "fd-find" },
				],
				[{ pacman: "fd", apt: "fd-find" }],
			),
		).toEqual([{ pacman: "fd", apt: "fd-find", apk: "fd", dnf: "fd-find" }]);
	});

	test("a - takes away the name that the table has for a manager", () => {
		expect(
			applyOverrides(
				[{ apt: "btest", xbps: "zeek" }],
				[{ apt: "btest", xbps: "-" }],
			),
		).toEqual([{ apt: "btest" }]);
	});

	test("does not mix up the same name under two managers", () => {
		const table = [{ apt: "python", dnf: "python2" }];

		expect(
			applyOverrides(table, [{ pacman: "python", apt: "python3" }]),
		).toEqual([{ pacman: "python", apt: "python3" }, ...table]);
	});

	test("keeps the table without overrides, and does not change its input", () => {
		const override = { pacman: "fd", apt: "fd-find" };
		applyOverrides([{ pacman: "fd", apk: "fd" }], [override]);

		expect(applyOverrides(TABLE, [])).toEqual(TABLE);
		expect(override).toEqual({ pacman: "fd", apt: "fd-find" });
	});
});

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
