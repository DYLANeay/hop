import { readFile } from "node:fs/promises";
import {
	PACKAGE_MANAGERS,
	type MappedPackage,
	type MappingResult,
	type PackageManager,
	type Plan,
	type Snapshot,
} from "../domain/types";
import type { DetectResult } from "../application/detect";
import type { InstallPreview } from "../application/install";

const USAGE = `Usage: hop <command>

Commands:
  detect                 Show the distribution, its package manager and the number of explicitly installed packages
  map --to <manager>     Show the installed packages mapped to another package manager
  export                 Print a JSON snapshot of the distribution and its explicit packages
  plan <file>            Show what moving a snapshot from hop export to this machine involves
  install <file> [--yes] Show the install command for that plan; run it with --yes

Managers: ${PACKAGE_MANAGERS.join(", ")}`;

export interface CliCommands {
	detect: () => Promise<DetectResult>;
	map: (target: PackageManager) => Promise<MappingResult>;
	export: () => Promise<Snapshot>;
	plan: (snapshotContent: string) => Promise<Plan>;
	install: (snapshotContent: string) => Promise<InstallPreview>;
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
		case "plan": {
			const [file] = rest;
			if (rest.length !== 1 || file === undefined) {
				return usageError("Usage: hop plan <file>");
			}
			try {
				return printPlan(await commands.plan(await readSnapshot(file)));
			} catch (error) {
				return failure(error);
			}
		}
		case "install": {
			const files = rest.filter((arg) => arg !== "--yes");
			const [file] = files;
			if (files.length !== 1 || rest.length > 2 || file === undefined) {
				return usageError("Usage: hop install <file> [--yes]");
			}
			try {
				return await install(
					await commands.install(await readSnapshot(file)),
					rest.includes("--yes"),
				);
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
	printNames("Unmapped", unmapped);
	return 0;
}

async function install(preview: InstallPreview, yes: boolean): Promise<number> {
	printPlan(preview.plan);
	if (preview.command === undefined) {
		console.log("Nothing to install.");
		return 0;
	}
	const command = preview.command.join(" ");
	if (!yes) {
		console.log(`Would run: ${command}`);
		console.log("Run again with --yes to install.");
		return 0;
	}
	console.log(`Running: ${command}`);
	await preview.apply();
	console.log("Done.");
	return 0;
}

async function readSnapshot(file: string): Promise<string> {
	try {
		return await readFile(file, "utf8");
	} catch {
		throw new Error(`Cannot read ${file}`);
	}
}

function printPlan({
	from,
	to,
	toInstall,
	alreadyInstalled,
	unavailable,
	unmapped,
	system,
}: Plan): number {
	console.log(`From: ${from.name} (${from.packageManager})`);
	console.log(`To: ${to.name} (${to.packageManager})`);
	printMapped("To install", toInstall);
	printMapped("Already installed", alreadyInstalled);
	printNames("Not available here", unavailable);
	printNames("Unmapped", unmapped);
	printNames("System, not moved", system);
	return 0;
}

function printNames(title: string, names: string[]): void {
	console.log(`${title} (${names.length}):`);
	for (const name of names) {
		console.log(`  ${name}`);
	}
}

function printMapped(title: string, packages: MappedPackage[]): void {
	console.log(`${title} (${packages.length}):`);
	for (const { name, packageName } of packages) {
		console.log(`  ${name} -> ${packageName}`);
	}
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
