import { describe, expect, test } from "bun:test";
import { findMoveNames, planMove } from "../../../src/domain/packages/plan";
import type {
	Distro,
	MappingEntry,
	Snapshot,
} from "../../../src/domain/packages/types";

const TABLE: MappingEntry[] = [
	{ pacman: "fd", apt: "fd-find" },
	{ pacman: "jq", apt: "jq" },
	{ pacman: "limine", apt: "limine" },
	{ pacman: "starship", apt: "starship" },
	{ pacman: "yay" },
	{ pacman: "firefox", apt: "firefox-esr" },
	{ pacman: "firefox", apt: "firefox" },
];

const ARCH: Distro = {
	id: "arch",
	name: "Arch Linux",
	packageManager: "pacman",
};
const ENDEAVOUR: Distro = { ...ARCH, id: "endeavouros" };
const DEBIAN: Distro = { id: "debian", name: "Debian", packageManager: "apt" };

/** Plans the move of these Arch packages to a machine. */
function plan(
	packages: string[],
	to: Distro,
	{ installed = [], available = [] }: Record<string, string[]>,
) {
	const snapshot: Snapshot = { version: 1, distro: ARCH, packages };
	const names = findMoveNames(snapshot, to, TABLE);
	return planMove(snapshot, to, names, installed, available);
}

describe("planMove", () => {
	test("splits the packages by what the machine has and can install", () => {
		expect(
			plan(["fd", "jq", "starship", "hyprland", "linux"], DEBIAN, {
				installed: ["jq", "curl"],
				available: ["fd-find", "jq"],
			}),
		).toEqual({
			from: ARCH,
			to: DEBIAN,
			toInstall: [{ name: "fd", packageName: "fd-find" }],
			alreadyInstalled: [{ name: "jq", packageName: "jq" }],
			unavailable: ["starship"],
			unmapped: ["hyprland"],
			system: ["linux"],
		});
	});

	test("reports a package as unmapped when the table has no name for this manager", () => {
		const { unmapped, unavailable } = plan(["yay"], DEBIAN, {});

		expect(unmapped).toEqual(["yay"]);
		expect(unavailable).toEqual([]);
	});

	test("takes the name that this machine knows", () => {
		const firefox = (available: string[], installed: string[] = []) =>
			plan(["firefox"], DEBIAN, { available, installed });

		expect(firefox(["firefox"]).toInstall).toEqual([
			{ name: "firefox", packageName: "firefox" },
		]);
		expect(firefox(["firefox", "firefox-esr"]).toInstall).toEqual([
			{ name: "firefox", packageName: "firefox-esr" },
		]);
		expect(firefox(["firefox-esr"], ["firefox"])).toMatchObject({
			toInstall: [],
			alreadyInstalled: [{ name: "firefox", packageName: "firefox" }],
		});
	});

	test("counts an installed package that the repositories do not know", () => {
		expect(plan(["jq"], DEBIAN, { installed: ["jq"] })).toMatchObject({
			alreadyInstalled: [{ name: "jq", packageName: "jq" }],
			unavailable: [],
		});
	});

	test("keeps every package by its name under the same manager", () => {
		expect(
			plan(["hyprland", "jq", "from-aur"], ENDEAVOUR, {
				installed: ["jq"],
				available: ["hyprland", "jq"],
			}),
		).toMatchObject({
			toInstall: [{ name: "hyprland", packageName: "hyprland" }],
			alreadyInstalled: [{ name: "jq", packageName: "jq" }],
			unavailable: ["from-aur"],
			unmapped: [],
		});
	});

	test("never installs system packages, even when the machine knows them", () => {
		const system = ["linux", "intel-ucode", "limine"];

		for (const to of [DEBIAN, ENDEAVOUR]) {
			expect(
				plan([...system, "jq"], to, {
					installed: ["linux"],
					available: [...system, "jq"],
				}),
			).toMatchObject({
				toInstall: [{ name: "jq", packageName: "jq" }],
				alreadyInstalled: [],
				unavailable: [],
				unmapped: [],
				system,
			});
		}
	});

	test("plans nothing for an empty snapshot", () => {
		expect(plan([], DEBIAN, { installed: ["jq"] })).toMatchObject({
			toInstall: [],
			alreadyInstalled: [],
			unavailable: [],
			unmapped: [],
			system: [],
		});
	});
});
