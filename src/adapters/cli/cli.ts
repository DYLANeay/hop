import type { UnpackResult } from "../../domain/home/archive";
import type { PackList, PackOptions } from "../../domain/home/home";
import {
	isPackageManager,
	PACKAGE_MANAGERS,
	type MappingResult,
	type PackageManager,
	type Plan,
	type Snapshot,
} from "../../domain/packages/types";
import type { DetectResult } from "../../application/packages/detect";
import type { InstallPreview } from "../../application/packages/install";
import { version } from "../../../package.json" with { type: "json" };
import {
	printDetect,
	printMap,
	printPackList,
	printPlan,
	printUnpack,
} from "./report";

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
