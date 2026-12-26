import type { PackageManager } from "../../domain/packages/types";

export interface PackageLister {
	/** Lists the packages the user asked to install, without their dependencies. */
	list(manager: PackageManager): Promise<string[]>;
	/** Keeps the names that the repositories of this machine know. */
	available(manager: PackageManager, names: string[]): Promise<string[]>;
}
