import { runListing, toLines } from "./command";
import type { CommandRunner } from "../ports/command-runner";

/** Lists the packages the user explicitly installed with xbps. */
export async function listXbps(run: CommandRunner): Promise<string[]> {
	// xbps-query prints pkgver: the package name followed by its version.
	const stdout = await runListing(run, ["xbps-query", "-m"]);
	return toLines(stdout).map(withoutVersion);
}

/** Lists the names that the repositories of xbps know. */
export async function listAvailableXbps(run: CommandRunner): Promise<string[]> {
	// Prints `[-] pkgver description` for each package.
	const stdout = await runListing(run, ["xbps-query", "-Rs", ""]);
	return toLines(stdout).map((line) =>
		withoutVersion(line.replace(/^\[.\] /, "").split(" ", 1)[0] ?? ""),
	);
}

/** Takes the version off a pkgver: gtk+3-3.24.51_1 is gtk+3. */
function withoutVersion(pkgver: string): string {
	const separator = pkgver.lastIndexOf("-");
	return separator > 0 ? pkgver.slice(0, separator) : pkgver;
}
