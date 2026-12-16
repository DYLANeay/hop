import type { PackageManager } from "../domain/types";
import type { CommandRunner } from "../ports/command-runner";
import type { PackageLister } from "../ports/package-lister";
import { listApk, listAvailableApk } from "./apk";
import { listApt, listAvailableApt } from "./apt";
import { listAvailableDnf, listDnf } from "./dnf";
import { listAvailablePacman, listPacman } from "./pacman";
import { listAvailableXbps, listXbps } from "./xbps";
import { listAvailableZypper, listZypper } from "./zypper";

interface ManagerLister {
	installed: (run: CommandRunner) => Promise<string[]>;
	/** May list more names than asked for. */
	available: (run: CommandRunner, names: string[]) => Promise<string[]>;
	/** Downloads the index of the repositories. */
	refresh: string;
}

const LISTERS: Record<PackageManager, ManagerLister> = {
	pacman: {
		installed: listPacman,
		available: listAvailablePacman,
		refresh: "pacman -Syu",
	},
	apt: {
		installed: listApt,
		available: listAvailableApt,
		refresh: "apt-get update",
	},
	dnf: {
		installed: listDnf,
		available: listAvailableDnf,
		refresh: "dnf makecache",
	},
	zypper: {
		installed: listZypper,
		available: listAvailableZypper,
		refresh: "zypper refresh",
	},
	apk: {
		installed: listApk,
		available: listAvailableApk,
		refresh: "apk update",
	},
	xbps: {
		installed: listXbps,
		available: listAvailableXbps,
		refresh: "xbps-install -S",
	},
};

/** In the repositories of every distribution: when it is unknown, the index is missing. */
const ALWAYS_AVAILABLE = "bash";

export function createPackageLister(run: CommandRunner): PackageLister {
	return {
		list: (manager) => LISTERS[manager].installed(run),
		async available(manager, names) {
			if (names.length === 0) {
				return [];
			}
			const { available, refresh } = LISTERS[manager];
			const known = new Set(await available(run, [ALWAYS_AVAILABLE, ...names]));
			if (!known.has(ALWAYS_AVAILABLE)) {
				throw new Error(
					`The package index of ${manager} is missing, download it first: sudo ${refresh}`,
				);
			}
			return names.filter((name) => known.has(name));
		},
	};
}
