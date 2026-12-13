import { identifyDistro, parseOsRelease } from "../domain/distro";
import type { DistroDetector } from "../ports/distro-detector";
import { runListing } from "./command";
import type { CommandRunner } from "../ports/command-runner";

export function createOsReleaseDetector(run: CommandRunner): DistroDetector {
	return {
		async detect() {
			const stdout = await runListing(run, ["cat", "/etc/os-release"]);
			return identifyDistro(parseOsRelease(stdout));
		},
	};
}
