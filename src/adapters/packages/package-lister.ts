import type { CommandRunner } from "../../ports/system/command-runner";
import type { PackageLister } from "../../ports/packages/package-lister";
import { MANAGERS } from "./managers";

/** In the repositories of every distribution: when it is unknown, the index is missing. */
const ALWAYS_AVAILABLE = "bash";

export function createPackageLister(run: CommandRunner): PackageLister {
	return {
		list: (manager) => MANAGERS[manager].installed(run),
		async available(manager, names) {
			if (names.length === 0) {
				return [];
			}
			const { available, refresh } = MANAGERS[manager];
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
