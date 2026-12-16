import { runListing, toLines } from "./command";
import type { CommandRunner } from "../ports/command-runner";

/** Lists the packages the user explicitly installed with pacman. */
export async function listPacman(run: CommandRunner): Promise<string[]> {
	const stdout = await runListing(run, ["pacman", "-Qeq"]);
	return toLines(stdout);
}

/** Lists the names that the repositories of pacman know. */
export async function listAvailablePacman(
	run: CommandRunner,
): Promise<string[]> {
	return toLines(await runListing(run, ["pacman", "-Slq"]));
}
