# Fixtures

Real output recorded on 13 December 2026 from read-only commands in Docker containers,
after installing a few packages (`curl`, `jq`, `tree`) to have more than the base system.
`zypper.txt` was recorded again on 18 December 2026, with the command that hop runs.

| Manager | Command                                                  | Image                             |
| ------- | -------------------------------------------------------- | --------------------------------- |
| pacman  | `pacman -Qeq`                                            | `archlinux:latest`                |
| apt     | `apt-mark showmanual`                                    | `debian:stable`                   |
| dnf     | `dnf repoquery --userinstalled --qf "%{name}\n"`         | `fedora:latest` (dnf5)            |
| zypper  | `zypper --disable-repositories packages --userinstalled` | `opensuse/tumbleweed:latest`      |
| apk     | `cat /etc/apk/world`                                     | `alpine:latest`                   |
| xbps    | `xbps-query -m`                                          | `voidlinux/voidlinux-musl:latest` |

`available-*.txt` files are the answers of the same images, recorded on 16 December 2026, about the
names `bash hop-made-up jq tree`. Void is recorded from `ghcr.io/void-linux/void-musl:latest`. pacman
and xbps list every package: only a few lines of their output are kept.

| Manager | Command                                                                |
| ------- | ---------------------------------------------------------------------- |
| pacman  | `pacman -Slq`                                                          |
| apt     | `apt-cache madison bash hop-made-up jq tree`                           |
| dnf     | `dnf repoquery --qf "%{name}\n" bash hop-made-up jq tree`              |
| zypper  | `zypper -n search --match-exact -t package bash hop-made-up jq tree`   |
| apk     | `apk search --quiet --exact bash hop-made-up jq tree`                  |
| xbps    | `xbps-query -Rs ""`                                                    |

`os-release-*.txt` files are the `/etc/os-release` of the same images, plus `ubuntu:latest`.

The Void image on Docker Hub now points to a retired mirror, so nothing can be installed in it.
The container tests (`test/containers`) use the official `ghcr.io/void-linux/void-musl:latest` instead.

`pack-alpine.tar.gz` was written on 26 December 2026 by `hop pack` in `alpine:latest`, so by BusyBox
`tar`, from a home made for it: `.bashrc`, `.profile` as a link to it, `.config/fish` with an
executable script, `.config/été/notes.txt`, and `.ssh` (mode 0700) with `config` (mode 0600) and
`id_ed25519.pub`.

`pack-alpine.tar.gz.age` is that archive encrypted on the same day by `age -p` (age 1.4.0, in
`alpine:latest`), with the passphrase `hop-test-passphrase`. `pack-alpine-key.tar.gz.age` is the same
archive encrypted by `age -r` for a key made by `age-keygen`, which was not kept.
