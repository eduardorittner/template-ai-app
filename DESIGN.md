# Proteus design direction

This is the starting direction. Each user's agents change it as the app becomes theirs. Every line below is a reason, not a law. When the direction changes, change this file in the same commit.

## Read

Reading this as: a local tool for one person, where a chat builds the rest of the app, in a quiet workbench style. Dial: ENERGY 1 / RHYTHM 1 / MOTION 1.

## Decisions and reasons

- **The chat is the first screen, and a tab like the others.** The chat fills the whole width of the window (dock "Full"); the owner wants no empty bands at the sides. "Chat" is the first tab in the top bar.
- **Three dock positions, and the Chat tab minimizes.** Full, Left and Right, in a segmented control in the chat head. Clicking the Chat tab minimizes the chat, and clicking it again opens it; there is no separate button. Left and Right put the chat in a 340 to 420px column next to the view. Opening another tab while the chat is full shows that tab and minimizes the chat, as tabs do; a chat on the left or right stays. Below 900px the chat and the view stack.
- **Views as tabs above the view.** Views are added by agents one at a time, so a horizontal row of names is enough and does not take width from the view. The current view has a 2px accent underline and bold text.
- **Theme follows the operating system.** Proteus is general-purpose, so no theme is right for everyone. Both themes are full token sets in `app.css` and both pass WCAG AA.
- **One accent: deep sea teal.** Proteus is a sea god who changes shape; the teal is the one place the name shows in the UI. It marks only what needs attention: the primary button, the pressed dock position, links, focus rings, the current view. Status has its own semantic colors (green ok, amber working, red error), and they are not accents.
- **System fonts.** A local tool should not download type. Monospace only for code: paths, tool names, the boot id.
- **Small radii (6 to 10px).** Enough to read as controls. Chat bubbles use one flat corner to show who speaks.
- **No shadows.** Borders separate the panes; nothing floats.
- **Motion.** The status dot pulses only while an agent works, and the streaming cursor blinks only while text streams. Both stop when the state ends. Reduced-motion users get none.
- **Focal point.** Chat: the composer. Setup: the remote field. The top bar is quiet.
- **Recovery banner is loud on purpose.** It is the only full-width colored element, because the app is not running the user's current code and the user must know.
- **Agent turns fold their steps.** The user reads answers, not process. Each turn shows the user message, a one-line step count (or the current step while the agent works) and the final answer. Tool calls, thinking and interim text open on demand.
- **No icons.** Text labels are enough at this density.
