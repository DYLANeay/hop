import type { PackageManager } from "../domain/types";
import type { PackageInstaller } from "../ports/package-installer";
import { COMMAND_NOT_FOUND, type CommandRunner } from "../ports/command-runner";
import { commandError } from "./command";

/** Non-interactive install command of each manager, followed by the package names. */
const INSTALL_COMMANDS: Record<PackageManager, readonly string[]> = {
	pacman: ["pacman", "-S", "--needed", "--noconfirm"],
	apt: ["apt-get", "install", "-y"],
	dnf: ["dnf", "install", "-y"],
	zypper: ["zypper", "-n", "install"],
	apk: ["apk", "add"],
	xbps: ["xbps-install", "-y"],
};

/** Installs with the host manager, through sudo unless hop already runs as root. */
export function createPackageInstaller(
	run: CommandRunner,
	isRoot: boolean,
): PackageInstaller {
	const command = (manager: PackageManager, packages: string[]) => [
		...(isRoot ? [] : ["sudo"]),
		...INSTALL_COMMANDS[manager],
		...packages,
	];

	return {
		command,
		async install(manager, packages) {
			const full = command(manager, packages);
			const exitCode = await run.runAttached(full);
			if (exitCode === COMMAND_NOT_FOUND) {
				throw commandError(full, exitCode);
			}
			// Behind sudo, the exit code may be sudo's own (password refused) or the manager's.
			if (exitCode !== 0) {
				throw new Error(
					`The install failed with exit code ${exitCode} (command: ${full.join(" ")})`,
				);
			}
		},
	};
}
