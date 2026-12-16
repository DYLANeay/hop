import { runListing, toLines } from "./command";
import type { CommandRunner } from "../ports/command-runner";

/** Lists the packages the user explicitly installed with apt. */
export async function listApt(run: CommandRunner): Promise<string[]> {
	const stdout = await runListing(run, ["apt-mark", "showmanual"]);
	return toLines(stdout);
}

/** Lists the names among these that the repositories of apt know. */
export async function listAvailableApt(
	run: CommandRunner,
	names: string[],
): Promise<string[]> {
	// Prints `name | version | repository`, and nothing for an unknown name.
	const stdout = await runListing(run, ["apt-cache", "madison", ...names]);
	return toLines(stdout).map((line) => line.split("|", 1)[0]?.trim() ?? "");
}
