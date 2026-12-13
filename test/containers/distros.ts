import type { PackageManager } from "../../src/domain/types";

export type Target = "bun-linux-x64" | "bun-linux-x64-musl";

export interface Distro {
	image: string;
	target: Target;
	manager: PackageManager;
	/** Installs jq, which every manager has in the mapping table, and what the musl binary needs. */
	install: string;
	/** Another manager to map the installed packages to. */
	mapTo: PackageManager;
}

const APT_INSTALL = "apt-get update && apt-get install -y jq";

/**
 * Same images as test/fixtures, plus Ubuntu, which is only known through ID_LIKE.
 * Void uses its official image: the one on Docker Hub points to a retired mirror.
 */
export const DISTROS: Record<string, Distro> = {
	arch: {
		image: "archlinux:latest",
		target: "bun-linux-x64",
		manager: "pacman",
		install: "pacman -Sy --noconfirm jq",
		mapTo: "apt",
	},
	debian: {
		image: "debian:stable",
		target: "bun-linux-x64",
		manager: "apt",
		install: APT_INSTALL,
		mapTo: "pacman",
	},
	ubuntu: {
		image: "ubuntu:latest",
		target: "bun-linux-x64",
		manager: "apt",
		install: APT_INSTALL,
		mapTo: "dnf",
	},
	fedora: {
		image: "fedora:latest",
		target: "bun-linux-x64",
		manager: "dnf",
		install: "dnf install -y jq",
		mapTo: "zypper",
	},
	opensuse: {
		image: "opensuse/tumbleweed:latest",
		target: "bun-linux-x64",
		manager: "zypper",
		install: "zypper -n in jq",
		mapTo: "apk",
	},
	alpine: {
		image: "alpine:latest",
		target: "bun-linux-x64-musl",
		manager: "apk",
		install: "apk add libstdc++ libgcc jq",
		mapTo: "xbps",
	},
	void: {
		image: "ghcr.io/void-linux/void-musl:latest",
		target: "bun-linux-x64-musl",
		manager: "xbps",
		install: "xbps-install -Syu xbps && xbps-install -y libstdc++ libgcc jq",
		mapTo: "pacman",
	},
};
