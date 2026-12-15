import type { PackageManager } from "../../src/domain/types";

export type Target = "bun-linux-x64" | "bun-linux-x64-musl";

export interface Distro {
	image: string;
	target: Target;
	manager: PackageManager;
	/** Makes the image ready for hop: package index, and the libraries the musl binary needs. */
	prepare: string;
	/** Installs jq, which every manager has in the mapping table. */
	installJq: string;
	/** Another manager to map the installed packages to. */
	mapTo: PackageManager;
}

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
		mapTo: "apt",
	},
	debian: {
		image: "debian:stable",
		target: "bun-linux-x64",
		manager: "apt",
		prepare: "apt-get update",
		installJq: "apt-get install -y jq",
		mapTo: "pacman",
	},
	ubuntu: {
		image: "ubuntu:latest",
		target: "bun-linux-x64",
		manager: "apt",
		prepare: "apt-get update",
		installJq: "apt-get install -y jq",
		mapTo: "dnf",
	},
	fedora: {
		image: "fedora:latest",
		target: "bun-linux-x64",
		manager: "dnf",
		prepare: "dnf makecache",
		installJq: "dnf install -y jq",
		mapTo: "zypper",
	},
	opensuse: {
		image: "opensuse/tumbleweed:latest",
		target: "bun-linux-x64",
		manager: "zypper",
		prepare: `${OPENSUSE_WITHOUT_MIRRORS} && zypper -n refresh`,
		installJq: "zypper -n in jq",
		mapTo: "apk",
	},
	alpine: {
		image: "alpine:latest",
		target: "bun-linux-x64-musl",
		manager: "apk",
		prepare: "apk add libstdc++ libgcc",
		installJq: "apk add jq",
		mapTo: "xbps",
	},
	void: {
		image: "ghcr.io/void-linux/void-musl:latest",
		target: "bun-linux-x64-musl",
		manager: "xbps",
		prepare: "xbps-install -Syu xbps && xbps-install -y libstdc++ libgcc",
		installJq: "xbps-install -y jq",
		mapTo: "pacman",
	},
};
