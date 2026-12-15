import type { PackageManager } from "../../src/domain/types";

/** Where to read the packages of a distribution, and how. */
export interface Source {
	image: string;
	/**
	 * Prints one fact per line about every package of the repositories:
	 * `site <name> <url>`, or `command <name> <command>`. A name without any site has `-`.
	 */
	script: string;
}

/** Keeps the commands of `<name> <path>` lines. */
const COMMANDS_OF_PATHS = `awk '$2 ~ /^\\/?usr\\/s?bin\\/[^\\/]+$/ { sub(/.*\\//, "", $2); print "command", $1, $2 }'`;

/** Reads the package index that dnf and zypper repositories share. */
const RPM_INDEX = `awk -F '[<>]' '
	/^ *<package / || /^<package / { name = ""; source = 0 }
	$2 == "name" && name == "" { name = $3 }
	$2 == "arch" { source = ($3 == "src") }
	$2 == "url" && !source { gsub(/&amp;/, "\\\\&", $3); print "site", name, ($3 == "" ? "-" : $3) }
	$2 == "url/" && !source { print "site", name, "-" }
	$2 ~ /^file/ && $3 ~ /^\\/usr\\/s?bin\\/[^\\/]+$/ && !source { sub(/.*\\//, "", $3); print "command", name, $3 }
'`;

const deb = (archive: string, suite: string, components: string[]) =>
	[
		"apt-get update >&2",
		"apt-get install -y curl >&2",
		`apt-cache dumpavail | awk '/^Package: / { name = $2; site = "-" } /^Homepage: / { site = $2 } /^$/ { print "site", name, site }'`,
		...components.map(
			(path) =>
				`curl -fsSL ${archive}/dists/${suite}/${path}.gz | gunzip | awk '$1 ~ /^usr\\/s?bin\\/[^\\/]+$/ && NF == 2 { sub(/.*\\//, "", $1); n = split($2, names, ","); for (i = 1; i <= n; i++) { sub(/.*\\//, "", names[i]); print "command", names[i], $1 } }'`,
		),
	].join(" && ");

/** Ubuntu comes with Debian: both use apt, so a name must exist in both. */
export const UBUNTU: Source = {
	image: "ubuntu:latest",
	script: `apt-get update >&2 && apt-cache dumpavail | sed -n 's/^Package: \\(.*\\)/site \\1 -/p'`,
};

export const SOURCES: Record<PackageManager, Source> = {
	pacman: {
		image: "archlinux:latest",
		script: [
			"pacman -Sy >&2",
			"pacman -Fy >&2",
			`LC_ALL=C pacman -Si | awk '$1 == "Name" { name = $3 } $1 == "URL" { print "site", name, ($3 == "None" ? "-" : $3) }'`,
			`pacman -Fl | ${COMMANDS_OF_PATHS}`,
		].join(" && "),
	},
	apt: {
		image: "debian:stable",
		script: deb("http://deb.debian.org/debian", "stable", [
			"main/Contents-amd64",
			"main/Contents-all",
		]),
	},
	dnf: {
		image: "fedora:latest",
		script: [
			"dnf install -y zchunk zstd gawk >&2",
			"dnf makecache >&2",
			`for index in /var/cache/libdnf5/*/repodata/*primary.xml*; do case $index in *.zck) unzck --stdout $index ;; *.zst) zstdcat $index ;; *.gz) zcat $index ;; esac; done | ${RPM_INDEX}`,
		].join(" && "),
	},
	zypper: {
		image: "opensuse/tumbleweed:latest",
		script: [
			// The default host redirects to mirrors, and some miss files that the index lists.
			"sed -i s/download.opensuse.org/downloadcontentcdn.opensuse.org/ /etc/zypp/repos.d/*.repo",
			"zypper -n refresh >&2",
			"zypper -n install gawk zstd gzip >&2",
			`for index in /var/cache/zypp/raw/*/repodata/*primary.xml*; do case $index in *.zst) zstdcat $index ;; *.gz) zcat $index ;; esac; done | ${RPM_INDEX}`,
		].join(" && "),
	},
	apk: {
		image: "alpine:latest",
		script: [
			"apk update >&2",
			`for index in $(find / -xdev -name 'APKINDEX*.tar.gz'); do tar xzOf $index APKINDEX; echo; done | awk '
	/^P:/ { name = substr($0, 3) }
	/^U:/ { print "site", name, (length($0) > 2 ? substr($0, 3) : "-") }
	/^p:/ { n = split(substr($0, 3), provides, " "); for (i = 1; i <= n; i++) if (sub(/^cmd:/, "", provides[i])) { sub(/=.*/, "", provides[i]); print "command", name, provides[i] } }'`,
		].join(" && "),
	},
	xbps: {
		image: "ghcr.io/void-linux/void-musl:latest",
		script: [
			"xbps-install -Syu xbps >&2",
			"xbps-install -y xtools git >&2",
			"xlocate -S >&2",
			`xbps-query -Rs '' -p homepage | awk '{ name = $1; sub(/-[^-]*$/, "", name); print "site", name, $2 }'`,
			`xlocate '/usr/' | sed 's/ ->.*//' | awk '{ sub(/-[^-]*$/, "", $1); print }' | ${COMMANDS_OF_PATHS}`,
		].join(" && "),
	},
};
