/**
 * Packages that belong to a machine or its distribution, not to the person moving.
 * Precise on purpose: tools with close names, like `linux-wifi-hotspot`, must still move.
 */
const SYSTEM_PACKAGES: readonly RegExp[] = [
	// Kernels
	/^linux[\d.]*(-(lts|zen|hardened|rt|rt-lts|mainline|stable|virt|generic)[\d.]*)?(-headers|-dev)?$/,
	/^linux-(image|headers|modules)-/,
	/^kernel(-(core|modules|devel|headers|default|longterm|vanilla|kvmsmall|debug|rt|uki)(-.+)?)?$/,
	// Firmware and processor microcode
	/^(linux|kernel)-firmware(-.+)?$/,
	/^firmware-/,
	/^(?!gnome-|python|qemu-|virt-).+-firmware$/,
	/^(intel|amd)-ucode$/,
	/^ucode-(intel|amd)$/,
	/^(intel|amd64)-microcode$/,
	/^microcode_ctl$/,
	// Graphics drivers
	/^nvidia(-(open|dkms|lts|utils|driver|kernel|vaapi|\d+)(-.+)?)?$/,
	/^(akmod|kmod|xorg-x11-drv|opencl)-nvidia/,
	/^(xf86-video|xserver-xorg-video)-/,
	/^(mesa-)?vulkan-(drivers|intel|radeon|ati|nouveau)$/,
	/^(libva-)?(intel|nvidia|vdpau)(-media)?(-va)?-driver$/,
	// Bootloaders
	/^grub2?(-(bios|common|efi|pc|tools|i386|x86_64)(-.+)?)?$/,
	/^(limine|shim|systemd-boot)(-.+)?$/,
	/^(refind|lilo|syslinux|gummiboot)$/,
	// Initial ramdisk
	/^(mkinitcpio|mkinitfs|dracut|booster|initramfs-tools)(-.+)?$/,
	// Base of the distribution
	/^base(-(files|passwd|system|minimal|voidstrap|container|container-full))?$/,
	/^alpine-(base|baselayout|baselayout-data|release)$/,
	/^ubuntu-(minimal|standard)$/,
	/^patterns-base-/,
	/^(fedora|centos|almalinux|rocky|openSUSE)-release(-.+)?$/,
	/^filesystem$/,
];

/** Tells whether a package must be left to the new distribution, which has its own. */
export function isSystemPackage(name: string): boolean {
	return SYSTEM_PACKAGES.some((pattern) => pattern.test(name));
}
