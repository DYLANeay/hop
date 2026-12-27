import type { Plan } from "../../domain/packages/types";
import type { PackageInstaller } from "../../ports/packages/package-installer";

/** The plan, and when there is something to install, the command and how to run it. */
export type InstallPreview =
	| { plan: Plan; command: undefined }
	| {
			plan: Plan;
			command: readonly string[];
			/** Runs the command; the caller decides whether to. */
			apply: () => Promise<void>;
	  };

/** Plans the snapshot, then prepares the install without running it. */
export function createInstallUseCase(
	plan: (snapshotContent: string) => Promise<Plan>,
	installer: PackageInstaller,
) {
	return async (snapshotContent: string): Promise<InstallPreview> => {
		const result = await plan(snapshotContent);
		const manager = result.to.packageManager;
		// Two packages can be a single one here, like bluez and bluez-utils.
		const packages = [
			...new Set(result.toInstall.map(({ packageName }) => packageName)),
		];

		if (packages.length === 0) {
			return { plan: result, command: undefined };
		}
		return {
			plan: result,
			command: installer.command(manager, packages),
			apply: () => installer.install(manager, packages),
		};
	};
}
