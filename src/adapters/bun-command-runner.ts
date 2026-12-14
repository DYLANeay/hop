import { COMMAND_NOT_FOUND, type CommandRunner } from "../ports/command-runner";

export function createBunCommandRunner(): CommandRunner {
	return {
		async run(command) {
			try {
				const child = Bun.spawn([...command], {
					stdout: "pipe",
					stderr: "ignore",
				});
				const stdout = await child.stdout.text();
				const exitCode = await child.exited;
				return { stdout, exitCode };
			} catch (error) {
				if (isNotFound(error)) {
					return { stdout: "", exitCode: COMMAND_NOT_FOUND };
				}
				throw error;
			}
		},
		async runAttached(command) {
			try {
				return await Bun.spawn([...command], {
					stdin: "inherit",
					stdout: "inherit",
					stderr: "inherit",
				}).exited;
			} catch (error) {
				if (isNotFound(error)) {
					return COMMAND_NOT_FOUND;
				}
				throw error;
			}
		},
	};
}

function isNotFound(error: unknown): boolean {
	return error instanceof Error && "code" in error && error.code === "ENOENT";
}
