import type { PackageManager } from "../domain/types";
import type { CommandRunner } from "../ports/command-runner";
import { apk } from "./apk";
import { apt } from "./apt";
import { dnf } from "./dnf";
import { pacman } from "./pacman";
import { xbps } from "./xbps";
import { zypper } from "./zypper";

/** What hop runs for one package manager. */
export interface Manager {
	/** Lists the packages the user explicitly installed. */
	installed(run: CommandRunner): Promise<string[]>;
	/** Lists the names among these that the repositories know. May list more. */
	available(run: CommandRunner, names: string[]): Promise<string[]>;
	/** Downloads the index of the repositories. */
	refresh: string;
	/** Installs without asking, followed by the package names. */
	install: readonly string[];
}

export const MANAGERS: Record<PackageManager, Manager> = {
	pacman,
	apt,
	dnf,
	zypper,
	apk,
	xbps,
};
