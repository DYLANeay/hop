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
