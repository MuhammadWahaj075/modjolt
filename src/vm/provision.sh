#!/bin/sh
# ModJolt VM base: runs once, as root, in the base instance (modjolt vm setup). Packages from Debian (signed by apt),
# Node.js from nodejs.org checked against a pinned SHA-256, ModJolt from the Mac's own installed copy (/tmp/mjvm).
# Accounts: mj runs ModJolt and everything of the mod (no sudo); mjrun is the only writer of the report folder.
set -eu
export DEBIAN_FRONTEND=noninteractive
apt-get update -q
apt-get install -y -q --no-install-recommends bubblewrap git ca-certificates xz-utils curl chromium nftables procps build-essential python3
NODE=node-v22.22.1-linux-arm64
curl -fsSL --proto =https -o /tmp/mjvm/$NODE.tar.xz https://nodejs.org/dist/v22.22.1/$NODE.tar.xz
echo "0f3550d58d45e5d3cf7103d9e3f69937f09fe82fb5dd474c66a5d816fa58c9ee  /tmp/mjvm/$NODE.tar.xz" | sha256sum -c -
rm -rf /opt/node && mkdir -p /opt/node && tar -xJf /tmp/mjvm/$NODE.tar.xz -C /opt/node --strip-components=1
for b in node npm npx corepack; do ln -sf /opt/node/bin/$b /usr/local/bin/$b; done
id mj >/dev/null 2>&1 || useradd -m -s /bin/bash mj
id mjrun >/dev/null 2>&1 || useradd -r -s /usr/sbin/nologin mjrun
install -d -o root -g root -m 0755 /var/lib/mj-run
install -d -o mjrun -g mjrun -m 0755 /var/lib/mj-run/out
rm -rf /opt/modjolt && mkdir -p /opt/modjolt && tar -xzf /tmp/mjvm/modjolt.tgz -C /opt/modjolt
chown -R root:root /opt/modjolt && chmod -R a+rX,go-w /opt/modjolt
install -m 0644 /tmp/mjvm/egress.nft /etc/nftables.conf
systemctl enable nftables
nft -f /etc/nftables.conf
apt-get clean
rm -rf /tmp/mjvm
