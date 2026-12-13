import { COMMAND_NOT_FOUND, type CommandRunner } from "../ports/command-runner";

/** Runs a read-only listing command and fails with a clear message otherwise. */
export async function runListing(
	runner: CommandRunner,
	command: readonly string[],
): Promise<string> {
	const result = await runner.run(command);

	if (result.exitCode !== 0) {
		const reason =
			result.exitCode === COMMAND_NOT_FOUND
				? "is not available on this system"
				: `failed with exit code ${result.exitCode}`;
		throw new Error(`${command[0]} ${reason} (command: ${command.join(" ")})`);
	}

	return result.stdout;
}

export function toLines(stdout: string): string[] {
	return stdout
		.split("\n")
		.map((line) => line.trim())
		.filter(Boolean);
}
