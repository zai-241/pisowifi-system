#!/bin/sh
# Run this once on the OpenWrt router (22.03 or newer), from the folder with pisowifi.nft:
#   sh setup.sh http://192.168.1.10:4000 [AA:BB:CC:DD:EE:FF ...]
# First the server's address, then any devices that should always be online for free.
set -e

URL="$1"
LAN="${LAN:-br-lan}"
case "$URL" in
	http://*[\"\'\<\>\ ]* | "") echo "Usage: sh setup.sh http://SERVER-IP:4000 [free device addresses]"; exit 1 ;;
	http://*) shift ;;
	*) echo "The server address must start with http://"; exit 1 ;;
esac

sed "s/@LAN@/$LAN/g" pisowifi.nft > /etc/pisowifi.nft
for mac in "$@"; do
	echo "add element inet pisowifi free { $mac }" >> /etc/pisowifi.nft
done
nft -c -f /etc/pisowifi.nft

# Load the rules now and at every start
cat > /etc/init.d/pisowifi <<'EOF'
#!/bin/sh /etc/rc.common
START=99
start() { nft -f /etc/pisowifi.nft; }
stop() { nft delete table inet pisowifi; }
EOF
chmod +x /etc/init.d/pisowifi
/etc/init.d/pisowifi enable
/etc/init.d/pisowifi start

# A tiny page on the router that sends unpaid phones to the customer page
mkdir -p /www-pisowifi
echo "<!doctype html><meta http-equiv=\"refresh\" content=\"0;url=$URL\"><a href=\"$URL\">Open Piso WiFi</a>" > /www-pisowifi/index.html
uci set uhttpd.pisowifi=uhttpd
uci -q delete uhttpd.pisowifi.listen_http || true
uci add_list uhttpd.pisowifi.listen_http='0.0.0.0:8088'
uci set uhttpd.pisowifi.home='/www-pisowifi'
uci set uhttpd.pisowifi.error_page='/index.html'
# Fast-path forwarding would skip the time and speed rules
uci -q set firewall.@defaults[0].flow_offloading='0' || true
uci commit
/etc/init.d/uhttpd restart
/etc/init.d/firewall restart

echo "Done. Unpaid devices on $LAN now see $URL"
