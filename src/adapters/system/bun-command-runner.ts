import {
	COMMAND_NOT_FOUND,
	type CommandRunner,
} from "../../ports/system/command-runner";

export function createBunCommandRunner(): CommandRunner {
	return {
		async run(command) {
			const child = start(() =>
				Bun.spawn([...command], { stdout: "pipe", stderr: "ignore" }),
			);
			if (child === undefined) {
				return { stdout: "", exitCode: COMMAND_NOT_FOUND };
			}
			const stdout = await child.stdout.text();
			return { stdout, exitCode: await child.exited };
		},
		async runAttached(command) {
			const child = start(() =>
				Bun.spawn([...command], {
					stdin: "inherit",
					stdout: "inherit",
					stderr: "inherit",
				}),
			);
			return child === undefined ? COMMAND_NOT_FOUND : child.exited;
		},
		async runPiped(command, read) {
			const child = start(() =>
				Bun.spawn([...command], {
					stdin: "inherit",
					stdout: "pipe",
					stderr: "inherit",
				}),
			);
			if (child === undefined) {
				return COMMAND_NOT_FOUND;
			}
			try {
				await read(child.stdout);
			} catch (error) {
				child.kill();
				await child.exited;
				throw error;
			}
			return child.exited;
		},
	};
}

/** Starts a command, or gives undefined when its executable does not exist. */
function start<Child>(spawn: () => Child): Child | undefined {
	try {
		return spawn();
	} catch (error) {
		if (error instanceof Error && "code" in error && error.code === "ENOENT") {
			return undefined;
		}
		throw error;
	}
}
