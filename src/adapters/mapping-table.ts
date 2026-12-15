import generated from "../data/generated-table.tsv" with { type: "text" };
import { applyOverrides } from "../domain/mapping";
import type { MappingEntry, PackageManager } from "../domain/types";

/**
 * Corrections written by hand: they win over the generated table, which fills in the
 * managers they leave out. For names that the generation misses, or gets only in part.
 */
export const OVERRIDES: MappingEntry[] = [
	{ pacman: "fd", apt: "fd-find", dnf: "fd-find" },
	{ pacman: "wget", dnf: "wget2-wget" },
	{ pacman: "docker", apt: "docker.io", dnf: "moby-engine" },
	{ pacman: "go", apt: "golang-go", dnf: "golang", zypper: "go" },
	{ pacman: "rust", apt: "rustc" },
	{
		pacman: "libreoffice-fresh",
		apt: "libreoffice",
		dnf: "libreoffice",
		zypper: "libreoffice",
		apk: "libreoffice",
		xbps: "libreoffice",
	},
	{
		pacman: "base-devel",
		apt: "build-essential",
		zypper: "patterns-devel-base-devel_basis",
		apk: "build-base",
		xbps: "base-devel",
	},
	{
		pacman: "noto-fonts",
		apt: "fonts-noto-core",
		dnf: "google-noto-sans-fonts",
		zypper: "google-noto-sans-fonts",
		apk: "font-noto",
		xbps: "noto-fonts-ttf",
	},
	{
		pacman: "noto-fonts-emoji",
		apt: "fonts-noto-color-emoji",
		dnf: "google-noto-color-emoji-fonts",
		zypper: "google-noto-coloremoji-fonts",
		apk: "font-noto-emoji",
		xbps: "noto-fonts-emoji",
	},
	{
		pacman: "tesseract-data-eng",
		apt: "tesseract-ocr-eng",
		dnf: "tesseract-langpack-eng",
		zypper: "tesseract-ocr-traineddata-eng",
		apk: "tesseract-ocr-data-eng",
		xbps: "tesseract-ocr-eng",
	},
	{
		pacman: "tesseract-data-fra",
		apt: "tesseract-ocr-fra",
		dnf: "tesseract-langpack-fra",
		zypper: "tesseract-ocr-traineddata-fra",
		apk: "tesseract-ocr-data-fra",
		xbps: "tesseract-ocr-fra",
	},
	{
		pacman: "networkmanager-openvpn",
		apt: "network-manager-openvpn",
		dnf: "NetworkManager-openvpn",
		zypper: "NetworkManager-openvpn",
		apk: "networkmanager-openvpn",
		xbps: "NetworkManager-openvpn",
	},
];

/** Reads the generated table: one column per manager, one software per line. */
export function parseTable(content: string): MappingEntry[] {
	const [header = "", ...lines] = content.trimEnd().split("\n");
	const managers = header.split("\t") as PackageManager[];

	return lines.map((line) => {
		const names = line.split("\t");
		return Object.fromEntries(
			managers.flatMap((manager, column) =>
				names[column] ? [[manager, names[column]]] : [],
			),
		);
	});
}

/** Package names under each manager, see `bun run table`. */
export const MAPPING_TABLE = applyOverrides(parseTable(generated), OVERRIDES);
