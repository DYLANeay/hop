import type { PackageManager } from "../../domain/packages/types";

export interface PackageInstaller {
	/** The exact command `install` runs, to show it before changing anything. */
	command(manager: PackageManager, packages: string[]): readonly string[];
	install(manager: PackageManager, packages: string[]): Promise<void>;
}
