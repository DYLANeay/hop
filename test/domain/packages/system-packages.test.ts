import { describe, expect, test } from "bun:test";
import { isSystemPackage } from "../../../src/domain/packages/system-packages";

/** Real names from the repositories of each manager. */
const SYSTEM = {
	pacman:
		"base linux linux-lts-headers linux-zen linux-firmware intel-ucode nvidia-open-dkms vulkan-intel libva-nvidia-driver limine grub mkinitcpio sof-firmware xf86-video-amdgpu",
	apt: "linux-image-amd64 linux-headers-amd64 intel-microcode firmware-linux-free grub-efi-amd64 shim-signed initramfs-tools mesa-vulkan-drivers intel-media-va-driver base-files",
	dnf: "kernel-core kernel-modules-extra microcode_ctl amd-ucode-firmware grub2-efi-x64 shim-x64 dracut-network fedora-release-container",
	zypper:
		"kernel-default kernel-firmware-intel ucode-amd grub2-x86_64-efi systemd-boot patterns-base-base",
	apk: "alpine-base linux-lts linux-virt linux-stable linux-firmware-amd mkinitfs mesa-vulkan-ati",
	xbps: "base-system linux6.12 linux6.12-headers linux-mainline mesa-vulkan-radeon systemd-boot-efistub",
};

/** Real names close to the ones above, of software people do want to move. */
const NOT_SYSTEM =
	"linux-wifi-hotspot linux-tools linuxconsoletools kernelshark kernel-hardening-checker grub-customizer grub-btrfs gnome-firmware gnome-keyring qemu-system-x86-firmware virt-firmware nvidia-settings nvidia-container-toolkit vulkan-tools geckodriver base-devel base64 lsb-release jq docker";

describe("isSystemPackage", () => {
	for (const [manager, names] of Object.entries(SYSTEM)) {
		test(`knows the system packages of ${manager}`, () => {
			expect(names.split(" ").filter((name) => !isSystemPackage(name))).toEqual(
				[],
			);
		});
	}

	test("lets tools with close names move", () => {
		expect(NOT_SYSTEM.split(" ").filter(isSystemPackage)).toEqual([]);
	});
});
