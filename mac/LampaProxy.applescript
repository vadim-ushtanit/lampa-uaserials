-- Lampa UASerials Proxy: control app for the home proxy launch agent.
-- Build: mac/build-app.sh  (compiles to ~/Applications/Lampa UASerials Proxy.app)
-- The service itself: ~/Library/LaunchAgents/com.lampa-uaserials.proxy.plist

property svcLabel : "com.lampa-uaserials.proxy"
property svcPort : "8787"

on sh(cmd)
	try
		return do shell script cmd
	on error
		return ""
	end try
end sh

on uid()
	return do shell script "id -u"
end uid

on target()
	return "gui/" & my uid() & "/" & svcLabel
end target

on plistPath()
	return (POSIX path of (path to home folder)) & "Library/LaunchAgents/" & svcLabel & ".plist"
end plistPath

on logPath()
	return (POSIX path of (path to home folder)) & "Library/Logs/lampa-uaserials-proxy.log"
end logPath

on isInstalled()
	return (my sh("test -f " & quoted form of my plistPath() & " && echo yes")) is "yes"
end isInstalled

on isLoaded()
	return (my sh("launchctl print " & my target() & " >/dev/null 2>&1 && echo yes")) is "yes"
end isLoaded

-- The proxy answers 400 ("bad target") on its root URL when it is up.
on isResponding()
	return (my sh("curl -s -o /dev/null -m 2 -w '%{http_code}' http://127.0.0.1:" & svcPort & "/")) is "400"
end isResponding

on statusText()
	if not my isInstalled() then return "Not installed"
	if my isResponding() then return "Running"
	if my isLoaded() then return "Starting or not responding"
	return "Stopped"
end statusText

on lanIP()
	return my sh("ipconfig getifaddr en0 || ipconfig getifaddr en1")
end lanIP

on tvURL()
	set lanAddr to my lanIP()
	if lanAddr is "" then return "(not connected to a network)"
	return "http://" & lanAddr & ":" & svcPort & "/"
end tvURL

on doStart()
	if not my isInstalled() then
		display alert "Proxy service is not installed" message "Expected " & my plistPath() as warning
		return
	end if
	if my isLoaded() then
		my sh("launchctl kickstart " & my target())
	else
		my sh("launchctl bootstrap gui/" & my uid() & " " & quoted form of my plistPath())
	end if
	my waitFor(true)
end doStart

on doStop()
	my sh("launchctl bootout " & my target())
	my waitFor(false)
end doStop

on doRestart()
	if my isLoaded() then
		my sh("launchctl kickstart -k " & my target())
		my waitFor(true)
	else
		my doStart()
	end if
end doRestart

on waitFor(wantUp)
	repeat 10 times
		if my isResponding() is wantUp then return
		delay 0.5
	end repeat
end waitFor

on run
	repeat
		set curStatus to my statusText()
		set addr to my tvURL()
		set choices to {"Start", "Stop", "Restart", "Copy TV address", "Open log", "Quit"}
		set pick to choose from list choices with title "Lampa UASerials Proxy" with prompt ("Status: " & curStatus & return & "Proxy URL for the TV: " & addr & return & return & "Choose an action:") default items {"Copy TV address"} OK button name "Run" cancel button name "Quit"
		if pick is false then exit repeat
		set act to item 1 of pick
		if act is "Quit" then exit repeat
		if act is "Start" then
			my doStart()
		else if act is "Stop" then
			my doStop()
		else if act is "Restart" then
			my doRestart()
		else if act is "Copy TV address" then
			set the clipboard to addr
			display notification addr with title "Copied proxy URL for the TV"
		else if act is "Open log" then
			my sh("open " & quoted form of my logPath())
		end if
	end repeat
end run
