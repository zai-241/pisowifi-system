#!/bin/bash
# Checks the real router rules with three pretend computers on Linux: a customer, the router and the internet.
# Needs root, nftables and Node. The server's own code writes the rules, like it does for real.
set -euo pipefail
cd "$(dirname "$0")"
clean() { ip netns del customer 2>/dev/null || true; ip netns del router 2>/dev/null || true; ip netns del internet 2>/dev/null || true; }
trap clean EXIT; clean
for n in customer router internet; do ip netns add $n; ip -n $n link set lo up; done
MAC=aa:bb:cc:dd:ee:0a
ip link add phone netns customer type veth peer name br-lan netns router
ip link add wan netns router type veth peer name net netns internet
ip -n customer link set phone address $MAC
ip -n customer addr add 10.0.0.2/24 dev phone; ip -n router addr add 10.0.0.1/24 dev br-lan
ip -n router addr add 10.9.0.1/24 dev wan;     ip -n internet addr add 10.9.0.2/24 dev net
for i in "customer phone" "router br-lan" "router wan" "internet net"; do ip -n ${i% *} link set ${i#* } up; done
ip -n customer route add default via 10.0.0.1; ip -n internet route add default via 10.9.0.1
ip netns exec router sysctl -qw net.ipv4.ip_forward=1

sed 's/@LAN@/br-lan/g' pisowifi.nft | ip netns exec router nft -f -
rules() { node -e 'const {buildRules} = require("../backend/router"); process.stdout.write(buildRules(JSON.parse(process.argv[1]), {downKbps: 1600, upKbps: 1600}, "br-lan"))' "$1" | ip netns exec router nft -f -; }
online() { ip netns exec customer ping -c1 -W1 10.9.0.2 >/dev/null; }
yes() { if online; then echo "ok   $1"; else echo "FAIL $1"; exit 1; fi; }
no() { if online; then echo "FAIL $1"; exit 1; else echo "ok   $1"; fi; }

no "an unpaid phone is blocked"
mkdir -p /tmp/welcome && echo "customer page" > /tmp/welcome/index.html
ip netns exec router python3 -m http.server 8088 -d /tmp/welcome >/dev/null 2>&1 & WELCOME=$!
sleep 1
ip netns exec customer curl -s -m 3 http://10.9.0.2/ | grep -q "customer page" && echo "ok   an unpaid phone sees the customer page"
rules "[{\"mac\":\"$MAC\",\"seconds\":60}]"; yes "a paying phone gets through"
rules "[{\"mac\":\"$MAC\",\"seconds\":60}]"; yes "sending the same state again changes nothing"

head -c 1000000 /dev/zero > /tmp/welcome/file
ip netns exec internet python3 -m http.server 80 -d /tmp/welcome >/dev/null 2>&1 & NET=$!
sleep 1
SECONDS=0; ip netns exec customer curl -s -m 60 -o /dev/null http://10.9.0.2/file; echo "     1 MB took ${SECONDS}s at 200 KB/s"
[ $SECONDS -ge 3 ] && echo "ok   the speed limit works" || { echo "FAIL the speed limit works"; exit 1; }

rules "[]"; no "a paused phone is blocked again"
rules "[{\"mac\":\"$MAC\",\"seconds\":3}]"; yes "a phone with 3 seconds left gets through"
sleep 5; no "the router ends the time by itself"
ip netns exec router nft add element inet pisowifi free "{ $MAC }"; yes "a free device never pays"
kill $WELCOME $NET
echo "All checks passed"
