import { COMMAND_NOT_FOUND, type CommandRunner } from "../ports/command-runner";

/** Runs a read-only listing command and fails with a clear message otherwise. */
export async function runListing(
	runner: CommandRunner,
	command: readonly string[],
): Promise<string> {
	const result = await runner.run(command);

	if (result.exitCode !== 0) {
		throw commandError(command, result.exitCode);
	}

	return result.stdout;
}

/** Describes a failed command, naming the executable that was run. */
export function commandError(
	command: readonly string[],
	exitCode: number,
): Error {
	if (exitCode === COMMAND_NOT_FOUND) {
		return new Error(
			`${command[0]} is not available on this system (command: ${command.join(" ")})`,
		);
	}
	return new Error(
		`${command[0]} failed with exit code ${exitCode} (command: ${command.join(" ")})`,
	);
}

export function toLines(stdout: string): string[] {
	return stdout
		.split("\n")
		.map((line) => line.trim())
		.filter(Boolean);
}
