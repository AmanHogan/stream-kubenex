#!/bin/sh
# Builds "Convert for Roku.app" in ~/Applications. Run on the Mac:
#   scripts/make-mac-app.sh
#
# Use the app:
#   - Drop video files (or folders) on its icon, or click it to pick files.
#   - Choose "Convert only" or "Convert and upload".
#   - If a file has more than one audio language, the Terminal window asks which one to
#     keep. Press Enter for English.
#   - A Terminal window shows the progress; a notification says when it is done.
# The first run asks to let the app control Terminal: allow it.
#
# The app calls scripts/mac-convert.py in this repo by its full path. Run this script
# again if you move the repo.
set -eu

REPO=$(cd "$(dirname "$0")/.." && pwd)
CONVERTER="$REPO/scripts/mac-convert.py"
APP="$HOME/Applications/Convert for Roku.app"
SRC=$(mktemp -t convert-for-roku).applescript
trap 'rm -f "$SRC"' EXIT

chmod +x "$CONVERTER"
mkdir -p "$HOME/Applications"

cat > "$SRC" <<EOF
property converter : "$CONVERTER"

on run
	set picked to choose file with prompt "Pick videos to convert for the Roku" with multiple selections allowed
	convertFiles(picked)
end run

on open dropped
	convertFiles(dropped)
end open

on convertFiles(theFiles)
	set n to count of theFiles
	set answer to display dialog "Convert " & n & " item(s) for the Roku?" & return & return & ¬
		"Convert and upload also imports the results to the server." buttons ¬
		{"Cancel", "Convert only", "Convert and upload"} default button 3 cancel button 1 ¬
		with title "Convert for Roku"
	set args to ""
	if button returned of answer is "Convert and upload" then set args to "--upload "
	repeat with f in theFiles
		set args to args & quoted form of POSIX path of f & " "
	end repeat
	tell application "Terminal"
		activate
		do script "clear; python3 " & quoted form of converter & " --ask " & args
	end tell
end convertFiles
EOF

rm -rf "$APP"
osacompile -o "$APP" "$SRC"
echo "Built: $APP"
echo "Drag it to the Dock. Drop video files on it, or click it to pick files."
