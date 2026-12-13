import type { PackageManager } from "../domain/types";

export interface PackageLister {
	/** Lists the packages the user asked to install, without their dependencies. */
	list(manager: PackageManager): Promise<string[]>;
}
