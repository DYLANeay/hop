# Fixtures

Real output recorded on 13 December 2026 from read-only commands in Docker containers,
after installing a few packages (`curl`, `jq`, `tree`) to have more than the base system.

| Manager | Command                                          | Image                             |
| ------- | ------------------------------------------------ | --------------------------------- |
| pacman  | `pacman -Qeq`                                    | `archlinux:latest`                |
| apt     | `apt-mark showmanual`                            | `debian:stable`                   |
| dnf     | `dnf repoquery --userinstalled --qf "%{name}\n"` | `fedora:latest` (dnf5)            |
| zypper  | `zypper --no-refresh packages --userinstalled`   | `opensuse/tumbleweed:latest`      |
| apk     | `cat /etc/apk/world`                             | `alpine:latest`                   |
| xbps    | `xbps-query -m`                                  | `voidlinux/voidlinux-musl:latest` |

`os-release-*.txt` files are the `/etc/os-release` of the same images, plus `ubuntu:latest`.

The Void image on Docker Hub now points to a retired mirror, so nothing can be installed in it.
The container tests (`test/containers`) use the official `ghcr.io/void-linux/void-musl:latest` instead.
