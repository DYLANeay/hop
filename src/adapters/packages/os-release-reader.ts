import { identifyDistro, parseOsRelease } from "../../domain/packages/distro";
import type { DistroDetector } from "../../ports/packages/distro-detector";
import { runListing } from "../system/command";
import type { CommandRunner } from "../../ports/system/command-runner";

export function createOsReleaseDetector(run: CommandRunner): DistroDetector {
	return {
		async detect() {
			const stdout = await runListing(run, ["cat", "/etc/os-release"]);
			return identifyDistro(parseOsRelease(stdout));
		},
	};
}
