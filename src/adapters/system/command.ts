import {
	COMMAND_NOT_FOUND,
	type CommandRunner,
} from "../../ports/system/command-runner";

/**
 * Runs a read-only listing command and fails with a clear message otherwise.
 * Some managers exit with an error when a search finds nothing: `accepted` lets it through.
 */
export async function runListing(
	runner: CommandRunner,
	command: readonly string[],
	accepted: readonly number[] = [],
): Promise<string> {
	const result = await runner.run(command);

	if (result.exitCode !== 0 && !accepted.includes(result.exitCode)) {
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
