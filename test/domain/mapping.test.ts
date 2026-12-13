import { describe, expect, test } from "bun:test";
import { resolveMapping } from "../../src/domain/mapping";
import type { MappingEntry } from "../../src/domain/types";

const TABLE: MappingEntry[] = [
	{
		name: "fd",
		packages: { pacman: "fd", apt: "fd-find", dnf: "fd-find" },
	},
	{ name: "ripgrep", packages: { pacman: "ripgrep", apt: "ripgrep" } },
	{ name: "fish", packages: { pacman: "fish", apt: "fish" } },
];

describe("resolveMapping", () => {
	test("maps the installed packages the table knows for the target", () => {
		expect(
			resolveMapping(["fd", "ripgrep", "fish"], TABLE, "apt").mapped,
		).toEqual([
			{ name: "fd", packageName: "fd-find" },
			{ name: "ripgrep", packageName: "ripgrep" },
			{ name: "fish", packageName: "fish" },
		]);
	});

	test("reports the packages the table does not know as unmapped", () => {
		expect(
			resolveMapping(["fd", "7zip", "adw-gtk-theme"], TABLE, "apt").unmapped,
		).toEqual(["7zip", "adw-gtk-theme"]);
	});

	test("reports a package as unmapped when the entry has no name for the target", () => {
		const result = resolveMapping(["fd", "fish"], TABLE, "dnf");

		expect(result.mapped).toEqual([{ name: "fd", packageName: "fd-find" }]);
		expect(result.unmapped).toEqual(["fish"]);
	});

	test("reports everything as unmapped when the target is absent from the table", () => {
		const result = resolveMapping(["fd", "fish"], TABLE, "apk");

		expect(result.mapped).toEqual([]);
		expect(result.unmapped).toEqual(["fd", "fish"]);
	});

	test("matches a package by its name under another manager", () => {
		const table: MappingEntry[] = [
			{ name: "python3", packages: { pacman: "python", apt: "python3" } },
		];

		expect(resolveMapping(["python"], table, "apt").mapped).toEqual([
			{ name: "python3", packageName: "python3" },
		]);
	});

	test("returns nothing for no packages", () => {
		expect(resolveMapping([], TABLE, "apt")).toEqual({
			mapped: [],
			unmapped: [],
		});
	});

	test("matches package names with unusual characters exactly", () => {
		const table: MappingEntry[] = [
			{ name: "docker", packages: { pacman: "docker", apt: "docker.io" } },
			{ name: "gtk3", packages: { pacman: "gtk3", apt: "gtk+3" } },
		];

		const result = resolveMapping(["docker.io", "gtk+3", "g++"], table, "apt");

		expect(result.mapped).toEqual([
			{ name: "docker", packageName: "docker.io" },
			{ name: "gtk3", packageName: "gtk+3" },
		]);
		expect(result.unmapped).toEqual(["g++"]);
	});
});
