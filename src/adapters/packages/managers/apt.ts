import { runListing, toLines } from "../../system/command";
import type { Manager } from "../managers";

export const apt: Manager = {
	async installed(run) {
		return toLines(await runListing(run, ["apt-mark", "showmanual"]));
	},
	async available(run, names) {
		// Prints `name | version | repository`, and nothing for an unknown name.
		const stdout = await runListing(run, ["apt-cache", "madison", ...names]);
		return toLines(stdout).map((line) => line.split("|", 1)[0]?.trim() ?? "");
	},
	refresh: "apt-get update",
	install: ["apt-get", "install", "-y"],
};
