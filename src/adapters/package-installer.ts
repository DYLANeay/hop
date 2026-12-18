import type { PackageManager } from "../domain/types";
import type { PackageInstaller } from "../ports/package-installer";
import { COMMAND_NOT_FOUND, type CommandRunner } from "../ports/command-runner";
import { commandError } from "./command";
import { MANAGERS } from "./managers";

/** Installs with the host manager, through sudo unless hop already runs as root. */
export function createPackageInstaller(
	run: CommandRunner,
	isRoot: boolean,
): PackageInstaller {
	const command = (manager: PackageManager, packages: string[]) => [
		...(isRoot ? [] : ["sudo"]),
		...MANAGERS[manager].install,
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
