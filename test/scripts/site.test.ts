import { describe, expect, test } from "bun:test";
import { siteKey } from "../../scripts/mapping-table/site";

describe("siteKey", () => {
	test("is the same for the variants of one address", () => {
		for (const url of [
			"https://github.com/sharkdp/fd",
			"http://www.github.com/sharkdp/fd/",
			"https://github.com/Sharkdp/fd.git",
			"https://github.com/sharkdp/fd/releases",
			"https://sharkdp.github.io/fd/",
		]) {
			expect(siteKey(url)).toBe("github.com/sharkdp/fd");
		}
	});

	test("ignores the page on the host of a single project", () => {
		expect(siteKey("https://www.zsh.org/")).toBe("zsh.org");
		expect(siteKey("http://zsh.org/docs/intro")).toBe("zsh.org");
	});

	test("tells the projects of a shared host apart", () => {
		expect(siteKey("https://www.gnu.org/software/wget/")).toBe("gnu.org/wget");
		expect(siteKey("https://www.gnu.org/software/tar/")).toBe("gnu.org/tar");
	});

	test("gives nothing for a shared host without a project, or no address", () => {
		expect(siteKey("https://www.gnu.org/")).toBeUndefined();
		expect(siteKey("-")).toBeUndefined();
	});
});
