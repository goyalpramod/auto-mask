--[[
  AutoMask - DaVinci Resolve Integration Script
  
  Place this file in:
    macOS: ~/Library/Application Support/Blackmagic Design/DaVinci Resolve/Fusion/Scripts/Utility/
  
  Access via: Workspace > Scripts > AutoMask
  
  Requires the Auto-Mask Python backend running on port 42069.
]]

local BACKEND_URL = "http://127.0.0.1:42069/api"

------------------------------------------------------------------------
-- HTTP helper using curl (available on macOS)
------------------------------------------------------------------------

local function http_get(path)
    local cmd = string.format('curl -s "%s%s"', BACKEND_URL, path)
    local handle = io.popen(cmd)
    local result = handle:read("*a")
    handle:close()
    return result
end

local function http_post(path, json_body)
    local cmd = string.format(
        'curl -s -X POST -H "Content-Type: application/json" -d \'%s\' "%s%s"',
        json_body, BACKEND_URL, path
    )
    local handle = io.popen(cmd)
    local result = handle:read("*a")
    handle:close()
    return result
end

------------------------------------------------------------------------
-- Simple JSON value extraction (avoids dependency on external libs)
------------------------------------------------------------------------

local function json_value(json_str, key)
    local pattern = '"' .. key .. '"%s*:%s*"?([^",}]+)"?'
    return json_str:match(pattern)
end

------------------------------------------------------------------------
-- Resolve API helpers
------------------------------------------------------------------------

local function get_resolve()
    local resolve = app:GetResolve() or Resolve()
    if not resolve then
        error("Could not connect to DaVinci Resolve")
    end
    return resolve
end

local function get_current_timeline(resolve)
    local pm = resolve:GetProjectManager()
    local project = pm:GetCurrentProject()
    if not project then
        error("No project open")
    end
    local timeline = project:GetCurrentTimeline()
    if not timeline then
        error("No timeline open")
    end
    return project, timeline
end

local function get_selected_clip_path(timeline)
    local items = timeline:GetCurrentVideoItem()
    if items then
        local mp_item = items:GetMediaPoolItem()
        if mp_item then
            local props = mp_item:GetClipProperty()
            if props and props["File Path"] then
                return props["File Path"]
            end
        end
    end
    return nil
end

------------------------------------------------------------------------
-- Export current timeline as video for processing
------------------------------------------------------------------------

local function render_timeline_clip(resolve, project, timeline)
    project:SetCurrentRenderFormatAndCodec("mp4", "H264")
    
    local tmp_dir = os.getenv("TMPDIR") or "/tmp"
    local out_path = tmp_dir .. "automask_resolve_export.mp4"
    
    local render_settings = {
        TargetDir = tmp_dir,
        CustomName = "automask_resolve_export",
        UniqueFilenameStyle = 0,
    }
    project:SetRenderSettings(render_settings)
    project:AddRenderJob()
    project:StartRendering()
    
    while project:IsRenderingInProgress() do
        os.execute("sleep 1")
    end
    
    return out_path
end

------------------------------------------------------------------------
-- Import mask sequence into Media Pool
------------------------------------------------------------------------

local function import_masks(resolve, project, mask_dir)
    local mp = project:GetMediaPool()
    local root = mp:GetRootFolder()
    
    local mask_folder = nil
    local sub_folders = root:GetSubFolderList()
    for _, folder in ipairs(sub_folders) do
        if folder:GetName() == "AutoMask Outputs" then
            mask_folder = folder
            break
        end
    end
    
    if not mask_folder then
        mask_folder = mp:AddSubFolder(root, "AutoMask Outputs")
    end
    
    mp:SetCurrentFolder(mask_folder)
    
    local handle = io.popen('ls "' .. mask_dir .. '"/*.png 2>/dev/null')
    local files = {}
    for line in handle:lines() do
        table.insert(files, line)
    end
    handle:close()
    
    if #files > 0 then
        mp:ImportMedia(files)
        return true
    end
    return false
end

------------------------------------------------------------------------
-- Main UI
------------------------------------------------------------------------

local function main()
    local resolve = get_resolve()
    local ui = fusion:GetUI() or fu:GetUI()
    local disp = bmd.UIDispatcher(ui)
    
    local win = disp:AddWindow({
        ID = "AutoMaskWin",
        WindowTitle = "Auto-Mask",
        Geometry = { 100, 100, 420, 340 },
        ui:VGroup {
            ID = "root",
            ui:Label {
                ID = "title",
                Text = "Auto-Mask for DaVinci Resolve",
                Alignment = { AlignHCenter = true },
                StyleSheet = "font-size: 16px; font-weight: bold; padding: 8px;",
            },
            ui:HGroup {
                ui:Label { Text = "Backend Status:", MinimumSize = { 120, 0 } },
                ui:Label { ID = "statusLabel", Text = "Checking..." },
            },
            ui:VGap(8),
            ui:HGroup {
                ui:Label { Text = "Video Source:" },
                ui:ComboBox {
                    ID = "sourceCombo",
                    Items = { "Current Timeline", "Selected Clip" },
                },
            },
            ui:HGroup {
                ui:Label { Text = "Model Size:" },
                ui:ComboBox {
                    ID = "modelCombo",
                    Items = { "tiny", "small", "base_plus", "large" },
                    CurrentIndex = 1,
                },
            },
            ui:HGroup {
                ui:Label { Text = "Export Dir:" },
                ui:LineEdit {
                    ID = "exportDir",
                    Text = os.getenv("HOME") .. "/Desktop/automask_output",
                    PlaceholderText = "Path to save mask PNGs",
                },
                ui:Button { ID = "browseBtn", Text = "..." },
            },
            ui:VGap(8),
            ui:HGroup {
                ui:Button {
                    ID = "sendBtn",
                    Text = "Send to Auto-Mask App",
                    MinimumSize = { 0, 36 },
                },
                ui:Button {
                    ID = "importBtn",
                    Text = "Import Masks",
                    MinimumSize = { 0, 36 },
                },
            },
            ui:Label {
                ID = "msgLabel",
                Text = "",
                StyleSheet = "color: #aaa; padding: 4px;",
            },
        },
    })
    
    -- Check backend status
    local function check_status()
        local ok, result = pcall(http_get, "/status")
        if ok and result and result:find('"ok"') then
            local device = json_value(result, "device") or "unknown"
            local model = json_value(result, "model_size") or "unknown"
            win:Find("statusLabel").Text = "Connected (" .. device .. ", " .. model .. ")"
        else
            win:Find("statusLabel").Text = "Not running - start the Auto-Mask app first"
        end
    end
    
    check_status()
    
    -- Browse button
    function win.On.browseBtn.Clicked(ev)
        local dir = fusion:RequestDir()
        if dir then
            win:Find("exportDir").Text = dir
        end
    end
    
    -- Send to Auto-Mask
    function win.On.sendBtn.Clicked(ev)
        local msg = win:Find("msgLabel")
        msg.Text = "Processing..."
        
        local project, timeline = get_current_timeline(resolve)
        local source = win:Find("sourceCombo").CurrentText
        local video_path = nil
        
        if source == "Selected Clip" then
            video_path = get_selected_clip_path(timeline)
            if not video_path then
                msg.Text = "Error: No clip selected or clip has no file path"
                return
            end
        else
            msg.Text = "Rendering timeline..."
            local ok, path = pcall(render_timeline_clip, resolve, project, timeline)
            if ok then
                video_path = path
            else
                msg.Text = "Error rendering timeline: " .. tostring(path)
                return
            end
        end
        
        local model = win:Find("modelCombo").CurrentText
        local json = string.format(
            '{"video_path": "%s", "model_size": "%s"}',
            video_path:gsub('"', '\\"'),
            model
        )
        
        msg.Text = "Loading video in Auto-Mask..."
        local result = http_post("/load-video", json)
        
        if result and result:find('"frame_count"') then
            local frames = json_value(result, "frame_count") or "?"
            msg.Text = "Video loaded (" .. frames .. " frames). Open Auto-Mask app to add prompts and segment."
        else
            msg.Text = "Error loading video. Check Auto-Mask backend logs."
        end
    end
    
    -- Import masks
    function win.On.importBtn.Clicked(ev)
        local msg = win:Find("msgLabel")
        local export_dir = win:Find("exportDir").Text
        
        if export_dir == "" then
            msg.Text = "Please specify an export directory"
            return
        end
        
        local project, _ = get_current_timeline(resolve)
        local ok = import_masks(resolve, project, export_dir)
        if ok then
            msg.Text = "Masks imported into Media Pool > AutoMask Outputs"
        else
            msg.Text = "No mask PNGs found in: " .. export_dir
        end
    end
    
    function win.On.AutoMaskWin.Close(ev)
        disp:ExitLoop()
    end
    
    win:Show()
    disp:RunLoop()
    win:Hide()
end

main()
