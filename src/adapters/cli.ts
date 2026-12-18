import { readFile } from "node:fs/promises";
import {
	isPackageManager,
	PACKAGE_MANAGERS,
	type MappedPackage,
	type MappingResult,
	type PackageManager,
	type Plan,
	type Snapshot,
} from "../domain/types";
import type { DetectResult } from "../application/detect";
import type { InstallPreview } from "../application/install";
import { version } from "../../package.json" with { type: "json" };

const USAGE = `Usage: hop <command>

Commands:
  detect                 Show the distribution, its package manager and the number of explicitly installed packages
  map --to <manager>     Show the installed packages mapped to another package manager
  export                 Print a JSON snapshot of the distribution and its explicit packages
  plan <file>            Show what moving a snapshot from hop export to this machine involves
  install <file> [--yes] Show the install command for that plan; run it with --yes
  --version              Show the version of hop

Managers: ${PACKAGE_MANAGERS.join(", ")}`;

interface CliCommands {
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
	const action = parse(args, commands);
	if (typeof action === "string") {
		console.error(`hop: ${action}\n\n${USAGE}`);
		return 1;
	}
	try {
		await action();
		return 0;
	} catch (error) {
		console.error(`hop: ${error instanceof Error ? error.message : error}`);
		return 1;
	}
}

/** The action that the arguments ask for, or what is wrong with them. */
function parse(
	[command, ...rest]: string[],
	commands: CliCommands,
): (() => Promise<void>) | string {
	switch (command) {
		case undefined:
			return "Missing command";
		case "--help":
		case "-h":
		case "help":
			return async () => console.log(USAGE);
		case "--version":
		case "-v":
			return async () => console.log(`hop ${version}`);
		case "detect":
			if (rest.length > 0) {
				return `Unknown argument: ${rest.join(" ")}`;
			}
			return async () => printDetect(await commands.detect());
		case "map": {
			const [flag, target] = rest;
			if (rest.length !== 2 || flag !== "--to") {
				return "Usage: hop map --to <manager>";
			}
			if (!isPackageManager(target)) {
				return `Unknown package manager: ${target}`;
			}
			return async () => printMap(target, await commands.map(target));
		}
		case "export":
			if (rest.length > 0) {
				return `Unknown argument: ${rest.join(" ")}`;
			}
			return async () =>
				console.log(JSON.stringify(await commands.export(), null, 2));
		case "plan": {
			const [file] = rest;
			if (rest.length !== 1 || file === undefined) {
				return "Usage: hop plan <file>";
			}
			return async () =>
				printPlan(await commands.plan(await readSnapshot(file)));
		}
		case "install": {
			const files = rest.filter((arg) => arg !== "--yes");
			const [file] = files;
			if (files.length !== 1 || rest.length > 2 || file === undefined) {
				return "Usage: hop install <file> [--yes]";
			}
			return async () =>
				install(
					await commands.install(await readSnapshot(file)),
					rest.includes("--yes"),
				);
		}
		default:
			return `Unknown command: ${command}`;
	}
}

function printDetect({ distro, explicitPackageCount }: DetectResult): void {
	console.log(`Distribution: ${distro.name}`);
	console.log(`Package manager: ${distro.packageManager}`);
	console.log(`Explicit packages: ${explicitPackageCount}`);
}

function printMap(
	target: PackageManager,
	{ mapped, unmapped }: MappingResult,
): void {
	console.log(`Target package manager: ${target}`);
	printMapped("Mapped", mapped);
	printNames("Unmapped", unmapped);
}

async function install(preview: InstallPreview, yes: boolean): Promise<void> {
	printPlan(preview.plan);
	if (preview.command === undefined) {
		console.log("Nothing to install.");
		return;
	}
	const command = preview.command.join(" ");
	if (!yes) {
		console.log(`Would run: ${command}`);
		console.log("Run again with --yes to install.");
		return;
	}
	console.log(`Running: ${command}`);
	await preview.apply();
	console.log("Done.");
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
}: Plan): void {
	console.log(`From: ${from.name} (${from.packageManager})`);
	console.log(`To: ${to.name} (${to.packageManager})`);
	printMapped("To install", toInstall);
	printMapped("Already installed", alreadyInstalled);
	printNames("Not available here", unavailable);
	printNames("Unmapped", unmapped);
	printNames("System, not moved", system);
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
