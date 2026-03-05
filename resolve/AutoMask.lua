--[[
  AutoMask – DaVinci Resolve Integration (Server Mode)

  This script runs as an HTTP server inside Resolve's embedded LuaJIT.
  The Auto-Mask Tauri app sends JSON-RPC requests to control Resolve:
    - query timeline/clips
    - render clips for processing
    - import mask sequences back

  Port: 56070  (Tauri app talks to this; Python backend stays on 42069)

  Install:
    macOS:  ~/Library/Application Support/Blackmagic Design/DaVinci Resolve/Fusion/Scripts/Utility/
    Copy resolve/modules/ alongside this script (or use install.sh).

  Access via:  Workspace > Scripts > AutoMask
]]

---@diagnostic disable: undefined-global
local ffi = ffi
local resolve = Resolve()

local PORT = 56070

local socket = nil
local json = nil

local projectManager = resolve:GetProjectManager()

------------------------------------------------------------------------
-- OS detection & module paths
------------------------------------------------------------------------

local os_name = ffi.os
print("[AutoMask] OS: " .. os_name)

if os_name ~= "Windows" then
    ffi.cdef[[
        int system(const char *command);
        struct timespec { long tv_sec; long tv_nsec; };
        int nanosleep(const struct timespec *req, struct timespec *rem);
    ]]
end

local function sleep(n)
    if ffi.os == "Windows" then
        ffi.C.Sleep(n * 1000)
    else
        local ts = ffi.new("struct timespec")
        ts.tv_sec = math.floor(n)
        ts.tv_nsec = (n - math.floor(n)) * 1e9
        ffi.C.nanosleep(ts, nil)
    end
end

local function join_path(dir, filename)
    local sep = package.config:sub(1, 1)
    if dir:sub(-1) == sep then
        return dir .. filename
    end
    return dir .. sep .. filename
end

------------------------------------------------------------------------
-- Resolve helpers
------------------------------------------------------------------------

local function get_project()
    return projectManager:GetCurrentProject()
end

local function get_timeline()
    local project = get_project()
    if not project then return nil, "No project open" end
    local timeline = project:GetCurrentTimeline()
    if not timeline then return nil, "No timeline open" end
    return timeline
end

------------------------------------------------------------------------
-- RPC: Ping
------------------------------------------------------------------------

local function handle_ping()
    return { message = "pong" }
end

------------------------------------------------------------------------
-- RPC: GetTimelineInfo
------------------------------------------------------------------------

local function handle_get_timeline_info()
    local project = get_project()
    if not project then
        return { error = true, message = "No project open" }
    end

    local timeline = project:GetCurrentTimeline()
    if not timeline then
        return { name = "No timeline", videoTracks = {}, audioTracks = {} }
    end

    local videoTracks = {}
    local videoTrackCount = timeline:GetTrackCount("video")
    for i = 1, videoTrackCount do
        table.insert(videoTracks, {
            index = i,
            name = timeline:GetTrackName("video", i),
        })
    end

    local audioTracks = {}
    local audioTrackCount = timeline:GetTrackCount("audio")
    for i = 1, audioTrackCount do
        table.insert(audioTracks, {
            index = i,
            name = timeline:GetTrackName("audio", i),
        })
    end

    local frameRate = tonumber(timeline:GetSetting("timelineFrameRate")) or 24

    return {
        name = timeline:GetName(),
        frameRate = frameRate,
        startFrame = timeline:GetStartFrame(),
        videoTracks = videoTracks,
        audioTracks = audioTracks,
    }
end

------------------------------------------------------------------------
-- RPC: GetVideoClips – list clips on a video track
------------------------------------------------------------------------

local function handle_get_video_clips(data)
    local timeline, err = get_timeline()
    if not timeline then return { error = true, message = err } end

    local trackIndex = tonumber(data.trackIndex) or 1
    local items = timeline:GetItemListInTrack("video", trackIndex)
    if not items then
        return { clips = {} }
    end

    local frameRate = tonumber(timeline:GetSetting("timelineFrameRate")) or 24
    local timelineStart = timeline:GetStartFrame()
    local clips = {}

    for i, item in ipairs(items) do
        local clip = {
            index = i,
            name = item:GetName() or "Untitled",
            startFrame = item:GetStart(),
            endFrame = item:GetEnd(),
            duration = item:GetDuration(),
        }

        local mpItem = item:GetMediaPoolItem()
        if mpItem then
            local props = mpItem:GetClipProperty()
            clip.filePath = props and props["File Path"] or nil
            clip.resolution = props and props["Resolution"] or nil
            clip.fps = props and props["FPS"] or nil
        end

        clip.startSeconds = (clip.startFrame - timelineStart) / frameRate
        clip.endSeconds = (clip.endFrame - timelineStart) / frameRate

        table.insert(clips, clip)
    end

    return { clips = clips, trackIndex = trackIndex }
end

------------------------------------------------------------------------
-- RPC: GetSelectedClip – currently selected / playhead clip
------------------------------------------------------------------------

local function handle_get_selected_clip()
    local timeline, err = get_timeline()
    if not timeline then return { error = true, message = err } end

    local item = timeline:GetCurrentVideoItem()
    if not item then
        return { error = true, message = "No clip under playhead" }
    end

    local frameRate = tonumber(timeline:GetSetting("timelineFrameRate")) or 24
    local timelineStart = timeline:GetStartFrame()

    local clip = {
        name = item:GetName() or "Untitled",
        startFrame = item:GetStart(),
        endFrame = item:GetEnd(),
        duration = item:GetDuration(),
        startSeconds = (item:GetStart() - timelineStart) / frameRate,
        endSeconds = (item:GetEnd() - timelineStart) / frameRate,
    }

    local mpItem = item:GetMediaPoolItem()
    if mpItem then
        local props = mpItem:GetClipProperty()
        clip.filePath = props and props["File Path"] or nil
        clip.resolution = props and props["Resolution"] or nil
        clip.fps = props and props["FPS"] or nil
    end

    return clip
end

------------------------------------------------------------------------
-- RPC: RenderClip – render a timeline region to a temp file
------------------------------------------------------------------------

local function handle_render_clip(data)
    local project = get_project()
    if not project then return { error = true, message = "No project" } end

    local timeline, terr = get_timeline()
    if not timeline then return { error = true, message = terr } end

    local markIn = tonumber(data.markIn)
    local markOut = tonumber(data.markOut)
    if not markIn or not markOut then
        return { error = true, message = "markIn and markOut are required" }
    end

    local tmp_dir = os.getenv("TMPDIR") or "/tmp"

    resolve:OpenPage("deliver")

    local renderSettings = {
        TargetDir = tmp_dir,
        CustomName = "automask_clip_export",
        UniqueFilenameStyle = 0,
        MarkIn = markIn,
        MarkOut = markOut,
    }
    project:SetCurrentRenderFormatAndCodec("mp4", "H264")
    project:SetRenderSettings(renderSettings)

    local pid = project:AddRenderJob()
    project:StartRendering(pid)

    while project:IsRenderingInProgress() do
        sleep(0.5)
    end

    resolve:OpenPage("edit")

    local renderJobList = project:GetRenderJobList()
    local lastJob = renderJobList[#renderJobList]
    local outPath = join_path(lastJob["TargetDir"], lastJob["OutputFilename"])

    return {
        filePath = outPath,
        markIn = markIn,
        markOut = markOut,
    }
end

------------------------------------------------------------------------
-- RPC: ImportMasks – bring mask PNGs into Media Pool
------------------------------------------------------------------------

local function handle_import_masks(data)
    local project = get_project()
    if not project then return { error = true, message = "No project" } end

    local maskDir = data.maskDir
    if not maskDir or maskDir == "" then
        return { error = true, message = "maskDir is required" }
    end

    local mediaPool = project:GetMediaPool()
    local rootFolder = mediaPool:GetRootFolder()

    local maskFolder = nil
    for _, folder in ipairs(rootFolder:GetSubFolderList()) do
        if folder:GetName() == "AutoMask Outputs" then
            maskFolder = folder
            break
        end
    end

    if not maskFolder then
        maskFolder = mediaPool:AddSubFolder(rootFolder, "AutoMask Outputs")
    end

    mediaPool:SetCurrentFolder(maskFolder)

    local handle = io.popen('ls "' .. maskDir .. '"/*.png 2>/dev/null | sort')
    local files = {}
    for line in handle:lines() do
        table.insert(files, line)
    end
    handle:close()

    if #files == 0 then
        return { error = true, message = "No PNG files found in: " .. maskDir }
    end

    local imported = mediaPool:ImportMedia(files)

    return {
        imported = imported and #files or 0,
        folder = "AutoMask Outputs",
        maskDir = maskDir,
    }
end

------------------------------------------------------------------------
-- HTTP response builder
------------------------------------------------------------------------

local function create_response(body)
    return "HTTP/1.1 200 OK\r\n"
        .. "Server: AutoMask/1.0\r\n"
        .. "Content-Type: application/json\r\n"
        .. "Access-Control-Allow-Origin: *\r\n"
        .. "Access-Control-Allow-Methods: POST, OPTIONS\r\n"
        .. "Access-Control-Allow-Headers: Content-Type\r\n"
        .. "Content-Length: " .. #body .. "\r\n"
        .. "Connection: close\r\n"
        .. "\r\n"
        .. body
end

local function safe_json(obj)
    if json and json.encode then
        return json.encode(obj)
    end
    if obj and obj.message ~= nil then
        local msg = tostring(obj.message):gsub('"', '\\"')
        return '{"message":"' .. msg .. '"}'
    end
    return "{}"
end

------------------------------------------------------------------------
-- Request router
------------------------------------------------------------------------

local function route_request(data)
    if not data or not data.func then
        return { error = true, message = "Missing 'func' field" }
    end

    local func = data.func

    if func == "Ping" then
        return handle_ping()
    elseif func == "GetTimelineInfo" then
        return handle_get_timeline_info()
    elseif func == "GetVideoClips" then
        return handle_get_video_clips(data)
    elseif func == "GetSelectedClip" then
        return handle_get_selected_clip()
    elseif func == "RenderClip" then
        return handle_render_clip(data)
    elseif func == "ImportMasks" then
        return handle_import_masks(data)
    elseif func == "Exit" then
        return { message = "Server shutting down" }, true
    else
        return { error = true, message = "Unknown function: " .. func }
    end
end

------------------------------------------------------------------------
-- Server loop (modeled on auto-subs' proven pattern)
------------------------------------------------------------------------

local function start_server()
    local info = assert(socket.find_first_address("127.0.0.1", PORT))
    local server = assert(socket.create(info.family, info.socket_type, info.protocol))

    server:set_blocking(false)
    assert(server:set_option("nodelay", true, "tcp"))
    assert(server:set_option("reuseaddr", true))

    local ok, bind_err = pcall(function()
        assert(server:bind(info))
    end)

    if not ok then
        -- Try to kill an existing instance
        pcall(function()
            local ci = assert(socket.find_first_address("127.0.0.1", PORT))
            local cl = assert(socket.create(ci.family, ci.socket_type, ci.protocol))
            assert(cl:set_option("nodelay", true, "tcp"))
            cl:set_blocking(true)
            assert(cl:connect(ci))
            local body = '{"func":"Exit"}'
            local req = string.format(
                "POST / HTTP/1.1\r\nHost: 127.0.0.1:%d\r\nConnection: close\r\nContent-Type: application/json\r\nContent-Length: %d\r\n\r\n%s",
                PORT, #body, body
            )
            assert(cl:send(req))
            cl:close()
        end)
        sleep(0.5)
        assert(server:bind(info))
    end

    assert(server:listen())
    print("[AutoMask] Server listening on port " .. PORT)

    local quit = false
    while not quit do
        local client, accept_err = server:accept()
        if client then
            local peer, _ = client:get_peer_name()
            if peer then
                assert(client:set_blocking(false))
                local str, recv_err = client:receive()
                if str then
                    local request = str

                    -- Accumulate full HTTP request
                    if client.settimeout then client:settimeout(0.2) end
                    while true do
                        local sep_start, sep_end = string.find(request, "\r\n\r\n", 1, true)
                        if sep_end then
                            local headers = string.sub(request, 1, sep_start - 1)
                            local body_start = sep_end + 1
                            local cl = string.match(headers, "[Cc]ontent%-[Ll]ength:%s*(%d+)")
                            if cl then
                                if #request - (body_start - 1) >= tonumber(cl) then break end
                            else
                                break
                            end
                        end
                        local chunk = client:receive(4096)
                        if chunk and #chunk > 0 then
                            request = request .. chunk
                        else
                            break
                        end
                    end
                    if client.settimeout then client:settimeout(0) end

                    -- Handle CORS preflight
                    if request:sub(1, 7) == "OPTIONS" then
                        local cors_body = ""
                        local cors_resp = create_response(cors_body)
                        client:send(cors_resp)
                        client:close()
                        goto continue
                    end

                    -- Extract JSON body
                    local _, sep_end = string.find(request, "\r\n\r\n", 1, true)
                    local content = sep_end and string.sub(request, sep_end + 1) or nil

                    local data, _, jerr = nil, nil, nil
                    if content and #content > 0 then
                        local parse_ok, r1, r2, r3 = pcall(json.decode, content, 1, nil)
                        if parse_ok then data, _, jerr = r1, r2, r3 end
                    end

                    local body = nil
                    local success, route_err = pcall(function()
                        local result, should_quit = route_request(data)
                        body = json.encode(result)
                        if should_quit then quit = true end
                    end)

                    if not success then
                        body = safe_json({ error = true, message = "Error: " .. tostring(route_err) })
                    end
                    if not body then
                        body = safe_json({ message = "OK" })
                    end

                    local response = create_response(body)
                    client:send(response)
                    client:close()
                elseif recv_err == "closed" then
                    client:close()
                elseif recv_err ~= "timeout" then
                    client:close()
                end
            end
        end
        ::continue::
        sleep(0.1)
    end

    print("[AutoMask] Shutting down server...")
    server:close()
    print("[AutoMask] Server stopped.")
end

------------------------------------------------------------------------
-- Module loading & entry point
------------------------------------------------------------------------

local function main()
    -- Locate modules relative to this script's install location
    local script_dir = debug.getinfo(1, "S").source:match("@(.*[/\\])")
    if not script_dir then
        script_dir = "."
    end

    local modules_path = join_path(script_dir, "modules")
    package.path = package.path .. ";" .. join_path(modules_path, "?.lua")

    socket = require("ljsocket")
    json = require("dkjson")

    print("[AutoMask] Modules loaded from: " .. modules_path)
    start_server()
end

main()
