export const PACKAGE_MANAGERS = [
	"pacman",
	"apt",
	"dnf",
	"zypper",
	"apk",
	"xbps",
] as const;

export type PackageManager = (typeof PACKAGE_MANAGERS)[number];

export function isPackageManager(value: unknown): value is PackageManager {
	return (PACKAGE_MANAGERS as readonly unknown[]).includes(value);
}

export interface Distro {
	id: string;
	name: string;
	packageManager: PackageManager;
}

/** The package name of one piece of software under each manager that has it. */
export type MappingEntry = Partial<Record<PackageManager, string>>;

export interface MappedPackage {
	/** Package name under the manager it comes from. */
	name: string;
	/** Package name under the target manager. */
	packageName: string;
}

export interface MappingResult {
	mapped: MappedPackage[];
	/** Packages that the table does not know for the target manager. */
	unmapped: string[];
}

export const SNAPSHOT_VERSION = 1;

/** What `hop export` prints, to be read back on the new machine. */
export interface Snapshot {
	version: typeof SNAPSHOT_VERSION;
	distro: Distro;
	packages: string[];
}

/** What moving a snapshot to this machine involves. */
export interface Plan {
	from: Distro;
	to: Distro;
	/** Mapped packages this machine does not have yet, and can install. */
	toInstall: MappedPackage[];
	/** Mapped packages this machine already has. */
	alreadyInstalled: MappedPackage[];
	/** Mapped packages that the repositories of this machine do not know. */
	unavailable: string[];
	/** Snapshot packages the table does not know for this machine's manager. */
	unmapped: string[];
	/** Snapshot packages that belong to the old machine, like its kernel: never installed. */
	system: string[];
}
