// Proteus browser helper. Datastar handles all data flow; this file only
// keeps the chat log scrolled to the end while new messages arrive.
(() => {
  // Stick to the bottom unless the user scrolled up.
  let stick = true;
  const log = () => document.getElementById('chat-log');
  document.addEventListener(
    'scroll',
    (e) => {
      if (e.target !== log()) return;
      const el = e.target;
      stick = el.scrollHeight - el.scrollTop - el.clientHeight < 48;
    },
    true,
  );
  new MutationObserver(() => {
    const el = log();
    if (el && stick) el.scrollTop = el.scrollHeight;
  }).observe(document.body, { childList: true, subtree: true, characterData: true });
})();
