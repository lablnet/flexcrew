export const COMPARE_TO_DESIGN_DESCRIPTION = `Check the running build against the design it was made from (for Code chats started with "Code it").

It renders one screen of the design handoff package (.flexcrew/design-handoff/<chat>/design.json) and the page that is running on this computer at the same size, compares them pixel by pixel and returns BOTH pictures and the regions where they differ (position, size, average colour in the design and in the build). The user also gets a card with the two pictures side by side.

It never says pass or fail. Fonts, anti-aliasing and live data always add small differences: judge each region against the two pictures, fix what is really wrong and say what you left alone and why.

Parameters: "screen" is the design screen's name (omit for the first screen), "url" is the page's address on this computer, for example the one preview_start printed with the screen's path added. The first time you give a url for a screen it is remembered, so later calls need only "screen". "all_screens": true checks every screen whose page is remembered, each at its own screen size (a phone screen at phone size, a desktop screen at desktop size), and is the way to check responsive layouts after a change; only the first two bring pictures. "package" names a handoff package when the project has several (default: the newest).`;
