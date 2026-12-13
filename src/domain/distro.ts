import type { Distro, PackageManager } from "./types";

/** `ID` (or `ID_LIKE`) values of /etc/os-release and the package manager they use. */
const PACKAGE_MANAGER_BY_DISTRO_ID = new Map<string, PackageManager>([
	["arch", "pacman"],
	["debian", "apt"],
	["fedora", "dnf"],
	["rhel", "dnf"],
	["opensuse", "zypper"],
	["suse", "zypper"],
	["alpine", "apk"],
	["void", "xbps"],
]);

export interface OsRelease {
	id: string;
	name: string;
	/** Values of `ID_LIKE`, in the order they appear. */
	like: string[];
}

/** Parses the content of `/etc/os-release` (os-release(5)). */
export function parseOsRelease(content: string): OsRelease {
	const values: Record<string, string> = {};

	for (const line of content.split(/\r?\n/)) {
		const separator = line.indexOf("=");
		if (separator === -1 || line.startsWith("#")) {
			continue;
		}

		const key = line.slice(0, separator).trim();
		const value = unquote(line.slice(separator + 1).trim());
		values[key] ??= value;
	}

	return {
		id: values.ID ?? "",
		name: values.PRETTY_NAME ?? values.NAME ?? values.ID ?? "",
		like: (values.ID_LIKE ?? "").split(/\s+/).filter(Boolean),
	};
}

/** Resolves a distro to its package manager: by `ID` first, then by `ID_LIKE`. */
export function identifyDistro(osRelease: OsRelease): Distro {
	const manager =
		PACKAGE_MANAGER_BY_DISTRO_ID.get(osRelease.id) ??
		osRelease.like
			.map((like) => PACKAGE_MANAGER_BY_DISTRO_ID.get(like))
			.find(Boolean);

	if (!manager) {
		throw new Error(`Unsupported distribution: ${osRelease.id || "(no ID)"}`);
	}

	return { id: osRelease.id, name: osRelease.name, packageManager: manager };
}

function unquote(value: string): string {
	const quote = value[0];
	if (
		(quote === '"' || quote === "'") &&
		value.at(-1) === quote &&
		value.length >= 2
	) {
		return value.slice(1, -1);
	}
	return value;
}
