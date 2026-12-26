import { runListing, toLines } from "../../system/command";
import type { Manager } from "../managers";

export const pacman: Manager = {
	async installed(run) {
		return toLines(await runListing(run, ["pacman", "-Qeq"]));
	},
	async available(run) {
		return toLines(await runListing(run, ["pacman", "-Slq"]));
	},
	refresh: "pacman -Syu",
	install: ["pacman", "-S", "--needed", "--noconfirm"],
};
