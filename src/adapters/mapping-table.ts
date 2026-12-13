import type { MappingEntry } from "../domain/types";

/**
 * Package names of common command line tools under each package manager.
 * A missing manager means the name is not known: the tool is then reported as unmapped.
 * Names were checked in December 2026 against each distribution's package repository
 * (for Void, its package search index at xq-api.voidlinux.org).
 */
export const MAPPING_TABLE: MappingEntry[] = [
	{
		name: "ripgrep",
		packages: {
			pacman: "ripgrep",
			apt: "ripgrep",
			dnf: "ripgrep",
			zypper: "ripgrep",
			apk: "ripgrep",
			xbps: "ripgrep",
		},
	},
	{
		name: "fd",
		packages: {
			pacman: "fd",
			apt: "fd-find",
			dnf: "fd-find",
			zypper: "fd",
			apk: "fd",
			xbps: "fd",
		},
	},
	{
		name: "fzf",
		packages: {
			pacman: "fzf",
			apt: "fzf",
			dnf: "fzf",
			zypper: "fzf",
			apk: "fzf",
			xbps: "fzf",
		},
	},
	{
		name: "git",
		packages: {
			pacman: "git",
			apt: "git",
			dnf: "git",
			zypper: "git",
			apk: "git",
			xbps: "git",
		},
	},
	{
		name: "neovim",
		packages: {
			pacman: "neovim",
			apt: "neovim",
			dnf: "neovim",
			zypper: "neovim",
			apk: "neovim",
			xbps: "neovim",
		},
	},
	{
		name: "tmux",
		packages: {
			pacman: "tmux",
			apt: "tmux",
			dnf: "tmux",
			zypper: "tmux",
			apk: "tmux",
			xbps: "tmux",
		},
	},
	{
		name: "fish",
		packages: {
			pacman: "fish",
			apt: "fish",
			dnf: "fish",
			zypper: "fish",
			apk: "fish",
			xbps: "fish-shell",
		},
	},
	{
		name: "zsh",
		packages: {
			pacman: "zsh",
			apt: "zsh",
			dnf: "zsh",
			zypper: "zsh",
			apk: "zsh",
			xbps: "zsh",
		},
	},
	{
		name: "htop",
		packages: {
			pacman: "htop",
			apt: "htop",
			dnf: "htop",
			zypper: "htop",
			apk: "htop",
			xbps: "htop",
		},
	},
	{
		name: "btop",
		packages: {
			pacman: "btop",
			apt: "btop",
			dnf: "btop",
			zypper: "btop",
			apk: "btop",
			xbps: "btop",
		},
	},
	{
		name: "curl",
		packages: {
			pacman: "curl",
			apt: "curl",
			dnf: "curl",
			zypper: "curl",
			apk: "curl",
			xbps: "curl",
		},
	},
	{
		name: "wget",
		packages: {
			pacman: "wget",
			apt: "wget",
			dnf: "wget2-wget",
			zypper: "wget",
			apk: "wget",
			xbps: "wget",
		},
	},
	{
		name: "jq",
		packages: {
			pacman: "jq",
			apt: "jq",
			dnf: "jq",
			zypper: "jq",
			apk: "jq",
			xbps: "jq",
		},
	},
	{
		name: "bat",
		packages: {
			pacman: "bat",
			apt: "bat",
			dnf: "bat",
			zypper: "bat",
			apk: "bat",
			xbps: "bat",
		},
	},
	{
		name: "eza",
		packages: {
			pacman: "eza",
			apt: "eza",
			dnf: "eza",
			zypper: "eza",
			apk: "eza",
			xbps: "eza",
		},
	},
	{
		name: "docker",
		packages: {
			pacman: "docker",
			apt: "docker.io",
			zypper: "docker",
			apk: "docker",
			xbps: "docker",
		},
	},
	{
		name: "python3",
		packages: {
			pacman: "python",
			apt: "python3",
			dnf: "python3",
			apk: "python3",
			xbps: "python3",
		},
	},
	{
		name: "go",
		packages: {
			pacman: "go",
			apt: "golang-go",
			dnf: "golang",
			zypper: "go",
			apk: "go",
			xbps: "go",
		},
	},
	{
		name: "rust",
		packages: {
			pacman: "rust",
			apt: "rustc",
			dnf: "rust",
			zypper: "rust",
			apk: "rust",
			xbps: "rust",
		},
	},
	{
		name: "gcc",
		packages: {
			pacman: "gcc",
			apt: "gcc",
			dnf: "gcc",
			zypper: "gcc",
			apk: "gcc",
			xbps: "gcc",
		},
	},
	{
		name: "make",
		packages: {
			pacman: "make",
			apt: "make",
			dnf: "make",
			zypper: "make",
			apk: "make",
			xbps: "make",
		},
	},
	{
		name: "unzip",
		packages: {
			pacman: "unzip",
			apt: "unzip",
			dnf: "unzip",
			zypper: "unzip",
			apk: "unzip",
			xbps: "unzip",
		},
	},
	{
		name: "tree",
		packages: {
			pacman: "tree",
			apt: "tree",
			dnf: "tree",
			zypper: "tree",
			apk: "tree",
			xbps: "tree",
		},
	},
	{
		name: "stow",
		packages: {
			pacman: "stow",
			apt: "stow",
			dnf: "stow",
			zypper: "stow",
			apk: "stow",
			xbps: "stow",
		},
	},
	{
		name: "lazygit",
		packages: {
			pacman: "lazygit",
			apt: "lazygit",
			dnf: "lazygit",
			zypper: "lazygit",
			apk: "lazygit",
			xbps: "lazygit",
		},
	},
	{
		name: "zoxide",
		packages: {
			pacman: "zoxide",
			apt: "zoxide",
			dnf: "zoxide",
			zypper: "zoxide",
			apk: "zoxide",
			xbps: "zoxide",
		},
	},
	{
		name: "starship",
		packages: {
			pacman: "starship",
			apt: "starship",
			zypper: "starship",
			apk: "starship",
			xbps: "starship",
		},
	},
];
