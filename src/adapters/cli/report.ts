import type { UnpackResult } from "../../domain/home/archive";
import type { LeftOutReason, PackList } from "../../domain/home/home";
import type {
	MappedPackage,
	MappingResult,
	PackageManager,
	Plan,
} from "../../domain/packages/types";
import type { DetectResult } from "../../application/packages/detect";

const LEFT_OUT: Record<LeftOutReason, string> = {
	excluded: "excluded with --exclude",
	rebuilt: "rebuilt by the programs",
	name: "tar cannot take this name",
	documents: "personal, add --documents",
	secrets: "private key, add --secrets",
};

export function printDetect({
	distro,
	explicitPackageCount,
}: DetectResult): void {
	console.log(`Distribution: ${distro.name}`);
	console.log(`Package manager: ${distro.packageManager}`);
	console.log(`Explicit packages: ${explicitPackageCount}`);
}

export function printMap(
	target: PackageManager,
	{ mapped, unmapped }: MappingResult,
): void {
	console.log(`Target package manager: ${target}`);
	printMapped("Mapped", mapped);
	printNames("Unmapped", unmapped);
}

export function printUnpack(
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

export function printPlan({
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

export function printPackList(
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
