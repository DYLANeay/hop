import { runListing, toLines } from "../../system/command";
import type { Manager } from "../managers";

export const xbps: Manager = {
	async installed(run) {
		// xbps-query prints pkgver: the package name followed by its version.
		const stdout = await runListing(run, ["xbps-query", "-m"]);
		return toLines(stdout).map(withoutVersion);
	},
	async available(run) {
		// Prints `[-] pkgver description` for each package.
		const stdout = await runListing(run, ["xbps-query", "-Rs", ""]);
		return toLines(stdout).map((line) =>
			withoutVersion(line.replace(/^\[.\] /, "").split(" ", 1)[0] ?? ""),
		);
	},
	refresh: "xbps-install -S",
	install: ["xbps-install", "-y"],
};

/** Takes the version off a pkgver: gtk+3-3.24.51_1 is gtk+3. */
function withoutVersion(pkgver: string): string {
	const separator = pkgver.lastIndexOf("-");
	return separator > 0 ? pkgver.slice(0, separator) : pkgver;
}
