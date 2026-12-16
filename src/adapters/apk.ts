import { runListing, toLines } from "./command";
import type { CommandRunner } from "../ports/command-runner";

/** Lists the packages the user explicitly installed with apk. */
export async function listApk(run: CommandRunner): Promise<string[]> {
	// apk keeps the packages the user asked for in the world file (apk-world(5)).
	// An entry may carry a version constraint, such as curl=8.14.1-r3,
	// or a repository tag, such as jq@edge.
	const stdout = await runListing(run, ["cat", "/etc/apk/world"]);
	return toLines(stdout)
		.map((entry) => entry.split(/[=<>~@]/)[0])
		.filter((name): name is string => Boolean(name));
}

/** Lists the names among these that the repositories of apk know. */
export async function listAvailableApk(
	run: CommandRunner,
	names: string[],
): Promise<string[]> {
	// Exits with 1 when a single name is unknown, and still prints the others.
	const command = ["apk", "search", "--quiet", "--exact", ...names];
	return toLines(await runListing(run, command, [1]));
}
