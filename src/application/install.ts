import type { Plan } from "../domain/types";
import type { PackageInstaller } from "../ports/package-installer";

export interface InstallPreview {
	plan: Plan;
	/** The command that installs the packages to install, or undefined when there are none. */
	command: readonly string[] | undefined;
	/** Runs the command; the caller decides whether to. */
	apply: () => Promise<void>;
}

/** Plans the snapshot, then prepares the install without running it. */
export function createInstallUseCase(
	plan: (snapshotContent: string) => Promise<Plan>,
	installer: PackageInstaller,
) {
	return async (snapshotContent: string): Promise<InstallPreview> => {
		const result = await plan(snapshotContent);
		const manager = result.to.packageManager;
		const packages = result.toInstall.map(({ packageName }) => packageName);

		if (packages.length === 0) {
			return { plan: result, command: undefined, apply: async () => {} };
		}
		return {
			plan: result,
			command: installer.command(manager, packages),
			apply: () => installer.install(manager, packages),
		};
	};
}
