import {
	PACKAGE_MANAGERS,
	type MappingResult,
	type PackageManager,
	type Snapshot,
} from "../domain/types";
import type { DetectResult } from "../application/detect";

const USAGE = `Usage: hop <command>

Commands:
  detect                 Show the distribution, its package manager and the number of explicitly installed packages
  map --to <manager>     Show the installed packages mapped to another package manager
  export                 Print a JSON snapshot of the distribution and its explicit packages

Managers: ${PACKAGE_MANAGERS.join(", ")}`;

export interface CliCommands {
	detect: () => Promise<DetectResult>;
	map: (target: PackageManager) => Promise<MappingResult>;
	export: () => Promise<Snapshot>;
}

/** Parses the arguments, runs the command and prints its report. Returns the exit code. */
export async function runCli(
	args: string[],
	commands: CliCommands,
): Promise<number> {
	const [command, ...rest] = args;

	switch (command) {
		case undefined:
			return usageError("Missing command");
		case "--help":
		case "-h":
		case "help":
			console.log(USAGE);
			return 0;
		case "detect": {
			if (rest.length > 0) {
				return usageError(`Unknown argument: ${rest.join(" ")}`);
			}
			try {
				const { distro, explicitPackageCount } = await commands.detect();
				console.log(`Distribution: ${distro.name}`);
				console.log(`Package manager: ${distro.packageManager}`);
				console.log(`Explicit packages: ${explicitPackageCount}`);
				return 0;
			} catch (error) {
				return failure(error);
			}
		}
		case "map": {
			if (rest.length !== 2 || rest[0] !== "--to") {
				return usageError("Usage: hop map --to <manager>");
			}
			const target = rest[1];
			if (!isPackageManager(target)) {
				return usageError(`Unknown package manager: ${target}`);
			}
			try {
				return printMap(target, await commands.map(target));
			} catch (error) {
				return failure(error);
			}
		}
		case "export": {
			if (rest.length > 0) {
				return usageError(`Unknown argument: ${rest.join(" ")}`);
			}
			try {
				console.log(JSON.stringify(await commands.export(), null, 2));
				return 0;
			} catch (error) {
				return failure(error);
			}
		}
		default:
			return usageError(`Unknown command: ${command}`);
	}
}

function printMap(
	target: PackageManager,
	{ mapped, unmapped }: MappingResult,
): number {
	console.log(`Target package manager: ${target}`);
	console.log(`Mapped (${mapped.length}):`);
	for (const { name, packageName } of mapped) {
		console.log(`  ${name} -> ${packageName}`);
	}
	console.log(`Unmapped (${unmapped.length}):`);
	for (const packageName of unmapped) {
		console.log(`  ${packageName}`);
	}
	return 0;
}

function failure(error: unknown): number {
	console.error(`hop: ${error instanceof Error ? error.message : error}`);
	return 1;
}

function usageError(message: string): number {
	console.error(`hop: ${message}\n\n${USAGE}`);
	return 1;
}

function isPackageManager(value: string | undefined): value is PackageManager {
	return (
		value !== undefined &&
		(PACKAGE_MANAGERS as readonly string[]).includes(value)
	);
}
