import type { PackageManager } from "../../src/domain/packages/types";

export type Target = "bun-linux-x64" | "bun-linux-x64-musl";

export interface Distro {
	image: string;
	target: Target;
	manager: PackageManager;
	/** Makes the image ready for hop: package index, the libraries the musl binary needs, and what a real install has. */
	prepare: string;
	/** Installs jq, which every manager has in the mapping table. */
	installJq: string;
	/** Prints the name of every package of the repositories, one per line. */
	listAvailable: string;
	/** Another manager to map the installed packages to. */
	mapTo: PackageManager;
	/** An earlier release, that does not know every name of the mapping table. */
	older?: true;
}

const APT_AVAILABLE = "apt-cache dumpavail | sed -n 's/^Package: //p'";

/** The default host redirects to mirrors, and some miss files that the repository index lists. */
const OPENSUSE_WITHOUT_MIRRORS =
	"sed -i s/download.opensuse.org/downloadcontentcdn.opensuse.org/ /etc/zypp/repos.d/*.repo";

/**
 * Same images as test/fixtures, plus Ubuntu, which is only known through ID_LIKE.
 * Void uses its official image: the one on Docker Hub points to a retired mirror.
 */
export const DISTROS: Record<string, Distro> = {
	arch: {
		image: "archlinux:latest",
		target: "bun-linux-x64",
		manager: "pacman",
		prepare: "pacman -Sy",
		installJq: "pacman -S --noconfirm jq",
		listAvailable: "pacman -Slq",
		mapTo: "apt",
	},
	debian: {
		image: "debian:stable",
		target: "bun-linux-x64",
		manager: "apt",
		prepare: "apt-get update",
		installJq: "apt-get install -y jq",
		listAvailable: APT_AVAILABLE,
		mapTo: "pacman",
	},
	"debian-oldstable": {
		image: "debian:oldstable",
		target: "bun-linux-x64",
		manager: "apt",
		prepare: "apt-get update",
		installJq: "apt-get install -y jq",
		listAvailable: APT_AVAILABLE,
		mapTo: "pacman",
		older: true,
	},
	ubuntu: {
		image: "ubuntu:latest",
		target: "bun-linux-x64",
		manager: "apt",
		prepare: "apt-get update",
		installJq: "apt-get install -y jq",
		listAvailable: APT_AVAILABLE,
		mapTo: "dnf",
	},
	"ubuntu-24.04": {
		image: "ubuntu:24.04",
		target: "bun-linux-x64",
		manager: "apt",
		prepare: "apt-get update",
		installJq: "apt-get install -y jq",
		listAvailable: APT_AVAILABLE,
		mapTo: "dnf",
		older: true,
	},
	fedora: {
		image: "fedora:latest",
		target: "bun-linux-x64",
		manager: "dnf",
		prepare: "dnf makecache",
		installJq: "dnf install -y jq",
		listAvailable: "dnf -q repoquery --qf '%{name}\\n'",
		mapTo: "zypper",
	},
	opensuse: {
		image: "opensuse/tumbleweed:latest",
		target: "bun-linux-x64",
		manager: "zypper",
		prepare: `${OPENSUSE_WITHOUT_MIRRORS} && zypper -n refresh`,
		installJq: "zypper -n in jq",
		listAvailable: `zypper -x search -t package | sed -n 's/.* name="\\([^"]*\\)".*/\\1/p'`,
		mapTo: "apk",
	},
	alpine: {
		image: "alpine:latest",
		target: "bun-linux-x64-musl",
		manager: "apk",
		prepare: "apk add libstdc++ libgcc",
		installJq: "apk add jq",
		listAvailable: "apk search -q",
		mapTo: "xbps",
	},
	void: {
		image: "ghcr.io/void-linux/void-musl:latest",
		target: "bun-linux-x64-musl",
		manager: "xbps",
		prepare:
			"xbps-install -Syu xbps && xbps-install -y libstdc++ libgcc tar gzip",
		installJq: "xbps-install -y jq",
		listAvailable: "xbps-query -Rs '' | awk '{ print $2 }' | sed 's/-[^-]*$//'",
		mapTo: "pacman",
	},
};
