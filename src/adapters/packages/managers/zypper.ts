import { runListing, toLines } from "../../system/command";
import type { Manager } from "../managers";

/** Exit code of a search that finds nothing. */
const NOTHING_FOUND = 104;

export const zypper: Manager = {
	async installed(run) {
		// zypper prints a table whose status column starts with "i" for installed rows.
		const stdout = await runListing(run, [
			"zypper",
			"--disable-repositories",
			"packages",
			"--userinstalled",
		]);
		return toLines(stdout)
			.filter((line) => line.startsWith("i"))
			.map((line) => line.split("|")[2]?.trim())
			.filter((name): name is string => Boolean(name));
	},
	async available(run, names) {
		const command = ["zypper", "-n", "search", "--match-exact"];
		const stdout = await runListing(
			run,
			[...command, "-t", "package", ...names],
			[NOTHING_FOUND],
		);
		return toLines(stdout).map((line) => line.split("|")[1]?.trim() ?? "");
	},
	refresh: "zypper refresh",
	install: ["zypper", "-n", "install"],
};
