import { runListing, toLines } from "./command";
import type { CommandRunner } from "../ports/command-runner";

/** Lists the packages the user explicitly installed with apt. */
export async function listApt(run: CommandRunner): Promise<string[]> {
	const stdout = await runListing(run, ["apt-mark", "showmanual"]);
	return toLines(stdout);
}
