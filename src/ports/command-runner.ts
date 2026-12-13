/** Exit code the runner reports when the executable cannot be found. */
export const COMMAND_NOT_FOUND = 127;

export interface CommandResult {
	stdout: string;
	exitCode: number;
}

export interface CommandRunner {
	/** Runs a command without a shell and waits for it to exit. */
	run(command: readonly string[]): Promise<CommandResult>;
}
