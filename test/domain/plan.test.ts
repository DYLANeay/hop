import { describe, expect, test } from "bun:test";
import { planMove } from "../../src/domain/plan";
import type { Distro, MappingEntry, Snapshot } from "../../src/domain/types";

const TABLE: MappingEntry[] = [
	{ name: "fd", packages: { pacman: "fd", apt: "fd-find" } },
	{ name: "jq", packages: { pacman: "jq", apt: "jq" } },
	{ name: "yay", packages: { pacman: "yay" } },
];

const ARCH: Distro = {
	id: "arch",
	name: "Arch Linux",
	packageManager: "pacman",
};
const DEBIAN: Distro = { id: "debian", name: "Debian", packageManager: "apt" };

function snapshotOf(distro: Distro, packages: string[]): Snapshot {
	return { version: 1, distro, packages };
}

describe("planMove", () => {
	test("splits the mapped packages by what the machine already has", () => {
		const plan = planMove(
			snapshotOf(ARCH, ["fd", "jq", "hyprland", "linux"]),
			DEBIAN,
			["jq", "curl"],
			TABLE,
		);

		expect(plan).toEqual({
			from: ARCH,
			to: DEBIAN,
			toInstall: [{ name: "fd", packageName: "fd-find" }],
			alreadyInstalled: [{ name: "jq", packageName: "jq" }],
			unmapped: ["hyprland"],
			system: ["linux"],
		});
	});

	test("reports a package as unmapped when the table has no name for this manager", () => {
		const plan = planMove(snapshotOf(ARCH, ["yay"]), DEBIAN, [], TABLE);

		expect(plan.unmapped).toEqual(["yay"]);
		expect(plan.toInstall).toEqual([]);
	});

	test("keeps every package by its name under the same manager", () => {
		const plan = planMove(
			snapshotOf(ARCH, ["hyprland", "jq"]),
			{ ...ARCH, id: "endeavouros" },
			["jq"],
			TABLE,
		);

		expect(plan.toInstall).toEqual([
			{ name: "hyprland", packageName: "hyprland" },
		]);
		expect(plan.alreadyInstalled).toEqual([{ name: "jq", packageName: "jq" }]);
		expect(plan.unmapped).toEqual([]);
	});

	test("never installs system packages, even when the table knows them", () => {
		const system = ["linux", "intel-ucode", "limine"];
		const table = [
			...TABLE,
			{ name: "limine", packages: { pacman: "limine", apt: "limine" } },
		];

		for (const to of [DEBIAN, { ...ARCH, id: "endeavouros" }]) {
			const plan = planMove(
				snapshotOf(ARCH, [...system, "jq"]),
				to,
				["linux"],
				table,
			);

			expect(plan.system).toEqual(system);
			expect(plan.toInstall).toEqual([{ name: "jq", packageName: "jq" }]);
			expect(plan.alreadyInstalled).toEqual([]);
			expect(plan.unmapped).toEqual([]);
		}
	});

	test("plans nothing for an empty snapshot", () => {
		const plan = planMove(snapshotOf(ARCH, []), DEBIAN, ["jq"], TABLE);

		expect(plan.toInstall).toEqual([]);
		expect(plan.alreadyInstalled).toEqual([]);
		expect(plan.unmapped).toEqual([]);
	});
});
