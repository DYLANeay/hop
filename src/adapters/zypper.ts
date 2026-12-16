import { runListing, toLines } from "./command";
import type { CommandRunner } from "../ports/command-runner";

/** Exit code of a search that finds nothing. */
const NOTHING_FOUND = 104;

/** Lists the packages the user explicitly installed with zypper. */
export async function listZypper(run: CommandRunner): Promise<string[]> {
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
}

/** Lists the names among these that the repositories of zypper know. */
export async function listAvailableZypper(
	run: CommandRunner,
	names: string[],
): Promise<string[]> {
	const command = ["zypper", "-n", "search", "--match-exact"];
	const stdout = await runListing(
		run,
		[...command, "-t", "package", ...names],
		[NOTHING_FOUND],
	);
	return toLines(stdout).map((line) => line.split("|")[1]?.trim() ?? "");
}
