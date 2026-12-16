import { findNames } from "./mapping";
import { isSystemPackage } from "./system-packages";
import type { Distro, MappingEntry, Plan, Snapshot } from "./types";

/**
 * Finds the names that the snapshot packages can have on this machine, the best first.
 * Under the same manager, every package keeps its name, even one the table does not know.
 * System packages are left out, whatever the manager.
 */
export function findMoveNames(
	snapshot: Snapshot,
	to: Distro,
	table: MappingEntry[],
): Map<string, string[]> {
	const from = snapshot.distro.packageManager;
	const packages = snapshot.packages.filter((name) => !isSystemPackage(name));

	return from === to.packageManager
		? new Map(packages.map((name) => [name, [name]]))
		: findNames(packages, table, from, to.packageManager);
}

/** Splits the packages by what this machine already has, and what it can install. */
export function planMove(
	snapshot: Snapshot,
	to: Distro,
	names: Map<string, string[]>,
	installed: string[],
	available: string[],
): Plan {
	const plan: Plan = {
		from: snapshot.distro,
		to,
		toInstall: [],
		alreadyInstalled: [],
		unavailable: [],
		unmapped: [],
		system: snapshot.packages.filter(isSystemPackage),
	};

	for (const [name, candidates] of names) {
		const present = candidates.find((each) => installed.includes(each));
		const known = candidates.find((each) => available.includes(each));
		if (present) {
			plan.alreadyInstalled.push({ name, packageName: present });
		} else if (known) {
			plan.toInstall.push({ name, packageName: known });
		} else if (candidates.length > 0) {
			plan.unavailable.push(name);
		} else {
			plan.unmapped.push(name);
		}
	}
	return plan;
}
