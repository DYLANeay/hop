import type { PackageManager } from "../domain/types";
import type { PackageLister } from "../ports/package-lister";
import { listApk } from "./apk";
import { listApt } from "./apt";
import type { CommandRunner } from "../ports/command-runner";
import { listDnf } from "./dnf";
import { listPacman } from "./pacman";
import { listXbps } from "./xbps";
import { listZypper } from "./zypper";

const LISTERS: Record<
	PackageManager,
	(run: CommandRunner) => Promise<string[]>
> = {
	pacman: listPacman,
	apt: listApt,
	dnf: listDnf,
	zypper: listZypper,
	apk: listApk,
	xbps: listXbps,
};

export function createPackageLister(run: CommandRunner): PackageLister {
	return {
		list: (manager) => LISTERS[manager](run),
	};
}
