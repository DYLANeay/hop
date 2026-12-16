import { runListing, toLines } from "./command";
import type { CommandRunner } from "../ports/command-runner";

/** Lists the packages the user explicitly installed with dnf. */
export async function listDnf(run: CommandRunner): Promise<string[]> {
	// dnf5 prints names only with an explicit query format.
	const stdout = await runListing(run, [
		"dnf",
		"repoquery",
		"--userinstalled",
		"--qf",
		"%{name}\\n",
	]);
	return toLines(stdout);
}

/** Lists the names among these that the repositories of dnf know. */
export async function listAvailableDnf(
	run: CommandRunner,
	names: string[],
): Promise<string[]> {
	const command = ["dnf", "repoquery", "--qf", "%{name}\\n", ...names];
	return toLines(await runListing(run, command));
}
