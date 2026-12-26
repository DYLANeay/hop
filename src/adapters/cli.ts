import type { UnpackResult } from "../domain/archive";
import type { LeftOutReason, PackList, PackOptions } from "../domain/home";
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
  detect                  Show the distribution, its package manager and the number of explicitly installed packages
  map --to <manager>      Show the installed packages mapped to another package manager
  export                  Print a JSON snapshot of the distribution and its explicit packages
  plan <file>             Show what moving a snapshot from hop export or hop pack to this machine involves
  install <file> [--yes]  Show the install command for that plan; run it with --yes
  pack <archive>          Write the snapshot and the files of ~ into a new .tar.gz archive
       [--encrypt]        encrypted with a passphrase, in the age format
  pack --dry-run          List what hop pack would take from ~, biggest first
       [--documents]      with the visible folders, like Documents
       [--secrets]        with the SSH and GPG private keys
       [--exclude <path>] without that file or folder of ~, repeatable
  unpack <archive>        Put the files of a hop pack archive back into ~, keeping the files that exist
         [--overwrite]    replacing them instead
  --version               Show the version of hop

Managers: ${PACKAGE_MANAGERS.join(", ")}`;

interface CliCommands {
	detect: () => Promise<DetectResult>;
	map: (target: PackageManager) => Promise<MappingResult>;
	export: () => Promise<Snapshot>;
	plan: (snapshotContent: string) => Promise<Plan>;
	install: (snapshotContent: string) => Promise<InstallPreview>;
	packList: (options: PackOptions) => Promise<PackList>;
	pack: (
		archive: string,
		options: PackOptions,
		encrypt: boolean,
	) => Promise<PackList>;
	unpack: (archive: string, overwrite: boolean) => Promise<UnpackResult>;
	/** The snapshot in a file from `hop export` or in an archive from `hop pack`. */
	readSnapshot: (file: string) => Promise<string>;
}

const PACK_FLAGS = ["--dry-run", "--documents", "--secrets", "--encrypt"];

const SECRETS_WARNING =
	"Warning: the archive holds your private keys in clear. Keep it to yourself, and delete it after the move, or add --encrypt.";

const PACK_USAGE =
	"Usage: hop pack (<archive> [--encrypt] | --dry-run) [--documents] [--secrets] [--exclude <path>]...";

const LEFT_OUT: Record<LeftOutReason, string> = {
	excluded: "excluded with --exclude",
	rebuilt: "rebuilt by the programs",
	name: "tar cannot take this name",
	documents: "personal, add --documents",
	secrets: "private key, add --secrets",
};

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
			const file = oneFile(rest);
			if (file === undefined) {
				return "Usage: hop plan <file>";
			}
			return async () =>
				printPlan(await commands.plan(await commands.readSnapshot(file.path)));
		}
		case "install": {
			const file = oneFile(rest, "--yes");
			if (file === undefined) {
				return "Usage: hop install <file> [--yes]";
			}
			return async () =>
				install(
					await commands.install(await commands.readSnapshot(file.path)),
					file.flag,
				);
		}
		case "pack": {
			const parsed = parsePack(rest);
			if (parsed === undefined) {
				return PACK_USAGE;
			}
			const { archive, options, encrypt } = parsed;
			if (archive === undefined) {
				return async () =>
					printPackList(await commands.packList(options), "Would pack");
			}
			return async () => {
				if (options.secrets && !encrypt) {
					console.error(SECRETS_WARNING);
				}
				const list = await commands.pack(archive, options, encrypt);
				printPackList(list, "Packed", archive);
			};
		}
		case "unpack": {
			const archive = oneFile(rest, "--overwrite");
			if (archive === undefined) {
				return "Usage: hop unpack <archive> [--overwrite]";
			}
			return async () =>
				printUnpack(
					await commands.unpack(archive.path, archive.flag),
					archive.flag,
				);
		}
		default:
			return `Unknown command: ${command}`;
	}
}

/** The one path in `args`, and whether `flag` comes with it, or undefined when there is more. */
function oneFile(
	args: string[],
	flag?: string,
): { path: string; flag: boolean } | undefined {
	const paths = args.filter((arg) => arg !== flag);
	const [path] = paths;
	if (path === undefined || paths.length !== 1 || args.length > 2) {
		return undefined;
	}
	return { path, flag: paths.length < args.length };
}

/** The archive, none for a dry run, and the options of `hop pack`, or undefined when the arguments are wrong. */
function parsePack(
	args: string[],
): { archive?: string; options: PackOptions; encrypt: boolean } | undefined {
	const flags: string[] = [];
	const archives: string[] = [];
	const exclude: string[] = [];
	for (let index = 0; index < args.length; index++) {
		const arg = args[index] ?? "";
		if (arg === "--exclude") {
			const path = args[++index];
			if (path === undefined || path.startsWith("--")) {
				return undefined;
			}
			exclude.push(path);
		} else if (arg.startsWith("--")) {
			flags.push(arg);
		} else {
			archives.push(arg);
		}
	}
	if (
		new Set(flags).size !== flags.length ||
		flags.some((flag) => !PACK_FLAGS.includes(flag)) ||
		archives.length !== (flags.includes("--dry-run") ? 0 : 1) ||
		(flags.includes("--dry-run") && flags.includes("--encrypt"))
	) {
		return undefined;
	}
	return {
		archive: archives[0],
		options: {
			documents: flags.includes("--documents"),
			secrets: flags.includes("--secrets"),
			exclude,
		},
		encrypt: flags.includes("--encrypt"),
	};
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

function printUnpack(
	{ written, skipped }: UnpackResult,
	overwrite: boolean,
): void {
	console.log(
		`Unpacked ${written} ${written === 1 ? "file or link" : "files and links"}.`,
	);
	printNames("Kept, they already exist", skipped);
	if (skipped.length > 0 && !overwrite) {
		console.log("Run again with --overwrite to replace them.");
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

function printPackList(
	{ files, size, groups, leftOut, unreadable }: PackList,
	verb: string,
	archive?: string,
): void {
	const into = archive === undefined ? "" : ` into ${archive}`;
	console.log(
		`${verb} ${files} ${files === 1 ? "file" : "files"}, ${formatSize(size)}${into}:`,
	);
	for (const group of groups) {
		console.log(`  ${formatSize(group.size).padStart(8)}  ${group.path}`);
	}
	console.log(`Left out (${leftOut.length}):`);
	for (const { path, reason } of leftOut) {
		console.log(`  ${path} (${LEFT_OUT[reason]})`);
	}
	printNames("Cannot read", unreadable);
}

/** A size in bytes, with the unit that keeps it under 1000 once rounded. */
function formatSize(bytes: number): string {
	if (bytes < 1000) {
		return `${bytes} B`;
	}
	const units = ["kB", "MB", "GB", "TB"];
	let size = bytes / 1000;
	let unit = 0;
	while (Number(size.toFixed(1)) >= 1000 && unit < units.length - 1) {
		size /= 1000;
		unit++;
	}
	return `${size.toFixed(1)} ${units[unit]}`;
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
