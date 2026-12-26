# hop

[![ci](https://github.com/DYLANeay/hop/actions/workflows/ci.yml/badge.svg)](https://github.com/DYLANeay/hop/actions/workflows/ci.yml)

**Switch Linux distribution without losing your software.**

Every distribution names its packages its own way: `github-cli` on Arch is `gh` on Debian, `fd` is
`fd-find`, `imagemagick` is `ImageMagick` on Fedora. After a switch, you find them again one by one.

`hop` writes down what you installed on the old machine, translates it, and installs it on the new one.

```console
$ hop export > hop.json            # on the old machine, here Arch
$ hop install hop.json             # on the new one, here Ubuntu 24.04
From: Arch Linux (pacman)
To: Ubuntu 24.04.5 LTS (apt)
To install (8):
  fd -> fd-find
  firefox -> firefox
  git -> git
  github-cli -> gh
  imagemagick -> imagemagick
  neovim -> neovim
  ripgrep -> ripgrep
  tree -> tree
Already installed (0):
Not available here (1):
  starship
Unmapped (1):
  hyprland
System, not moved (2):
  base
  linux
Would run: apt-get install -y fd-find firefox git gh imagemagick neovim ripgrep tree
Run again with --yes to install.
```

Nothing is installed without `--yes`.

## State of the project

Moving **packages** and the **home folder** works, from any of these families to any other:

| Family                     | Manager  | Tested in CI on                     |
| -------------------------- | -------- | ----------------------------------- |
| Arch                       | `pacman` | Arch                                |
| Debian, Ubuntu             | `apt`    | Debian 13 and 12, Ubuntu latest and 24.04 |
| Fedora                     | `dnf`    | Fedora                              |
| openSUSE                   | `zypper` | Tumbleweed                          |
| Alpine                     | `apk`    | Alpine                              |
| Void                       | `xbps`   | Void (musl)                         |

`hop` is young and has been tried in containers, not on many real machines: read the plan before you
type `--yes`, and keep the old machine until the new one has everything.

## Install

Download the binary of the [latest release](https://github.com/DYLANeay/hop/releases/latest), check
it, and run it. Nothing else is needed.

```sh
url=https://github.com/DYLANeay/hop/releases/latest/download
curl -fLO "$url/hop-linux-x64.gz" -fLO "$url/SHA256SUMS"
grep " hop-linux-x64.gz$" SHA256SUMS | sha256sum -c
gunzip hop-linux-x64.gz && chmod +x hop-linux-x64 && mv hop-linux-x64 hop
./hop detect                       # the distribution, its manager, how many packages
```

On Alpine and Void (musl), take `hop-linux-x64-musl.gz` instead, and install `libstdc++` and `libgcc`.
Only x64 for now.

### From the source

You need [Bun](https://bun.sh); `hop` is developed with version 1.4.

```sh
git clone https://github.com/DYLANeay/hop.git
cd hop
bun install
bun src/main.ts map --to apt       # the packages of this machine, under another manager
bun run build                      # both binaries, in dist/
```

| Command                    | What it does                                           | Changes the system      |
| -------------------------- | ------------------------------------------------------ | ----------------------- |
| `hop detect`               | Shows the distribution and its package manager         | no                      |
| `hop map --to <manager>`   | Translates the packages of this machine                | no                      |
| `hop export`               | Prints the packages of this machine as JSON            | no                      |
| `hop plan <file>`          | Shows what an export or an archive becomes here        | no                      |
| `hop install <file>`       | Shows the plan and the command it would run            | no                      |
| `hop install <file> --yes` | Runs that command, with `sudo` if needed               | **yes**                 |
| `hop pack <archive>`       | Writes the export and the files of `~` to a `.tar.gz`  | writes the archive only |
| `hop pack --dry-run`       | Lists what `hop pack` would take from `~`              | no                      |
| `hop unpack <archive>`     | Puts the files back into `~`, keeping those that exist | writes into `~` only    |
| `hop --version`            | Shows the version of `hop`                             | no                      |

## How it works

```mermaid
flowchart TD
    A[Old machine] -->|hop export| B[hop.json]
    B --> C{For each package}
    C -->|kernel, drivers, bootloader| D[System, not moved]
    C -->|no known name| E[Unmapped]
    C -->|known name| F{Does this machine know it?}
    F -->|no| G[Not available here]
    F -->|yes| H[To install]
    H -->|hop install --yes| I[New machine]
```

**Only what you chose.** The export lists the packages you asked for, not their dependencies: the new
distribution has its own.

**The system stays.** Kernels, firmware, graphics drivers and bootloaders belong to a machine. They are
set apart and never installed.

**One unknown name does not break the rest.** Package managers refuse a whole command for a single
name they do not know, and names depend on the release. `hop` asks first, and sets the others apart.

**It works offline.** The translation table ships with `hop`: your list of packages is not sent anywhere.

**Your home folder too.** `hop pack hop.tar.gz` writes one archive that holds the export and the
configuration of `~`, without the caches the programs rebuild. `Documents` and the other visible
folders come with `--documents`, the SSH and GPG private keys with `--secrets`, and
`--exclude ~/.big-app` leaves out a file or a folder (it can be repeated). `--dry-run` lists what
would go in, biggest first. Only you can read the archive (mode `0600`), and `hop` never overwrites
one. It needs `tar` and `gzip`, which every distribution installs; a name that `tar` cannot take, with
a newline or a backslash, is left out and listed.

On the new machine, `hop install hop.tar.gz` reads the export inside the archive, and
`hop unpack hop.tar.gz` puts the files back into `~` with their permissions. A file that is already
there is kept and listed, unless `--overwrite`. `hop` reads the archive itself and checks all of it
before it writes anything: an absolute path, a `..`, or a file inside a link of the archive is refused.
A folder that is already a link on the new machine, like `~/.config/nvim` kept in a dotfiles
repository, is followed: its files go where it points. A file is never written through a link.

**Encrypted, with a passphrase.** `hop pack hop.tar.gz.age --encrypt` encrypts the archive with
[age](https://age-encryption.org) as it is written: the archive in clear never touches the disk.
`hop unpack`, `plan` and `install` open it the same way, and so does `age -d`; an archive encrypted by
`age -p` opens with `hop` too. `hop` asks for the passphrase on the terminal, or takes it from
`HOP_PASSPHRASE` in a script, which is less safe: other programs of the same user can read it.
A wrong passphrase, or a changed or truncated archive, writes nothing. Take `--encrypt` with
`--secrets`, or whenever the archive leaves your hands: `~/.config` holds tokens too.

### Where the names come from

The table knows more than 28 000 pieces of software. `bun run table` writes it: it asks the
repositories of the six managers for the name, the official site and the commands of every package,
then links two packages when they have

1. the same name, and the same site or a command in common, or
2. another name, but the same commands and the same site: `networkmanager` and `network-manager`, or
3. a doubtful match that another distribution confirms.

A link must work both ways. Without proof, nothing is written: a missing package is visible in the
plan, a wrong one would install silently. `bitwarden-cli` and `bundlewrap` both provide a command
called `bw`, and are not linked. About a hundred corrections are written by hand, in
[`src/data`](src/data): a name the rules miss, or a wrong one taken away. Void ships `btest` inside
`zeek`, so `zeek` must not become `btest` on Debian.

Repositories change: every month, a workflow writes the table again and opens a pull request that
lists the names that disappear.

## Under the hood

TypeScript on Bun, with one runtime dependency, [`age-encryption`](https://github.com/FiloSottile/typage)
by the author of age. Ports and adapters: the rules are pure functions, and
only the adapters know that `apt` exists.

```mermaid
flowchart LR
    main[main.ts] --> adapters
    main --> application
    adapters[adapters<br/>CLI, one file per manager] --> ports[ports<br/>interfaces]
    application[application<br/>one use case per command] --> ports
    application --> domain[domain<br/>pure rules]
    ports --> domain
```

More diagrams in [`docs/architecture/architecture.drawio`](docs/architecture/architecture.drawio):
every class with its signature, the layers, and what `hop detect` calls. A test fails when a file or
an export of the code is missing from them. Inside each layer, the files are grouped by subject:
`packages/`, `home/`, `system/`, and `cli/` for the adapters.

```sh
bun test                           # rules, adapters on recorded output, the CLI with stub commands
bun run test:containers            # the real thing: needs Docker
```

The container tests run the compiled binary in each distribution of the table above: export on one,
install on another, then check that the program runs. CI does it for every pull request.

## What comes next

- [x] Files, configuration and SSH keys ([#51](https://github.com/DYLANeay/hop/issues/51)): `hop pack`, `hop unpack` and `--exclude`
- [x] An encrypted archive ([#62](https://github.com/DYLANeay/hop/issues/62)): `hop pack --encrypt`, in the age format
- [ ] Applications that are in no repository, like Discord or Obsidian, through Flathub
- [ ] Software installed from a downloaded binary, outside any package manager
- [ ] arm64 binaries, once the CI can test them

## License

Copyright (C) 2026 DYLANeay

`hop` is free software under the [GNU General Public License](LICENSE), version 3 or later. You can use,
change and share it. If you distribute it, changed or not, keep this copyright, say what you changed,
and share the source under the same license. It comes without any warranty.
