import { runListing, toLines } from "./command";
import type { CommandRunner } from "../ports/command-runner";

/** Lists the packages the user explicitly installed with xbps. */
export async function listXbps(run: CommandRunner): Promise<string[]> {
	// xbps-query prints pkgver: the package name followed by its version.
	const stdout = await runListing(run, ["xbps-query", "-m"]);
	return toLines(stdout).map((pkgver) => {
		const separator = pkgver.lastIndexOf("-");
		return separator > 0 ? pkgver.slice(0, separator) : pkgver;
	});
}
