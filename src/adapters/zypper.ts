import { runListing, toLines } from "./command";
import type { CommandRunner } from "../ports/command-runner";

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
