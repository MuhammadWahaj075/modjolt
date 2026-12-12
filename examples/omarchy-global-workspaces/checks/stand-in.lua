-- A stand-in for Hyprland's Lua API (`hl`), so Omarchy's own Hyprland config can be loaded and its
-- workspace keys pressed without a compositor: no display, no GPU, no socket, nothing of the user's
-- session. It models only what workspace numbering needs: monitors, which workspace each shows,
-- which monitor is focused, workspaces and their windows, and the dispatchers that move them
-- (focus, workspace.move, workspace.change_id, window.move, monitor:set_workspace), with
-- Hyprland's rules for them (a workspace focused while it is shown on another monitor moves the
-- focus there; an empty workspace that is not shown goes away; a monitor that arrives gets the
-- lowest free workspace). Every other part of `hl` accepts any call and does nothing.
--
-- It runs the real config: $HOME/.config/hypr/hyprland.lua, which loads Omarchy from
-- $OMARCHY_PATH, as Hyprland itself would. Usage:
--   lua stand-in.lua <scenario>     scenarios: keys | binds
-- Prints one line per observation (`key from=<monitor> Super+N -> <id>@<monitor>`, `bind ...`).
-- MODJOLT_STAND_IN_STOCK=1 loads `hypr.global-workspaces` as an empty module (the stock bindings).

local scenario = arg[1] or "keys"

-- ---- a value that accepts anything -------------------------------------------------------------
local any
any = setmetatable({}, {
  __index = function() return any end,
  __call = function() return any end,
})

-- ---- the model -----------------------------------------------------------------------------------
local monitors = {}   -- ordered list of { id, name, description, x, active }
local focused = nil   -- monitor name
local workspaces = {} -- id -> { id, monitor }
local windows = {}    -- list of { address, workspace }
local handlers = {}   -- event -> list of fn
local binds = {}      -- keys -> { dispatcher, description }
local log = {}

local function mon(name)
  for _, m in ipairs(monitors) do if m.name == name then return m end end
end

local function windows_on(id)
  local n = 0
  for _, w in ipairs(windows) do if w.workspace == id then n = n + 1 end end
  return n
end

local function shown(id)
  for _, m in ipairs(monitors) do if m.active == id then return true end end
  return false
end

-- Hyprland removes a workspace that has no windows and is not shown
local function collect()
  for id in pairs(workspaces) do
    if windows_on(id) == 0 and not shown(id) then workspaces[id] = nil end
  end
end

local function lowest_free()
  local id = 1
  while workspaces[id] do id = id + 1 end
  return id
end

local function show_on(m, id)
  local ws = workspaces[id]
  if not ws then
    workspaces[id] = { id = id, monitor = m.name }
  elseif ws.monitor ~= m.name then
    local from = mon(ws.monitor)
    ws.monitor = m.name
    if from and from.active == id then
      -- the monitor it left shows another of its own, or a new one
      local other = nil
      for wid, w in pairs(workspaces) do if w.monitor == from.name and wid ~= id and (not other or wid < other) then other = wid end end
      from.active = other or lowest_free()
      if not workspaces[from.active] then workspaces[from.active] = { id = from.active, monitor = from.name } end
    end
  end
  m.active = id
end

-- objects handed to Omarchy's code, built fresh from the model each time
local ws_object, mon_object
function ws_object(id)
  local ws = workspaces[id]
  if not ws then return nil end
  return { id = id, name = tostring(id), special = false, windows = windows_on(id),
    monitor = mon(ws.monitor) and mon_object(mon(ws.monitor)) or nil }
end
function mon_object(m)
  local o = { id = m.id, name = m.name, description = m.description, focused = (m.name == focused), is_mirror = false,
    x = m.x, y = 0, width = 1920, height = 1080 }
  o.active_workspace = { id = m.active, name = tostring(m.active), special = false, windows = windows_on(m.active) }
  o.set_workspace = function(self, args)
    local id = tonumber(args and args.workspace)
    if id then show_on(m, id); collect() end
  end
  return o
end

local function apply(d)
  if type(d) == "function" then return d() end
  if type(d) ~= "table" or not d.kind then return end
  local a = d.args or {}
  local f = mon(focused)
  if d.kind == "focus" then
    if a.monitor then
      if mon(a.monitor) then focused = a.monitor end
    elseif a.workspace then
      local id = tonumber(a.workspace)
      if id then
        local ws = workspaces[id]
        if ws and ws.monitor ~= focused and mon(ws.monitor) and mon(ws.monitor).active == id then
          focused = ws.monitor -- shown elsewhere: the focus goes there
        elseif ws and ws.monitor ~= focused then
          focused = ws.monitor; show_on(mon(ws.monitor), id)
        else
          show_on(f, id)
        end
      end
    end
  elseif d.kind == "workspace.move" then
    local id = tonumber(a.workspace) or f.active
    local target = mon(a.monitor)
    if target and workspaces[id] then show_on(target, id) end
  elseif d.kind == "workspace.change_id" then
    local old, new = tonumber(a.workspace), tonumber(a.id)
    if old and new and workspaces[old] and not workspaces[new] then
      workspaces[new] = workspaces[old]; workspaces[new].id = new; workspaces[old] = nil
      for _, w in ipairs(windows) do if w.workspace == old then w.workspace = new end end
      for _, m in ipairs(monitors) do if m.active == old then m.active = new end end
    end
  elseif d.kind == "window.move" then
    local id = tonumber(a.workspace)
    local addr = a.window and a.window:match("^address:(.+)$")
    for _, w in ipairs(windows) do
      if id and w.address == addr then
        if not workspaces[id] then workspaces[id] = { id = id, monitor = focused } end
        w.workspace = id
        if a.follow ~= false then apply({ kind = "focus", args = { workspace = tostring(id) } }) end
      end
    end
  end
  collect()
end

-- ---- hl ----------------------------------------------------------------------------------------
-- hl.dsp.<a>.<b>(args) makes { kind = "a.b", args = args }
local function dispatcher(prefix)
  return setmetatable({}, {
    __index = function(_, k) return dispatcher(prefix and (prefix .. "." .. k) or k) end,
    __call = function(_, args) return { kind = prefix, args = args } end,
  })
end

hl = setmetatable({
  dsp = dispatcher(nil),
  dispatch = function(d) return apply(d) end,
  bind = function(keys, d, opts)
    binds[keys] = { d = d, description = opts and opts.description or "" }
  end,
  unbind = function(keys) binds[keys] = nil end,
  on = function(event, fn) handlers[event] = handlers[event] or {}; table.insert(handlers[event], fn) end,
  timer = function(fn) fn() end,
  get_config = function() return nil end,
  get_monitors = function() local l = {}; for _, m in ipairs(monitors) do l[#l + 1] = mon_object(m) end; return l end,
  get_monitor = function(which)
    if mon(which) then return mon_object(mon(which)) end
    local f = mon(focused)
    local best = nil
    for _, m in ipairs(monitors) do
      if (which == "r" and m.x > f.x) or (which == "l" and m.x < f.x) then
        if not best or math.abs(m.x - f.x) < math.abs(best.x - f.x) then best = m end
      end
    end
    return best and mon_object(best) or nil
  end,
  get_active_monitor = function() return mon(focused) and mon_object(mon(focused)) or nil end,
  get_workspaces = function() local l = {}; for id in pairs(workspaces) do l[#l + 1] = ws_object(id) end; table.sort(l, function(x, y) return x.id < y.id end); return l end,
  get_workspace = function(id) return ws_object(tonumber(id)) end,
  get_active_workspace = function() return ws_object(mon(focused).active) end,
  get_active_window = function()
    local f = mon(focused)
    for _, w in ipairs(windows) do if w.workspace == f.active then return { address = w.address, pid = 1 } end end
    return nil
  end,
  get_window = function(sel)
    local addr = type(sel) == "string" and sel:match("^address:(.+)$")
    for _, w in ipairs(windows) do if w.address == addr then return { address = w.address } end end
    return nil
  end,
  get_windows = function() return {} end,
  get_workspace_windows = function() return {} end,
  get_cursor_pos = function() return { x = 0, y = 0 } end,
}, { __index = function() return any end })

local function fire(event, ...)
  for _, fn in ipairs(handlers[event] or {}) do fn(...) end
end

local function plug(name, description, x)
  local m = { id = #monitors, name = name, description = description, x = x }
  monitors[#monitors + 1] = m
  m.active = lowest_free()
  workspaces[m.active] = { id = m.active, monitor = name }
  return m
end

local function unplug(name)
  local m = mon(name)
  for i, x in ipairs(monitors) do if x.name == name then table.remove(monitors, i) end end
  -- Hyprland moves its workspaces to the remaining monitor
  for _, ws in pairs(workspaces) do if ws.monitor == name then ws.monitor = monitors[1].name end end
  if focused == name then focused = monitors[1].name end
  collect()
  fire("monitor.removed", mon_object(m))
end

-- ---- load the config as Hyprland would ------------------------------------------------------------
if os.getenv("MODJOLT_STAND_IN_STOCK") == "1" then
  package.preload["hypr.global-workspaces"] = function() return {} end
end

local first = plug("Virtual-1", "Lab Virtual-1", 0)
focused = first.name
local home = os.getenv("HOME")
local ok, err = pcall(dofile, home .. "/.config/hypr/hyprland.lua")
if not ok then
  print("config error: " .. tostring(err))
  os.exit(3)
end
fire("hyprland.start")

local function press(keys)
  local b = binds[keys]
  if not b then print("missing bind: " .. keys); os.exit(4) end
  hl.dispatch(b.d)
end

local function where()
  local f = mon(focused)
  return f.active .. "@" .. f.name
end

if scenario == "binds" then
  local keys = {}
  for k in pairs(binds) do keys[#keys + 1] = k end
  table.sort(keys)
  for _, k in ipairs(keys) do print("bind " .. k .. " | " .. binds[k].description) end
  os.exit(0)
end

-- keys: a second monitor arrives; an app on workspace 1 of the first, one on Super+2 of the second;
-- then Super+1 and Super+2 from each monitor, a reload, and the second monitor unplugged and back.
local second = plug("PROBE-2", "Lab PROBE-2", 1920)
fire("monitor.added", mon_object(second))
local function key(n) return "SUPER + code:" .. tostring(n + 9) end
local function open(address)
  windows[#windows + 1] = { address = address, workspace = mon(focused).active }
end

hl.dispatch(hl.dsp.focus({ monitor = "Virtual-1" })); press(key(1)); open("A")
hl.dispatch(hl.dsp.focus({ monitor = "PROBE-2" })); press(key(2)); open("B")

for _, m in ipairs({ "Virtual-1", "PROBE-2" }) do
  for _, n in ipairs({ 1, 2, 3 }) do
    hl.dispatch(hl.dsp.focus({ monitor = m }))
    press(key(n))
    print("key from=" .. m .. " Super+" .. n .. " -> " .. where())
  end
end

-- Super+Shift+4 from the second monitor: the window goes to workspace 4
hl.dispatch(hl.dsp.focus({ monitor = "PROBE-2" })); press(key(2))
press("SUPER + SHIFT + " .. "code:" .. tostring(4 + 9))
print("move from=PROBE-2 Super+Shift+4 -> " .. where())

fire("config.reloaded")
print("after reload: " .. (function() local l = {}; for _, w in ipairs(windows) do l[#l + 1] = w.address .. "@" .. w.workspace end; return table.concat(l, " ") end)())

unplug("PROBE-2")
local back = plug("PROBE-2", "Lab PROBE-2", 1920)
fire("monitor.added", mon_object(back))
print("after replug: " .. (function() local l = {}; for _, w in ipairs(windows) do l[#l + 1] = w.address .. "@" .. w.workspace end; return table.concat(l, " ") end)())
