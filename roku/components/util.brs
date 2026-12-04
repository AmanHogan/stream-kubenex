' Helpers shared by LibraryTask, ShowScreen and MainScene.

' Copies one video from /api/library into a ContentNode the cards and the player can use.
sub fillVideoItem(item as Object, v as Object)
    title = "Untitled"
    if v.title <> invalid then title = v.title
    item.addFields({ itemType: "video", showIndex: -1, videoId: v.id,
        progressPos: intOr(v.position, 0), lengthSec: intOr(v.duration, 0), isWatched: v.watched = true })
    item.title = title
    ' The three lines under a selected home card: the name, the episode in grey, then
    ' the time left. cardName goes on a card that has no box art.
    if v.kind = "episode" and v.show <> invalid
        item.addFields({ line1: v.show, line2: (episodeCode(v) + "  " + title).Trim(), line3: watchState(v),
            cardName: v.show })
    else
        line2 = ""
        if v.kind = "movie" and v.year <> invalid then line2 = v.year.ToStr()
        if v.kind = "clip" and v.uploader <> invalid then line2 = v.uploader
        item.addFields({ line1: title, line2: line2, line3: watchState(v), cardName: title })
    end if
    item.url = v.url
    ' The wide picture (show or movie background, else the thumbnail), the box art
    ' ("" = none) and the episode's own thumbnail (show screen).
    item.HDPOSTERURL = strOr(v.art)
    item.addFields({ boxUrl: strOr(v.boxart), thumbUrl: strOr(v.thumbnail) })
    item.SHORTDESCRIPTIONLINE1 = title
    item.SHORTDESCRIPTIONLINE2 = videoSubtitle(v)
end sub

' "The Office  S2 E5  -  12 min left" for episodes, "2010  -  2:28:00" for movies.
' The last part is the watch state: "Watched", "N min left", or the length.
function videoSubtitle(v as Object) as String
    parts = []
    if v.kind = "episode"
        where = ""
        if v.show <> invalid then where = v.show
        if v.season <> invalid then where = where + "  S" + v.season.ToStr()
        if v.episode <> invalid then where = where + " E" + v.episode.ToStr()
        if where <> "" then parts.Push(where)
    else if v.kind = "movie" and v.year <> invalid
        parts.Push(v.year.ToStr())
    end if
    state = watchState(v)
    if state <> "" then parts.Push(state)
    return parts.Join("  -  ")
end function

function watchState(v as Object) as String
    if v.watched = true then return "Watched"
    if v.remaining <> invalid and intOr(v.position, 0) > 0
        return Int((v.remaining + 59) / 60).ToStr() + " min left"
    end if
    return formatDuration(v.duration)
end function

' "S2:E1", "E5", or "" when the episode has no numbers.
function episodeCode(v as Object) as String
    code = ""
    if v.season <> invalid then code = "S" + v.season.ToStr() + ":"
    if v.episode <> invalid then code = code + "E" + v.episode.ToStr()
    if code.Right(1) = ":" then code = code.Left(code.Len() - 1)
    return code
end function

' "S1 E12  Title", or just the title for anything that is not an episode.
function episodeLabel(v as Object) as String
    label = ""
    if v.season <> invalid then label = "S" + v.season.ToStr() + " "
    if v.episode <> invalid then label = label + "E" + v.episode.ToStr() + "  "
    if v.title <> invalid then label = label + v.title
    return label
end function

function strOr(value as Dynamic) as String
    if value = invalid then return ""
    return value
end function

' JSON null arrives as invalid; numbers may arrive as Integer or Double.
function intOr(value as Dynamic, fallback as Integer) as Integer
    if value = invalid then return fallback
    return Int(value)
end function

function formatDuration(seconds as Dynamic) as String
    if seconds = invalid or seconds = 0 then return ""
    hours = Int(seconds / 3600)
    mins = Int((seconds MOD 3600) / 60)
    secs = seconds MOD 60
    out = ""
    if hours > 0
        out = hours.ToStr() + ":"
        if mins < 10 then out = out + "0"
    end if
    out = out + mins.ToStr() + ":"
    if secs < 10 then out = out + "0"
    return out + secs.ToStr()
end function

' --- debugging ---------------------------------------------------------------------
' Lines for the debug console (nc <roku-ip> 8085). "[dbg]" makes them easy to grep.

' The focus chain from this node down, by id (or type when a node has no id):
' "MainScene > controls". Empty when nothing under it has focus.
function focusPath(node as Object) as String
    out = ""
    n = node
    for i = 0 to 30
        child = n.focusedChild
        if child = invalid or child.isSameNode(n) then exit for
        name = child.id
        if name = "" then name = child.subtype()
        if out <> "" then out = out + " > "
        out = out + name
        n = child
    end for
    return out
end function

sub dbg(text as String)
    t = CreateObject("roDateTime")
    t.ToLocalTime()
    print "[dbg] "; t.ToISOString(); " "; text
end sub

' --- memory -------------------------------------------------------------------------
' A hidden Poster still holds its picture in memory. While a video plays, the screens
' under it give their downloaded pictures back (stash keeps what to put back), so a
' Roku with little memory does not run out during a long video.

sub releasePictures(node as Object, stash as Object)
    if node.subtype() = "Poster"
        uri = node.uri
        if uri <> "" and Left(uri, 4) = "http"
            stash.Push({ node: node, uri: uri })
            node.uri = ""
        end if
    end if
    for each child in node.getChildren(-1, 0)
        releasePictures(child, stash)
    end for
end sub

sub restorePictures(stash as Object)
    for each s in stash
        ' A picture changed while the video played (a library refresh) stays as it is.
        if s.node.uri = "" then s.node.uri = s.uri
    end for
end sub
