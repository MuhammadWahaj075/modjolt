# Guard: every key binding and its description are exactly Omarchy's (the mod only changes what the
# workspace keys do, never which keys exist or what the keybindings menu calls them).
. "$MODJOLT_CHECKS/lib.sh"
mine=$(stand_in binds)
stock=$(stand_in binds MODJOLT_STAND_IN_STOCK=1)
n=$(echo "$mine" | grep -c '^bind ')
[ "$n" -gt 50 ] || { echo "FAIL: only $n bindings loaded"; exit 1; }
[ "$(echo "$mine" | grep -c 'code:1[0-9] |')" -ge 30 ] || { echo "FAIL: the 30 workspace keys are not all bound"; exit 1; }
echo "$stock" >"$T/stock"; echo "$mine" >"$T/mine"
if ! cmp -s "$T/stock" "$T/mine"; then echo "FAIL: bindings differ from Omarchy's:"; diff "$T/stock" "$T/mine" | head -40; exit 1; fi
echo "$n bindings, identical keys and descriptions"
